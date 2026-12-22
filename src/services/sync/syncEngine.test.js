import { describe, it, expect } from "vitest";
import { compareVersions, mergeState, mergeWithReport, nextUpdatedAt, pullRemoteChanges, pushPendingChanges } from "./syncEngine.js";
import { EPOCH, TABLES, emptyRows, stateToRows } from "./mappers.js";
import { enqueueChange, markSynced, peekOutbox } from "./outbox.js";
import { estadoConPesos } from "../../utils/estado.testutil.js";
import { estadoInicial, normalizarEstado, rutinaActiva } from "../../utils/esquemaV2.js";
import { prepararParaGuardar, conRutinaActiva } from "../../utils/rutinaEdicion.js";
import { conMetaSemanal } from "../../utils/racha.js";
import { RUTINA_DEFAULT } from "../../constants/rutina.js";
import { migrateV1ToV2 } from "../../utils/migrateV1ToV2.js";
import {
  USER, T, uuid, crearServidor, crearStorage, crearAjustes, crearEstado, crearEjercicio, crearRutina, crearSesion, crearSet,
} from "./supabaseSimulado.js";

const RAPIDO = { sleep: async () => {}, isOnline: () => true };
const set = (n) => ({ entity: "set", id: uuid(n) });
const TODO = { entity: "all" };
const fecha = (previo, cuando) => nextUpdatedAt(previo.updatedAt, Date.parse(cuando));

// Un teléfono: su estado, su cola y su cursor. `sincronizar` es el ciclo documentado en
// syncEngine.js, tal como lo hará GymContext.
function crearDispositivo(servidor, estado = crearEstado({ userSettings: null })) {
  const d = {
    estado, cursor: null, storage: crearStorage(),
    subir: (opts) => pushPendingChanges(servidor, USER, { ...RAPIDO, storage: d.storage, getState: () => d.estado, ...opts }),
    async bajar(opts) {
      const r = await pullRemoteChanges(servidor, USER, d.cursor, { ...RAPIDO, ...opts });
      if (r.ok) {
        const { state, toPush } = mergeWithReport(d.estado, r.delta);
        d.estado = state;
        if (toPush.length) enqueueChange(toPush, d.storage);
        d.cursor = r.cursor;
      }
      return r;
    },
    async sincronizar() { await d.bajar(); return d.subir(); },
    encolar: (cambios) => enqueueChange(cambios, d.storage),
    // Edita una serie como lo hace la app: también cambia la fecha de sus ancestros.
    editarSerie(id, cambios, cuando) {
      d.estado = {
        ...d.estado,
        sessions: d.estado.sessions.map((s) => (!s.exercises.some((e) => e.sets.some((x) => x.id === id)) ? s : {
          ...s, updatedAt: fecha(s, cuando),
          exercises: s.exercises.map((e) => (!e.sets.some((x) => x.id === id) ? e : {
            ...e, updatedAt: fecha(e, cuando),
            sets: e.sets.map((x) => (x.id === id ? { ...x, ...cambios, updatedAt: fecha(x, cuando) } : x)),
          })),
        })),
      };
      d.encolar({ entity: "set", id });
    },
    serie: (id) => d.estado.sessions.flatMap((s) => s.exercises).flatMap((e) => e.sets).find((x) => x.id === id),
  };
  return d;
}

const estadoBase = () => crearEstado({
  routines: [crearRutina(1)],
  sessions: [crearSesion(10, [crearEjercicio(20, [crearSet(30), crearSet(31, { setIndex: 1 })])], { routineId: uuid(1) })],
});

async function dosDispositivos() {
  const servidor = crearServidor();
  const a = crearDispositivo(servidor, estadoBase());
  const b = crearDispositivo(servidor);
  a.encolar(TODO);
  await a.sincronizar();
  await b.sincronizar();
  return { servidor, a, b };
}

