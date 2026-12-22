// Motor de sincronización offline-first entre el modelo v2 y Supabase.
//
// Ciclo completo: descargar → mezclar → encolar lo que ganó aquí → subir. Lo dirige
// sincronizador.js; aquí están las piezas.
//
// Ni la subida ni la descarga lanzan: devuelven { ok, reason, error } (ver peticiones.js).
//
// Lo que el motor espera de quien edita el estado:
//   - ids UUID en rutinas, sesiones, ejercicios y series;
//   - fechas de edición siempre posteriores a la versión que sustituyen (conFechasCrecientes);
//   - borrar poniendo deletedAt, sin quitar nada de los arrays;
//   - no mezclar cuentas: el motor sube el estado a la cuenta que haya entrado, sea de quien sea.

import {
  EPOCH, SCHEMA_VERSION, TABLES, emptyRows, toMillis,
  settingsToRow, routineToRow, sessionToRow, exerciseToRow, setToRow,
  rowToSettings, rowToRoutine, rowToSession, rowToExercise, rowToSet,
} from "./mappers.js";
import { POR_DEFECTO, conReintentos, impedimento } from "./peticiones.js";
import { compactOutbox, defaultStorage, markSynced, peekOutbox } from "./outbox.js";

// ---------------------------------------------------------------------------
// Subida
// ---------------------------------------------------------------------------

const subidasEnCurso = new WeakMap(); // storage → promesa

// Sube los cambios pendientes. `options.getState` es obligatorio: la cola solo guarda
// referencias, y el contenido se lee del estado v2 al subir.
//
// Devuelve { ok, reason, error, pushed, pending, failed, missing }:
//   pushed  → cambios de la cola que ya están en el servidor
//   pending → los que siguen en la cola (nunca se descarta ninguno por un error). Con ok: true,
//             es un teléfono que aún no tiene ningún entrenamiento y no sube nada
//   failed  → filas que el servidor no admite: [{ entity, id, error }]
//   missing → referencias a algo que ya no está en el estado. Siguen en la cola; si es lo
//             esperado, se quitan con markSynced(missing).
//
// Una segunda llamada con otra en marcha devuelve la misma promesa, que también recoge lo
// que se haya encolado mientras tanto.
export function pushPendingChanges(client, userId, options = {}) {
  if (typeof options.getState !== "function") throw new TypeError("pushPendingChanges necesita options.getState");
  const opts = { ...POR_DEFECTO, ...options, storage: options.storage ?? defaultStorage() };
  const enCurso = subidasEnCurso.get(opts.storage);
  if (enCurso) return enCurso;
  const subida = subirCola(client, userId, opts).finally(() => subidasEnCurso.delete(opts.storage));
  subidasEnCurso.set(opts.storage, subida);
  return subida;
}

async function subirCola(client, userId, opts) {
  const { storage } = opts;
  const r = { ok: false, reason: impedimento(client, userId, opts), error: null, pushed: 0, pending: 0, failed: [], missing: [] };
  const intentadas = new Set(); // seq de lo ya intentado en esta llamada

  while (!r.reason) {
    const cola = compactOutbox(storage).filter((e) => !intentadas.has(e.seq));
    if (!cola.length) break;
    const state = opts.getState();
    // Sin el estado v2 no se sabe qué subir. No es lo mismo que "no hay nada".
    if (state?.schemaVersion !== SCHEMA_VERSION) { r.reason = "no-state"; break; }
    // Un teléfono recién instalado solo tiene la plantilla de la bienvenida, con fecha de hoy:
    // subirla pisaría los ajustes de verdad. Espera en la cola al primer entrenamiento.
    if (!state.sessions.length) break;

    const { filas, necesita, ausentes } = reunirFilas(state, cola, userId);
    const { subidas, fallidas, error, reason } = await subirFilas(client, filas, opts);

    const listas = cola.filter((e) => necesita.has(e) && necesita.get(e).every((k) => subidas.has(k)));
    markSynced(listas, storage);
    for (const e of cola) intentadas.add(e.seq);
    r.pushed += listas.length;
    r.missing.push(...ausentes);
    r.failed.push(...fallidas.values());
    Object.assign(r, { reason, error });
  }

  r.pending = peekOutbox(storage).length;
  r.ok = !r.reason && !r.failed.length;
  return r;
}

