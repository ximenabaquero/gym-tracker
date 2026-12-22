// SOLO PARA PRUEBAS. Un Supabase en memoria con las reglas que importan de
// supabase/migrations/: Last-Write-Wins del trigger, claves foráneas, límite de filas por
// consulta y los formatos que devuelve Postgres (numeric como texto, fechas con +00:00).
import { TABLES } from "./mappers.js";

const DECIMALES = { weight: 2, rir: 1, default_weight_step: 2 };
const FECHAS = ["updated_at", "deleted_at", "started_at", "completed_at", "last_set_at", "synced_at"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// jsonb no conserva el orden de las claves.
const jsonb = (v) => {
  if (Array.isArray(v)) return v.map(jsonb);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, jsonb(v[k])]));
  return v;
};

function comoPostgres(fila) {
  const f = jsonb(JSON.parse(JSON.stringify(fila)));
  for (const [c, d] of Object.entries(DECIMALES)) if (f[c] != null) f[c] = Number(f[c]).toFixed(d);
  for (const c of FECHAS) if (f[c]) f[c] = f[c].replace(/\.000Z$/, "+00:00").replace(/Z$/, "+00:00");
  return f;
}

const errorPg = (code, message, status = 400) => ({ error: { code, message }, status });
export const SIN_RED = { error: { message: "TypeError: Failed to fetch", code: "" }, status: 0 };

export function crearServidor({ maxRows = 1000 } = {}) {
  const tablas = Object.fromEntries(TABLES.map(({ table }) => [table, new Map()]));
  const servidor = {
    tablas,
    peticiones: [], // { metodo, tabla, filas }
    ahora: Date.parse("2026-12-22T12:00:00.000Z"),
    // (peticion) => undefined | "sinRed" | "respuestaPerdida" | "cuelga" | { error, status }
    averia: () => undefined,
    filas: (tabla) => [...tablas[tabla].values()],
    resumenes: new Map(), // gym_week_summaries, por week_key
    from: (tabla) => (tabla === "gym_week_summaries" ? resumen() : consulta(tabla)),
  };

  const resumen = () => ({
    upsert: (filas) => ({
      abortSignal: async () => {
        for (const f of filas) servidor.resumenes.set(f.week_key, f);
        return { error: null, status: 201 };
      },
    }),
  });

  function upsert(tabla, filas) {
    const { key, parent } = TABLES.find((t) => t.table === tabla);
    if (new Set(filas.map((f) => f[key])).size !== filas.length) return errorPg("21000", "ON CONFLICT dos veces");
    // Un upsert es una sola sentencia: si una fila falla, no entra ninguna.
    for (const f of filas) {
      if (!UUID.test(f[key])) return errorPg("22P02", `uuid inválido: ${f[key]}`);
      if (f.reps != null && !Number.isInteger(f.reps)) return errorPg("22P02", "integer inválido");
      if (parent && f[parent.column] !== null && !tablas[parent.table].has(f[parent.column])) {
        return errorPg("23503", `falta el padre en ${parent.table}`, 409);
      }
    }
    servidor.ahora += 10;
    for (const f of filas) {
      const nueva = comoPostgres(f);
      const vieja = tablas[tabla].get(f[key]);
      if (vieja) {
        const [tn, tv] = [Date.parse(nueva.updated_at), Date.parse(vieja.updated_at)];
        if (tn < tv) continue;
        if (tn === tv && vieja.deleted_at && !nueva.deleted_at) continue;
        const { synced_at: _s, ...resto } = vieja;
        if (JSON.stringify(jsonb(resto)) === JSON.stringify(jsonb(nueva))) continue;
      }
      nueva.synced_at = new Date(servidor.ahora).toISOString().replace("Z", "+00:00");
      tablas[tabla].set(f[key], nueva);
    }
    return { error: null, data: null, status: 201 };
  }

  function consulta(tabla) {
    const { key } = TABLES.find((t) => t.table === tabla);
    let filasUpsert = null;
    let limite = Infinity;
    let signal = null;
    const filtros = [];
    const orden = [];
    const ms = (f) => Date.parse(f.synced_at);

    const leer = () => {
      const data = servidor.filas(tabla).filter((f) => filtros.every((p) => p(f)));
      data.sort((a, b) => {
        for (const { col, asc } of orden) if (a[col] !== b[col]) return (a[col] < b[col] ? -1 : 1) * (asc ? 1 : -1);
        return 0;
      });
      return { data: structuredClone(data.slice(0, Math.min(limite, maxRows))), error: null, status: 200 };
    };

    async function ejecutar() {
      const peticion = { metodo: filasUpsert ? "upsert" : "select", tabla, filas: filasUpsert, signal };
      servidor.peticiones.push(peticion);
      const averia = await servidor.averia(peticion);
      if (averia === "sinRed") return SIN_RED;
      if (averia === "cuelga") {
        return new Promise((res) => signal.addEventListener("abort", () => res({ error: { message: "AbortError" }, status: 0 })));
      }
      if (averia?.error) return averia;
      const respuesta = filasUpsert ? upsert(tabla, filasUpsert) : leer();
      return averia === "respuestaPerdida" ? SIN_RED : respuesta;
    }

    const q = {
      upsert(filas, { onConflict }) {
        if (onConflict !== (key === "id" ? "user_id,id" : key)) throw new Error(`onConflict incorrecto: ${onConflict}`);
        filasUpsert = structuredClone(filas);
        return q;
      },
      select: () => q,
      eq(col, v) { filtros.push((f) => f[col] === v); return q; },
      gte(col, v) { filtros.push((f) => Date.parse(f[col]) >= Date.parse(v)); return q; },
      // Solo entiende el filtro de paginación de pullRemoteChanges.
      or(expr) {
        const m = /^synced_at\.gt\."([^"]+)",and\(synced_at\.eq\."([^"]+)",(\w+)\.gt\."([^"]+)"\)$/.exec(expr);
        if (!m || m[1] !== m[2] || m[3] !== key) throw new Error(`filtro no soportado: ${expr}`);
        const t = Date.parse(m[1]);
        filtros.push((f) => ms(f) > t || (ms(f) === t && f[key] > m[4]));
        return q;
      },
      order(col, { ascending = true } = {}) { orden.push({ col, asc: ascending }); return q; },
      limit(n) { limite = n; return q; },
      abortSignal(s) { signal = s; return q; },
      then: (ok, mal) => ejecutar().then(ok, mal),
    };
    return q;
  }

  return servidor;
}