describe("pushPendingChanges", () => {
  it("sube una serie con sus ancestros, en orden de claves foráneas, y vacía la cola", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar(set(31));
    expect(await d.subir()).toMatchObject({ ok: true, reason: null, pushed: 1, pending: 0 });
    expect(servidor.peticiones.map((p) => [p.tabla, p.filas.length])).toEqual([
      ["gym_routines", 1], ["gym_workout_sessions", 1], ["gym_session_exercises", 1], ["gym_workout_sets", 1],
    ]);
  });

  it('"all" sube el estado entero, por lotes', async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar(TODO);
    expect((await d.subir({ batchSize: 1 })).ok).toBe(true);
    expect(TABLES.map(({ table }) => servidor.filas(table).length)).toEqual([1, 1, 1, 1, 2]);
  });

  it("sin conexión no pide nada y la cola queda intacta", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar(set(30));
    expect(await d.subir({ isOnline: () => false })).toMatchObject({ ok: false, reason: "offline", pending: 1 });
    expect(servidor.peticiones).toHaveLength(0);
  });

  it("reintenta un corte pasajero con esperas crecientes", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar({ entity: "userSettings" });
    let fallos = 2;
    servidor.averia = () => (fallos-- > 0 ? "sinRed" : undefined);
    const esperas = [];
    const r = await d.subir({ sleep: async (ms) => { esperas.push(ms); } });
    expect(r).toMatchObject({ ok: true, pending: 0 });
    expect(esperas).toEqual([800, 1600]);
  });

  it("si la red no vuelve conserva la cola, y la siguiente llamada la sube", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar([set(30), set(31)]);
    servidor.averia = () => "sinRed";
    expect(await d.subir()).toMatchObject({ ok: false, reason: "network", pushed: 0, pending: 2 });
    servidor.averia = () => undefined;
    expect(await d.subir()).toMatchObject({ ok: true, pushed: 2, pending: 0 });
    expect(servidor.filas("gym_workout_sets")).toHaveLength(2);
  });

  it("corta una petición que no responde, sin perder el cambio", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar(set(30));
    servidor.averia = () => "cuelga";
    expect(await d.subir({ timeoutMs: 5, retries: 1 })).toMatchObject({ ok: false, reason: "timeout", pending: 1 });
    expect(servidor.peticiones).toHaveLength(2);
    expect(servidor.peticiones.every((p) => p.signal.aborted)).toBe(true);
  });

  it("si se aplicó pero se perdió la respuesta, repetir no duplica ni cuenta como cambio", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar({ entity: "routine", id: uuid(1) });
    let selloInicial;
    servidor.averia = () => {
      if (servidor.peticiones.length === 1) return "respuestaPerdida";
      selloInicial = servidor.filas("gym_routines")[0].synced_at;
    };
    expect((await d.subir()).ok).toBe(true);
    expect(servidor.filas("gym_routines")).toHaveLength(1);
    expect(servidor.filas("gym_routines")[0].synced_at).toBe(selloInicial);
  });

  it("si se corta a medias, solo quedan pendientes los cambios incompletos", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar([{ entity: "session", id: uuid(10) }, set(30)]);
    servidor.averia = (p) => (p.tabla === "gym_session_exercises" ? "sinRed" : undefined);
    expect(await d.subir()).toMatchObject({ ok: false, pushed: 1, pending: 1 });
    expect(peekOutbox(d.storage)).toMatchObject([set(30)]);
  });

  it("un cambio hecho durante la subida sube también, con su última versión", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar(set(30));
    let editado = false;
    servidor.averia = (p) => {
      if (p.tabla !== "gym_workout_sets" || editado) return;
      editado = true; // la petición ya salió con weight 60
      d.editarSerie(uuid(30), { weight: 65 }, T("10:20"));
    };
    expect(await d.subir()).toMatchObject({ ok: true, pending: 0 });
    expect(servidor.tablas.gym_workout_sets.get(uuid(30)).weight).toBe("65.00");
  });

  it("dos llamadas a la vez comparten la misma subida", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar({ entity: "userSettings" });
    const [r1, r2] = await Promise.all([d.subir(), d.subir()]);
    expect(r1).toBe(r2);
    expect(servidor.peticiones).toHaveLength(1);
  });

  it("aparta la fila que el servidor no admite y sube el resto", async () => {
    const servidor = crearServidor();
    const sets = Array.from({ length: 9 }, (_, i) => crearSet(30 + i, { setIndex: i, reps: i === 4 ? 10.5 : 10 }));
    const d = crearDispositivo(servidor, crearEstado({ sessions: [crearSesion(10, [crearEjercicio(20, sets)])] }));
    d.encolar(sets.map((s) => ({ entity: "set", id: s.id })));
    const r = await d.subir();
    expect(r).toMatchObject({ ok: false, reason: null, pushed: 8, pending: 1 });
    expect(r.failed).toMatchObject([{ entity: "set", id: uuid(34), error: { code: "22P02" } }]);
    expect(servidor.filas("gym_workout_sets")).toHaveLength(8);
  });

  it("un id que no es UUID no llega al servidor ni bloquea a los demás; tampoco sus hijos", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, crearEstado({
      sessions: [
        { ...crearSesion(10, [crearEjercicio(20)]), id: "ses_legacy_2026-12-21_MARTES" },
        crearSesion(11, [crearEjercicio(21)]),
      ],
    }));
    d.encolar([{ entity: "exercise", id: uuid(20) }, { entity: "exercise", id: uuid(21) }]);
    const r = await d.subir();
    expect(r).toMatchObject({ ok: false, pushed: 1, pending: 1 });
    expect(r.failed.map((f) => [f.entity, f.error.code])).toEqual([["session", "invalid-id"], ["exercise", "parent-failed"]]);
    expect(servidor.filas("gym_session_exercises").map((f) => f.id)).toEqual([uuid(21)]);
  });

  it.each([
    ["auth", { error: { code: "PGRST301", message: "JWT expired" }, status: 401 }],
    ["permission", { error: { code: "42501", message: "row-level security" }, status: 403 }],
    ["setup", { error: { code: "PGRST205", message: "no table" }, status: 404 }],
  ])("%s: para sin reintentar y conserva la cola", async (reason, averia) => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, estadoBase());
    d.encolar(set(30));
    servidor.averia = () => averia;
    expect(await d.subir()).toMatchObject({ ok: false, reason, pending: 1 });
    expect(servidor.peticiones).toHaveLength(1);
  });

  it("sin estado v2 no toca la cola; una referencia sin elemento se conserva y se informa", async () => {
    const servidor = crearServidor();
    const d = crearDispositivo(servidor, null);
    d.encolar([set(30), set(77)]);
    expect(await d.subir()).toMatchObject({ ok: false, reason: "no-state", pending: 2 });
    d.estado = estadoBase();
    const r = await d.subir();
    expect(r).toMatchObject({ pushed: 1, pending: 1, missing: [set(77)] });
    markSynced(r.missing, d.storage);
    expect(peekOutbox(d.storage)).toEqual([]);
  });

  it("sin cliente, sin sesión o sin getState lo dice en vez de fallar en silencio", async () => {
    const opts = { ...RAPIDO, storage: crearStorage(), getState: estadoBase };
    expect(await pushPendingChanges(null, USER, opts)).toMatchObject({ ok: false, reason: "no-client" });
    expect(await pushPendingChanges(crearServidor(), null, opts)).toMatchObject({ ok: false, reason: "no-user" });
    expect(() => pushPendingChanges(crearServidor(), USER)).toThrow(/getState/);
  });
});