const claveFila = (table, id) => `${table}/${id}`;

// De referencias a filas. Cada elemento sube con sus ancestros: el servidor necesita que el
// padre exista, y editar una serie también cambia la fecha de su ejercicio y de su sesión.
function reunirFilas(state, cola, userId) {
  const cadenas = new Map(); // "entity:id" → () => [[tabla, id, crearFila], …] del ancestro al elemento
  const rutinas = new Map();
  for (const x of state.routines ?? []) {
    rutinas.set(x.id, x);
    cadenas.set(`routine:${x.id}`, () => [["gym_routines", x.id, () => routineToRow(x, userId)]]);
  }
  if (state.userSettings) {
    cadenas.set("userSettings:", () => [["gym_user_settings", userId, () => settingsToRow(state.userSettings, userId)]]);
  }
  for (const s of state.sessions ?? []) {
    const rutina = rutinas.get(s.routineId);
    const deSesion = () => [
      ...(rutina ? [["gym_routines", rutina.id, () => routineToRow(rutina, userId)]] : []),
      ["gym_workout_sessions", s.id, () => sessionToRow(s, userId)],
    ];
    cadenas.set(`session:${s.id}`, deSesion);
    for (const e of s.exercises ?? []) {
      const deEjercicio = () => [...deSesion(), ["gym_session_exercises", e.id, () => exerciseToRow(e, userId, s.id)]];
      cadenas.set(`exercise:${e.id}`, deEjercicio);
      for (const x of e.sets ?? []) {
        cadenas.set(`set:${x.id}`, () => [...deEjercicio(), ["gym_workout_sets", x.id, () => setToRow(x, userId, e.id)]]);
      }
    }
  }

  const filas = Object.fromEntries(TABLES.map(({ table }) => [table, new Map()]));
  const necesita = new Map(); // entrada de la cola → claves de las filas que la completan
  const ausentes = [];
  for (const entrada of cola) {
    const refs = entrada.entity === "all" ? [...cadenas.keys()] : [`${entrada.entity}:${entrada.id ?? ""}`];
    if (!refs.every((ref) => cadenas.has(ref))) { ausentes.push(entrada); continue; }
    const claves = new Set();
    for (const ref of refs) {
      for (const [table, id, crearFila] of cadenas.get(ref)()) {
        if (!filas[table].has(id)) filas[table].set(id, crearFila());
        claves.add(claveFila(table, id));
      }
    }
    necesita.set(entrada, [...claves]);
  }
  return { filas, necesita, ausentes };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sube tabla por tabla en orden de claves foráneas. Una fila que el servidor no admite se
// aparta y el resto sigue: un solo dato malo no puede atascar la cola entera.
async function subirFilas(client, filas, opts) {
  const subidas = new Set();
  const fallidas = new Map(); // clave de fila → { entity, id, error }

  for (const { entity, table, key, parent } of TABLES) {
    const apartar = (fila, error) => fallidas.set(claveFila(table, fila[key]), { entity, id: fila[key], error });

    const subirLote = async (lote) => {
      const { error, reason } = await conReintentos(() => client.from(table).upsert(lote, { onConflict: key === "id" ? "user_id,id" : key }), opts);
      if (!error) {
        for (const f of lote) subidas.add(claveFila(table, f[key]));
        return null;
      }
      if (reason !== "row") return { error, reason };
      if (lote.length === 1) { apartar(lote[0], error); return null; }
      // El lote entero se rechaza por una fila: partirlo hasta dar con ella.
      const mitad = lote.length >> 1;
      return (await subirLote(lote.slice(0, mitad))) ?? (await subirLote(lote.slice(mitad)));
    };

    const validas = [];
    for (const f of filas[table].values()) {
      const padre = parent && f[parent.column];
      if (!UUID.test(f[key])) apartar(f, { code: "invalid-id", message: `El id no es un UUID: ${f[key]}` });
      else if (padre && fallidas.has(claveFila(parent.table, padre))) {
        apartar(f, { code: "parent-failed", message: `No se pudo subir su fila de ${parent.table}` });
      } else validas.push(f);
    }
    for (let i = 0; i < validas.length; i += opts.batchSize) {
      const parada = await subirLote(validas.slice(i, i + opts.batchSize));
      if (parada) return { subidas, fallidas, ...parada };
    }
  }
  return { subidas, fallidas, error: null, reason: null };
}

// ---------------------------------------------------------------------------
// Descarga
// ---------------------------------------------------------------------------

// Trae lo que cambió en el servidor desde `sinceTimestamp`, incluidas las filas borradas.
// Con null lo trae todo.
//
// Filtra por synced_at (hora del SERVIDOR), no por updated_at (hora del teléfono): si no,
// lo que otro dispositivo editó hace días sin conexión y subió hoy no se vería nunca. Por
// eso `sinceTimestamp` debe ser el `cursor` de la descarga anterior, no una hora local.
//
// Devuelve { ok, delta, cursor, reason, error }. `delta` son filas por tabla, para
// mergeState. Si algo falla no hay delta parcial y el cursor no avanza.
export async function pullRemoteChanges(client, userId, sinceTimestamp = null, options = {}) {
  const opts = { ...POR_DEFECTO, ...options };
  const fallo = (reason, error = null) => ({ ok: false, delta: null, cursor: sinceTimestamp, reason, error });
  const motivo = impedimento(client, userId, opts);
  if (motivo) return fallo(motivo);
  const desde = toMillis(sinceTimestamp);

  // El cursor nuevo se fija ANTES de descargar: lo que se escriba mientras tanto queda por
  // encima y llega en la próxima. Al revés, se podría saltar una fila de una tabla ya leída.
  const marcas = await Promise.all(TABLES.map(({ table }) => conReintentos(() => client
    .from(table).select("synced_at").eq("user_id", userId)
    .order("synced_at", { ascending: false }).limit(1), opts)));
  const marcaMala = marcas.find((m) => m.error);
  if (marcaMala) return fallo(marcaMala.reason, marcaMala.error);
  const hasta = Math.max(...marcas.map((m) => toMillis(m.data[0]?.synced_at) ?? -Infinity));

  if (hasta === -Infinity || (desde !== null && hasta <= desde)) {
    return { ok: true, delta: emptyRows(), cursor: sinceTimestamp, reason: null, error: null };
  }

  const paginas = await Promise.all(TABLES.map((t) => descargarTabla(client, userId, t, desde, opts)));
  const mala = paginas.find((p) => p.error);
  if (mala) return fallo(mala.reason, mala.error);
  return {
    ok: true,
    delta: Object.fromEntries(TABLES.map(({ table }, i) => [table, paginas[i].filas])),
    cursor: new Date(hasta).toISOString(),
    reason: null,
    error: null,
  };
}

// Pagina por (synced_at, id) y no por posición: si una fila cambia a mitad de la descarga,
// con `range()` las demás se correrían un puesto y alguna se quedaría sin leer.
async function descargarTabla(client, userId, { table, key }, desde, opts) {
  const filas = [];
  for (;;) {
    const ultima = filas.at(-1);
    const { data, error, reason } = await conReintentos(() => {
      let q = client.from(table).select("*").eq("user_id", userId);
      if (ultima) {
        q = q.or(`synced_at.gt."${ultima.synced_at}",and(synced_at.eq."${ultima.synced_at}",${key}.gt."${ultima[key]}")`);
      } else if (desde !== null) {
        // >= y no >: dos escrituras pueden caer en el mismo milisegundo. Repetir es inocuo.
        q = q.gte("synced_at", new Date(desde).toISOString());
      }
      return q.order("synced_at", { ascending: true }).order(key, { ascending: true }).limit(opts.pageSize);
    }, opts);
    if (error) return { error, reason };
    // Hasta una página vacía: una "incompleta" puede ser solo el tope de filas del proyecto.
    if (!data.length) return { filas };
    filas.push(...data);
  }
}

// ---------------------------------------------------------------------------
// Mezcla
// ---------------------------------------------------------------------------

const NIVELES = {
  userSettings: { aFila: (x) => settingsToRow(x, null) },
  routine: { aFila: (x) => routineToRow(x, null), deFila: rowToRoutine, table: "gym_routines", orden: [] },
  session: {
    aFila: (x) => sessionToRow(x, null), deFila: rowToSession, table: "gym_workout_sessions",
    orden: ["workoutDate", "startedAt"], hijos: "exercises", nivelHijo: "exercise",
  },
  exercise: {
    aFila: (x) => exerciseToRow(x, null, null), deFila: rowToExercise, table: "gym_session_exercises",
    padre: "session_id", orden: ["order"], hijos: "sets", nivelHijo: "set",
  },
  set: {
    aFila: (x) => setToRow(x, null, null), deFila: rowToSet, table: "gym_workout_sets",
    padre: "session_exercise_id", orden: ["setIndex"],
  },
};

const comparar = (a, b) => (a === b ? 0 : a < b ? -1 : 1);

// Texto idéntico para valores idénticos: jsonb no conserva el orden de las claves.
const textoEstable = (valor) => JSON.stringify(valor, (_k, v) => (
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => comparar(a, b)))
    : v
));