// localStorage en memoria con cuota opcional (en caracteres).
export function crearStorage({ cuota = Infinity } = {}) {
  const datos = new Map();
  const storage = {
    cuota,
    getItem: (k) => datos.get(k) ?? null,
    setItem(k, v) {
      let total = k.length + v.length;
      for (const [c, x] of datos) if (c !== k) total += c.length + x.length;
      if (total > storage.cuota) throw new DOMException("cuota superada", "QuotaExceededError");
      datos.set(k, String(v));
    },
    removeItem: (k) => { datos.delete(k); },
  };
  return storage;
}

// --- Datos de ejemplo ---

export const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const USER = uuid(999);
export const T = (hora, dia = 22) => `2026-12-${dia}T${hora}:00.000Z`;

export const crearSet = (n, extra = {}) => ({
  id: uuid(n), setIndex: 0, setType: "working", weight: 60, reps: null, targetReps: 8, rir: null,
  completed: true, completedAt: T("10:05"), updatedAt: T("10:05"), deletedAt: null, ...extra,
});

export const crearEjercicio = (n, sets = [], extra = {}) => ({
  id: uuid(n), exerciseKey: `ej_${n}`, libraryId: "1409", nameSnapshot: "Hip Thrust con barra", order: 0,
  supersetGroupId: null, notes: null, sets, updatedAt: T("10:05"), deletedAt: null, ...extra,
});

export const crearSesion = (n, exercises = [], extra = {}) => ({
  id: uuid(n), routineId: null, routineDayId: "dia-martes", weekday: "MARTES", color: "#FF6B9D",
  dayNameSnapshot: "Lower A 🍑", workoutDate: "2026-12-22", weekKey: "2026-12-21", startedAt: T("10:00"),
  completedAt: null, lastSetAt: T("10:05"), status: "in_progress", notes: "", exercises,
  updatedAt: T("10:05"), deletedAt: null, ...extra,
});

export const crearRutina = (n, extra = {}) => ({
  id: uuid(n), name: "Mi rutina", isActive: true, updatedAt: T("09:00"), deletedAt: null,
  days: [{
    id: "dia-martes", weekday: "MARTES", label: "Lower A 🍑", color: "#FF6B9D",
    exercises: [{
      id: "re-1", exerciseKey: "ej_a", libraryId: null, name: "Sentadilla", order: 0, targetSets: 4, targetReps: 8,
      warmupSets: 1, restSeconds: 120, weightStep: 1.25, supersetGroupId: null,
    }],
  }],
  ...extra,
});

export const crearAjustes = (extra = {}) => ({
  schemaVersion: 2, weeklyGoalDays: 4,
  weeklyGoalHistory: [{ fromWeek: null, days: 3 }, { fromWeek: "2026-12-14", days: 4 }],
  defaultRestSeconds: 75, defaultWeightStep: 1.25, unit: "kg", updatedAt: T("08:00"), ...extra,
});

export const crearEstado = (extra = {}) => ({
  schemaVersion: 2, userSettings: crearAjustes(), routines: [], sessions: [], ...extra,
});