describe("pullRemoteChanges", () => {
  it("la primera descarga trae todo, incluidos los datos sin fecha y los borrados", async () => {
    const servidor = crearServidor();
    const a = crearDispositivo(servidor, crearEstado({
      sessions: [crearSesion(10, [], { updatedAt: EPOCH }), crearSesion(11, [], { deletedAt: T("11:00"), updatedAt: T("11:00") })],
    }));
    a.encolar(TODO);
    await a.subir();
    for (const desde of [null, EPOCH]) {
      const r = await pullRemoteChanges(servidor, USER, desde, RAPIDO);
      expect(r.delta.gym_workout_sessions.map((f) => f.id)).toEqual([uuid(10), uuid(11)]);
      expect(r.delta.gym_workout_sessions[1].deleted_at).not.toBeNull();
    }
  });

  it("ve lo que otro editó sin conexión ANTES de mi cursor y subió después", async () => {
    const { a, b } = await dosDispositivos();
    b.editarSerie(uuid(30), { weight: 70 }, "2026-12-22T10:06:00.000Z"); // el cursor de A ya va por las 12:00
    expect(Date.parse(b.serie(uuid(30)).updatedAt)).toBeLessThan(Date.parse(a.cursor ?? T("12:00")));
    await a.bajar();
    await b.subir();
    await a.bajar();
    expect(a.serie(uuid(30)).weight).toBe(70);
  });

  it("pagina sin perder ni repetir filas aunque el proyecto limite la consulta a 3", async () => {
    const servidor = crearServidor({ maxRows: 3 });
    const sets = Array.from({ length: 10 }, (_, i) => crearSet(30 + i, { setIndex: i }));
    const a = crearDispositivo(servidor, crearEstado({ sessions: [crearSesion(10, [crearEjercicio(20, sets)])] }));
    a.encolar(TODO);
    await a.subir(); // las 10 series comparten synced_at
    const { delta } = await pullRemoteChanges(servidor, USER, null, RAPIDO);
    expect(delta.gym_workout_sets.map((f) => f.id)).toEqual(sets.map((s) => s.id));
  });

  it("sin novedades no descarga nada y el cursor no se mueve", async () => {
    const { servidor, a } = await dosDispositivos();
    await a.bajar();
    servidor.peticiones.length = 0;
    const r = await a.bajar();
    expect(r).toMatchObject({ ok: true, cursor: a.cursor, delta: emptyRows() });
    expect(servidor.peticiones).toHaveLength(TABLES.length);
  });

  it("si falla una página no hay delta parcial ni avanza el cursor", async () => {
    const { servidor } = await dosDispositivos();
    servidor.averia = (p) => (p.tabla === "gym_workout_sets" ? "sinRed" : undefined);
    expect(await pullRemoteChanges(servidor, USER, EPOCH, RAPIDO))
      .toMatchObject({ ok: false, reason: "network", delta: null, cursor: EPOCH });
  });

  it("lo que se escribe durante la descarga llega en la siguiente", async () => {
    const { servidor, a, b } = await dosDispositivos();
    const c = crearDispositivo(servidor);
    let hecho = false;
    servidor.averia = async (p) => {
      // Las series ya se están leyendo cuando B sube un ejercicio nuevo con su serie.
      if (hecho || p.tabla !== "gym_workout_sets" || servidor.peticiones.length < 6) return;
      hecho = true;
      const [s] = b.estado.sessions;
      b.estado = { ...b.estado, sessions: [{ ...s, updatedAt: T("11:30"), exercises: [...s.exercises, crearEjercicio(25, [crearSet(35)], { order: 1 })] }] };
      b.encolar(set(35));
      await b.subir();
    };
    servidor.peticiones.length = 0;
    await c.bajar();
    expect(hecho).toBe(true);
    await c.bajar();
    await a.bajar();
    expect(c.serie(uuid(35))).toBeDefined();
    expect(c.estado).toEqual(b.estado);
    expect(a.estado).toEqual(b.estado);
  });
});