// Compara las FILAS, no los objetos, para que cuente el redondeo de cada columna. Va columna
// a columna porque tras la primera subida se re-descarga todo y casi todo es idéntico.
function compararContenido(nivel, a, b) {
  const { aFila } = NIVELES[nivel];
  const [fa, fb] = [aFila(a), aFila(b)];
  for (const col of Object.keys(fa)) {
    if (fa[col] === fb[col]) continue;
    const c = comparar(textoEstable(fa[col]), textoEstable(fb[col]));
    if (c) return c;
  }
  return 0;
}

// Quién gana entre dos versiones de lo mismo: > 0 la primera, < 0 la segunda, 0 son iguales.
// Con la misma fecha gana la borrada y, si no, una elegida por su contenido: arbitraria,
// pero la misma en todos los dispositivos sin importar cuál es la local.
export function compareVersions(nivel, a, b) {
  return (toMillis(a.updatedAt) ?? 0) - (toMillis(b.updatedAt) ?? 0)
    || Number(!!a.deletedAt) - Number(!!b.deletedAt)
    || compararContenido(nivel, a, b);
}

// Mezcla lo descargado en el estado local y devuelve el estado nuevo. Es pura; lo que no
// cambia conserva su referencia, y si no cambia nada devuelve el mismo `localState`.
export function mergeState(localState, remoteDelta) {
  return mergeWithReport(localState, remoteDelta).state;
}