describe("mergeState", () => {
  const congelar = (o) => { Object.values(o ?? {}).forEach((v) => typeof v === "object" && congelar(v)); return Object.freeze(o); };
  const conSerie = (extra) => crearEstado({ sessions: [crearSesion(10, [crearEjercicio(20, [crearSet(30, extra)])])] });
  const serieDe = (estado) => estado.sessions[0].exercises[0].sets[0];
  const delta = (estado) => stateToRows(estado, USER);

  it("gana la edición más reciente, en los dos sentidos", () => {
    const vieja = congelar(conSerie({ weight: 60, updatedAt: T("10:00") }));
    const nueva = congelar(conSerie({ weight: 65, updatedAt: T("10:10") }));
    expect(serieDe(mergeState(vieja, delta(nueva))).weight).toBe(65);
    const r = mergeWithReport(nueva, delta(vieja));
    expect(serieDe(r.state).weight).toBe(65);
    expect(r.toPush).toEqual([set(30)]); // el servidor tiene una versión vieja: hay que subir la buena
  });

  it.each([
    ["contenido distinto", { weight: 60 }, { weight: 65 }],
    ["una borrada", { weight: 60 }, { weight: 60, deletedAt: T("10:05") }],
    ["reps null frente a anotadas", { reps: null }, { reps: 8 }],
    ["rir 0 frente a null", { rir: 0 }, { rir: null }],
  ])("con la misma fecha (%s) los dos dispositivos eligen lo mismo", (_caso, x, y) => {
    const [a, b] = [conSerie(x), conSerie(y)];
    const [enA, enB] = [mergeState(a, delta(b)), mergeState(b, delta(a))];
    expect(enA).toEqual(enB);
    if (y.deletedAt) expect(serieDe(enA).deletedAt).toBe(y.deletedAt);
  });

  it("borrado contra edición: manda la fecha", () => {
    const borrada = conSerie({ deletedAt: T("10:10"), updatedAt: T("10:10") });
    expect(serieDe(mergeState(conSerie({ weight: 70, updatedAt: T("10:09") }), delta(borrada))).deletedAt).toBe(T("10:10"));
    expect(serieDe(mergeState(conSerie({ weight: 70, updatedAt: T("10:11") }), delta(borrada)))).toMatchObject({ weight: 70, deletedAt: null });
  });

  it("si nada cambia devuelve el mismo objeto; si algo cambia, lo demás conserva su referencia", () => {
    const local = congelar(crearEstado({ sessions: [crearSesion(10, [crearEjercicio(20, [crearSet(30)])]), crearSesion(11)] }));
    expect(mergeState(local, delta(local))).toBe(local);
    expect(mergeState(local, emptyRows())).toBe(local);
    expect(mergeState(local, null)).toBe(local);

    const nuevo = mergeState(local, { gym_workout_sets: delta(conSerie({ weight: 80, updatedAt: T("11:00") })).gym_workout_sets });
    expect(serieDe(nuevo).weight).toBe(80);
    expect(nuevo.sessions[1]).toBe(local.sessions[1]);
    expect(nuevo.routines).toBe(local.routines);
  });

  it("no confunde el redondeo del servidor con un cambio", () => {
    const local = conSerie({ weight: 20.4117 });
    expect(mergeWithReport(local, delta(local))).toMatchObject({ toPush: [], state: local });
  });

  it("conserva los campos locales que el servidor no conoce", () => {
    const local = conSerie({ soloLocal: "x", updatedAt: T("10:00") });
    expect(serieDe(mergeState(local, delta(conSerie({ weight: 90, updatedAt: T("11:00") }))))).toMatchObject({ soloLocal: "x", weight: 90 });
  });

  it("cuenta como huérfana una serie cuyo ejercicio aún no llegó, sin romper nada", () => {
    const local = crearEstado();
    const r = mergeWithReport(local, { gym_workout_sets: delta(conSerie({})).gym_workout_sets });
    expect(r).toMatchObject({ orphans: 1, toPush: [] });
    expect(r.state).toBe(local);
  });

  it("los ajustes se mezclan por fecha y un estado vacío los recibe", () => {
    const remoto = crearEstado({ userSettings: crearAjustes({ weeklyGoalDays: 5, updatedAt: T("12:00") }) });
    expect(mergeState(crearEstado(), delta(remoto)).userSettings.weeklyGoalDays).toBe(5);
    expect(mergeState(null, delta(remoto))).toEqual(remoto);
  });
});

describe("dos dispositivos", () => {
  it("series distintas de la misma sesión, editadas sin conexión: se conservan las dos", async () => {
    const { a, b } = await dosDispositivos();
    a.editarSerie(uuid(30), { weight: 65, rir: 0 }, T("10:20"));
    b.editarSerie(uuid(31), { weight: 67.5, reps: 7 }, T("10:21"));
    for (const d of [a, b, a]) await d.sincronizar();
    expect(a.estado).toEqual(b.estado);
    expect(a.serie(uuid(30))).toMatchObject({ weight: 65, rir: 0, reps: null });
    expect(a.serie(uuid(31))).toMatchObject({ weight: 67.5, reps: 7 });
  });

  it("la misma serie: gana la última edición aunque la vieja suba después", async () => {
    const { servidor, a, b } = await dosDispositivos();
    a.editarSerie(uuid(30), { weight: 65 }, T("10:20"));
    b.editarSerie(uuid(30), { weight: 70 }, T("10:30"));
    await b.subir();
    await a.subir(); // sin descargar antes: la protección es del servidor
    expect(servidor.tablas.gym_workout_sets.get(uuid(30)).weight).toBe("70.00");
    for (const d of [a, b]) await d.sincronizar();
    expect(a.estado).toEqual(b.estado);
    expect(a.serie(uuid(30)).weight).toBe(70);
  });

  it("con el reloj atrasado, una edición sobre la versión de otro no se pierde", async () => {
    const { servidor, a, b } = await dosDispositivos();
    a.editarSerie(uuid(30), { weight: 65 }, T("10:30"));
    await a.subir();
    await b.sincronizar();
    b.editarSerie(uuid(30), { weight: 70 }, T("10:20")); // el reloj de B va 10 minutos por detrás
    for (const d of [b, a]) await d.sincronizar();
    expect(servidor.tablas.gym_workout_sets.get(uuid(30)).weight).toBe("70.00");
    expect(a.serie(uuid(30)).weight).toBe(70);
    expect(a.estado).toEqual(b.estado);
  });

  it("borrar en uno y editar después en el otro: la edición la recupera, en ambos", async () => {
    const { a, b } = await dosDispositivos();
    a.editarSerie(uuid(30), { deletedAt: T("10:20") }, T("10:20"));
    b.editarSerie(uuid(30), { weight: 70 }, T("10:30"));
    for (const d of [a, b, a]) await d.sincronizar();
    expect(a.serie(uuid(30))).toMatchObject({ deletedAt: null, weight: 70 });
    expect(a.estado).toEqual(b.estado);
  });

  it("editar en uno y borrar después en el otro: queda borrada en ambos", async () => {
    const { a, b } = await dosDispositivos();
    a.editarSerie(uuid(30), { weight: 70 }, T("10:20"));
    b.editarSerie(uuid(30), { deletedAt: T("10:30") }, T("10:30"));
    for (const d of [b, a, b]) await d.sincronizar();
    expect(a.serie(uuid(30)).deletedAt).toBe(T("10:30"));
    expect(a.estado).toEqual(b.estado);
  });

  // Las dos direcciones importan: en una de ellas la última en llegar al servidor es la
  // versión perdedora, y quien tiene la ganadora debe volver a subirla.
  it.each([
    [65, 70, ["a", "b", "a", "b"]],
    [65, 70, ["b", "a", "b", "a"]],
    [70, 65, ["a", "b", "a", "b"]],
    [70, 65, ["b", "a", "b", "a"]],
  ])("misma fecha, %d kg contra %d kg (orden %j): los dos y el servidor acaban igual", async (pesoA, pesoB, orden) => {
    const { servidor, ...d } = await dosDispositivos();
    d.a.editarSerie(uuid(30), { weight: pesoA }, T("10:20"));
    d.b.editarSerie(uuid(30), { weight: pesoB }, T("10:20"));
    await d.a.subir();
    await d.b.subir(); // ninguno ha visto al otro
    for (const quien of orden) await d[quien].sincronizar();
    expect(d.a.serie(uuid(30)).weight).toBe(70);
    expect(d.a.estado).toEqual(d.b.estado);
    expect(servidor.tablas.gym_workout_sets.get(uuid(30)).weight).toBe("70.00");
  });
});