// Como mergeState, y además:
//   toPush  → cambios donde ganó la versión local, listos para enqueueChange. Hay que
//             encolarlos: en un empate, el servidor puede tener la versión perdedora.
//   orphans → filas cuyo padre no está ni aquí ni en el delta. No se pierden: el padre se
//             creó durante la descarga y ambos llegan en la siguiente.
export function mergeWithReport(localState, remoteDelta) {
  const local = localState ?? { schemaVersion: SCHEMA_VERSION, userSettings: null, routines: [], sessions: [] };
  const delta = { ...emptyRows(), ...remoteDelta };
  const ctx = { toPush: [], usadas: 0, remotos: agruparPorPadre(delta) };

  const ajustes = delta.gym_user_settings[0];
  // Teléfono sin entrenamientos que entra en una cuenta que sí los tiene: mandan los ajustes de
  // la cuenta, aunque los de la bienvenida sean más recientes.
  const estrena = !local.sessions?.length && delta.gym_workout_sessions.length > 0;
  const nuevo = {
    userSettings: ajustes
      ? elegir("userSettings", estrena ? null : local.userSettings, rowToSettings(ajustes), ctx) : local.userSettings,
    routines: mezclarLista("routine", null, local.routines ?? [], ctx),
    sessions: mezclarLista("session", null, local.sessions ?? [], ctx),
  };
  if (delta.gym_routines.length || delta.gym_workout_sessions.length) {
    nuevo.routines = rutinasEnOrden(nuevo.routines, nuevo.sessions);
  }
  const igual = Object.keys(nuevo).every((k) => nuevo[k] === local[k]);
  const total = Object.values(ctx.remotos).reduce((n, m) => n + m.total, 0);
  return {
    state: localState && igual ? localState : { ...local, ...nuevo },
    toPush: ctx.toPush,
    orphans: total - ctx.usadas,
  };
}