describe("con estados reales de la app", () => {
  const SEMANAS = { "2026-06-29": { ej_a: [60, 62.5], ej_b: [20] }, "2026-07-06": { ej_a: [65, null], ej_b: [22.25] } };
  const antiguo = {
    capturedAt: "2026-07-14T18:00:00.000Z",
    claves: {
      gym_rutina: { MARTES: { label: "Lower", color: "#f00", ejercicios: [{ id: "ej_a", nombre: "Hip Thrust", series: 2, reps: 8, calentamiento: 1 }] } },
      gym_registros: { "2026-07-06_ej_a_0_peso": "62.5", "2026-07-06_ej_a_0_check": true, "2026-07-06_ej_a_1_rir": "0", "2026-07-06_ej_x_0_peso": "40", "2026-07-06_MARTES_nota": "bien" },
    },
  };

  it.each([
    ["creado por la app", () => estadoConPesos(SEMANAS, { hechas: true })],
    ["migrado del formato anterior", () => migrateV1ToV2(antiguo)],
  ])("%s: sube sin rechazos y llega idéntico a un teléfono nuevo", async (_n, crear) => {
    const servidor = crearServidor();
    const estado = normalizarEstado(crear());
    const [a, b] = [crearDispositivo(servidor, estado), crearDispositivo(servidor)];
    a.encolar(TODO);
    expect(await a.subir()).toMatchObject({ ok: true, failed: [], pending: 0 });
    await b.bajar();
    expect(normalizarEstado(b.estado)).toEqual(b.estado); // la app no le encuentra huecos
    await a.bajar();
    expect(b.estado).toEqual(a.estado);
    const porId = (e) => ({ ...e, sessions: [...e.sessions].sort((x, y) => (x.id < y.id ? -1 : 1)) });
    expect(porId(b.estado)).toEqual(porId(estado));
  });
});

describe("teléfono recién instalado que entra en una cuenta con historial", () => {
  // La cuenta, como queda tras migrar: rutina y ajustes sin fecha (1970).
  const deSiempre = () => {
    const e = normalizarEstado(estadoConPesos({ "2026-06-29": { ej_a: [60] } }, { hechas: true }));
    return { ...e, userSettings: { ...e.userSettings, weeklyGoalDays: 5, weeklyGoalHistory: [{ fromWeek: null, days: 5 }] } };
  };
  const instalado = () => normalizarEstado(estadoInicial(RUTINA_DEFAULT));
  const conBienvenida = () => {
    const e = instalado();
    const ahora = "2026-12-22T10:00:00.000Z";
    const elegida = conRutinaActiva({ ...e, routines: [] }, prepararParaGuardar(e.routines[0], ahora), "2026-12-22", ahora);
    return conMetaSemanal(elegida, 2, "2026-12-21", ahora);
  };

  it.each([["sin tocar", instalado], ["con plantilla y meta elegidas hoy", conBienvenida]])("%s: la rutina y la meta de la cuenta mandan en los dos", async (_n, crear) => {
    for (let i = 0; i < 8; i++) { // los id son al azar: con uno solo podría acertar por suerte
      const servidor = crearServidor();
      const [viejo, nuevo] = [crearDispositivo(servidor, deSiempre()), crearDispositivo(servidor, crear())];
      const buena = rutinaActiva(viejo.estado).id;
      nuevo.encolar(TODO);
      expect(await nuevo.subir()).toMatchObject({ ok: true, pushed: 0, pending: 1 }); // aún no hay nada que valga
      expect(servidor.filas("gym_routines")).toHaveLength(0);
      viejo.encolar(TODO);
      for (const d of [viejo, nuevo, viejo, nuevo]) await d.sincronizar();
      for (const d of [viejo, nuevo]) {
        expect(rutinaActiva(d.estado).id).toBe(buena);
        expect(d.estado.userSettings.weeklyGoalDays).toBe(5);
      }
      expect(nuevo.estado).toEqual(viejo.estado);
    }
  });
});