// La app usa la PRIMERA rutina activa, y puede haber dos: cada instalación crea la suya antes de
// conocer la de la cuenta. Va primero la que tiene más entrenamientos; la fecha no sirve, porque
// una plantilla recién elegida es más nueva que la rutina de siempre.
function rutinasEnOrden(rutinas, sesiones) {
  if (rutinas.length < 2) return rutinas;
  const usos = new Map();
  for (const s of sesiones) if (!s.deletedAt) usos.set(s.routineId, (usos.get(s.routineId) ?? 0) + 1);
  const lista = [...rutinas].sort((a, b) =>
    (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0)
    || (toMillis(b.updatedAt) ?? 0) - (toMillis(a.updatedAt) ?? 0)
    || comparar(a.id, b.id));
  return lista.every((r, i) => r === rutinas[i]) ? rutinas : lista;
}

// nivel → { total, porPadre: Map(idPadre → Map(id → elemento)) }. Las filas vienen en orden
// de synced_at: si una aparece dos veces, la última es la vigente.
function agruparPorPadre(delta) {
  const grupos = {};
  for (const [nivel, { table, padre, deFila }] of Object.entries(NIVELES)) {
    if (!table) continue;
    const porPadre = new Map();
    const ids = new Set();
    for (const fila of delta[table]) {
      const p = padre ? fila[padre] : null;
      if (!porPadre.has(p)) porPadre.set(p, new Map());
      porPadre.get(p).set(fila.id, deFila(fila));
      ids.add(fila.id);
    }
    grupos[nivel] = { total: ids.size, porPadre };
  }
  return grupos;
}

function elegir(nivel, local, remoto, ctx) {
  if (!local) return remoto;
  const c = compareVersions(nivel, local, remoto);
  if (c > 0) ctx.toPush.push(nivel === "userSettings" ? { entity: nivel } : { entity: nivel, id: local.id });
  // { ...local } primero: los hijos y cualquier campo que el servidor no conozca se quedan.
  return c < 0 ? { ...local, ...remoto } : local;
}

function mezclarLista(nivel, idPadre, locales, ctx) {
  const { orden, hijos, nivelHijo } = NIVELES[nivel];
  const remotos = ctx.remotos[nivel].porPadre.get(idPadre);
  ctx.usadas += remotos?.size ?? 0;

  const mezclar = (local, remoto) => {
    const x = remoto ? elegir(nivel, local, remoto, ctx) : local;
    if (!hijos) return x;
    const antes = x[hijos] ?? [];
    const despues = mezclarLista(nivelHijo, x.id, antes, ctx);
    return despues === x[hijos] ? x : { ...x, [hijos]: despues };
  };

  const lista = locales.map((l) => mezclar(l, remotos?.get(l.id)));
  if (remotos) {
    const conocidos = new Set(locales.map((l) => l.id));
    for (const [id, remoto] of remotos) if (!conocidos.has(id)) lista.push(mezclar(null, remoto));
    // Mismo orden en todos los dispositivos, venga cada elemento de donde venga.
    lista.sort((a, b) => {
      for (const campo of [...orden, "id"]) {
        const c = comparar(a[campo] ?? "", b[campo] ?? "");
        if (c) return c;
      }
      return 0;
    });
  }
  const igual = lista.length === locales.length && lista.every((x, i) => x === locales[i]);
  return igual ? locales : lista;
}

// Fecha para una edición: la hora actual, pero siempre posterior a la versión que sustituye.
// Con el reloj del teléfono atrasado, una edición nueva llevaría una fecha menor que la
// anterior, perdería el conflicto contra ella y desaparecería.
export function nextUpdatedAt(previousUpdatedAt = EPOCH, now = Date.now()) {
  return new Date(Math.max(now, (toMillis(previousUpdatedAt) ?? 0) + 1)).toISOString();
}