describe("convergencia con ediciones, borrados y cortes al azar", () => {
  const azar = (semilla) => () => { // mulberry32: reproducible por semilla
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it.each(Array.from({ length: 30 }, (_, i) => i + 1))("semilla %i: tres dispositivos y el servidor acaban iguales", async (semilla) => {
    const r = azar(semilla);
    const entero = (n) => Math.floor(r() * n);
    const servidor = crearServidor({ maxRows: 4 });
    const ds = [crearDispositivo(servidor, estadoBase()), crearDispositivo(servidor), crearDispositivo(servidor)];
    ds[0].encolar(TODO);
    for (const d of ds) await d.sincronizar();

    let id = 100;
    servidor.averia = () => ["sinRed", "respuestaPerdida"][entero(6)];
    for (let i = 0; i < 40; i++) {
      const d = ds[entero(3)];
      const cuando = T(`11:0${entero(8)}`); // pocas fechas posibles: muchos empates
      const [s] = d.estado.sessions;
      const accion = entero(5);
      const series = s.exercises.flatMap((e) => e.sets);
      const elegida = series[entero(series.length)].id;
      if (accion === 0) d.editarSerie(elegida, { deletedAt: cuando }, cuando);
      else if (accion === 1) {
        const n = id++;
        const [e, ...resto] = s.exercises;
        d.estado = { ...d.estado, sessions: [{ ...s, updatedAt: fecha(s, cuando), exercises: [{ ...e, updatedAt: fecha(e, cuando), sets: [...e.sets, crearSet(n, { setIndex: entero(4), updatedAt: cuando })] }, ...resto] }] };
        d.encolar(set(n));
      } else if (accion === 2) await d.sincronizar();
      else d.editarSerie(elegida, { weight: 50 + entero(8) * 1.25, deletedAt: null }, cuando);
    }

    servidor.averia = () => undefined;
    for (let vuelta = 0; vuelta < 3; vuelta++) for (const d of ds) expect((await d.sincronizar()).ok).toBe(true);
    expect(ds[1].estado).toEqual(ds[0].estado);
    expect(ds[2].estado).toEqual(ds[0].estado);
    const { delta } = await pullRemoteChanges(servidor, USER, null, RAPIDO);
    expect(mergeState(null, delta)).toEqual(ds[0].estado);
    for (const d of ds) expect(peekOutbox(d.storage)).toEqual([]);
  });
});

describe("compareVersions y nextUpdatedAt", () => {
  it("compareVersions es antisimétrica y da 0 solo con el mismo contenido", () => {
    const [x, y] = [crearRutina(1, { name: "A" }), crearRutina(1, { name: "B" })];
    expect(Math.sign(compareVersions("routine", x, y))).toBe(-Math.sign(compareVersions("routine", y, x)));
    const reordenada = { ...x, days: x.days.map(({ id, ...resto }) => ({ ...resto, id })) }; // jsonb
    expect(compareVersions("routine", x, reordenada)).toBe(0);
  });

  it("una edición siempre es posterior a la que sustituye, aunque el reloj vaya atrasado", () => {
    const ahora = Date.parse(T("10:00"));
    expect(nextUpdatedAt(T("09:00"), ahora)).toBe(T("10:00"));
    expect(nextUpdatedAt(T("11:00"), ahora)).toBe("2026-12-22T11:00:00.001Z");
    expect(nextUpdatedAt(null, ahora)).toBe(T("10:00"));
  });
});
