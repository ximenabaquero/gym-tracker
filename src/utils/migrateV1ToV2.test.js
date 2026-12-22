import { describe, it, expect } from "vitest";
import { migrateV1ToV2 } from "./migrateV1ToV2.js";
import { esEstadoV2, rutinaActiva, diaDeRutina, SIN_FECHA } from "./esquemaV2.js";
import { rachaSemanal } from "./racha.js";
import { sincronizarSesionesAbiertas } from "./sesionActiva.js";
import { materializarSesiones } from "./sesiones.js";
import { comprimirDoc } from "./compacto.js";
import { claveRegistro, claveNota, claveTiempo, calcularStreak } from "./registros.js";
import { addDiasKey } from "./fecha.js";
import { DIAS } from "../constants/rutina.js";

const W = "2026-07-13"; // lunes
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const local = (d, h = 0, m = 0) => new Date(2026, 6, d, h, m); // día de julio de 2026

const ej = (id, nombre, series, reps, extra) => ({ id, nombre, series, reps, ...extra });
const rutina = () => ({
  MARTES: { label: "Lower A 🍑", color: "#FF6B9D", ejercicios: [
    ej("ej_a", "Hip Thrust", 2, 10, { catalogoId: "1409" }),
    ej("ej_b", "Sentadilla", 2, 8, { calentamiento: 1 }),
  ] },
  JUEVES: { label: "Upper", color: "#00AAFF", ejercicios: [ej("ej_c", "Remo", 1, 12)] },
});

const hecha = (semana, id, n, peso) => ({
  [claveRegistro(semana, id, n)]: true,
  ...(peso === undefined ? {} : { [claveRegistro(semana, id, n, "peso")]: peso }),
});
const martesCompleto = (semana = W) => ({
  ...hecha(semana, "ej_a", 0, "60"), ...hecha(semana, "ej_a", 1, "62.5"),
  ...hecha(semana, "ej_b", 0, "20"), ...hecha(semana, "ej_b", 1, "50"),
});
const crudo = (claves, capturedAt = local(17, 12)) => ({ capturedAt: capturedAt.toISOString(), claves });
const migrar = (registros, r = rutina(), capturedAt) =>
  migrateV1ToV2(crudo({ gym_rutina: r, gym_registros: registros }, capturedAt));
const series = (s) => s.exercises.flatMap((e) => e.sets);

describe("contrato", () => {
  it("dos teléfonos que migran lo mismo en fechas distintas acaban igual, sin fecha de hoy", () => {
    const [a, b] = [local(17, 12), local(29, 9)].map((d) => migrar(martesCompleto(), rutina(), d));
    expect(b.routines).toEqual(a.routines);
    expect(b.sessions).toEqual(a.sessions);
    expect([a.routines[0].updatedAt, a.userSettings.updatedAt]).toEqual([SIN_FECHA, SIN_FECHA]);
    const ultimo = a.sessions[0].exercises[0].sets[0].updatedAt; // la del entreno, no la de migrar
    expect(ultimo.slice(0, 10)).toBe("2026-07-14");
  });

  it("convierte un día completo en una sesión con todo lo que se hizo", () => {
    const e = migrar({
      ...martesCompleto(),
      [claveRegistro(W, "ej_a", 0, "reps")]: "9",
      [claveRegistro(W, "ej_a", 0, "rir")]: "0",
      [claveNota(W, "MARTES")]: "buen día",
    });
    expect(esEstadoV2(e)).toBe(true);
    expect(e.schemaVersion).toBe(2);
    expect(e.userSettings).toMatchObject({ schemaVersion: 2, weeklyGoalDays: 2, defaultRestSeconds: 90, defaultWeightStep: 2.5, unit: "kg" });
    expect(e.sessions).toHaveLength(1);
    const [s] = e.sessions;
    expect(s).toMatchObject({
      weekday: "MARTES", dayNameSnapshot: "Lower A 🍑", workoutDate: "2026-07-14", weekKey: W,
      status: "completed", notes: "buen día", deletedAt: null,
      routineId: e.routines[0].id, routineDayId: diaDeRutina(e.routines[0], "MARTES").id,
    });
    expect(s.exercises.map((x) => [x.exerciseKey, x.libraryId, x.nameSnapshot]))
      .toEqual([["ej_a", "1409", "Hip Thrust"], ["ej_b", null, "Sentadilla"]]);
    expect(s.exercises[0].sets[0]).toMatchObject({ setIndex: 0, setType: "working", weight: 60, reps: 9, rir: 0, completed: true, targetReps: 10 });
    expect(s.exercises[0].sets[1]).toMatchObject({ weight: 62.5, reps: null, rir: null });
    expect(s.exercises[1].sets.map((x) => x.setType)).toEqual(["warmup", "working"]);
  });

  it("todas las filas llevan UUID propio, updatedAt y deletedAt", () => {
    const e = migrar({ ...martesCompleto(), ...hecha(W, "ej_c", 0, "30") });
    const filas = [...e.routines, ...e.sessions, ...e.sessions.flatMap((s) => [...s.exercises, ...series(s)])];
    for (const f of filas) {
      expect(f.id).toMatch(UUID);
      expect(new Date(f.updatedAt).toISOString()).toBe(f.updatedAt);
      expect(f.deletedAt).toBeNull();
    }
    expect(new Set(filas.map((f) => f.id)).size).toBe(filas.length);
  });
});

describe("pura, determinista e idempotente", () => {
  const entrada = () => crudo({ gym_rutina: rutina(), gym_registros: { ...martesCompleto(), ...hecha(W, "ej_c", 0, "30,5") } });

  it("una o dos veces da exactamente lo mismo", () => {
    const una = migrateV1ToV2(entrada());
    expect(migrateV1ToV2(una)).toEqual(una);
    expect(migrateV1ToV2(JSON.parse(JSON.stringify(una)))).toEqual(una);
    expect(migrateV1ToV2(entrada())).toEqual(una);
  });

  it("no modifica la entrada", () => {
    const e = entrada();
    migrateV1ToV2(e);
    expect(e).toEqual(entrada());
  });

  it("acepta las claves como texto JSON, tal como están en localStorage", () => {
    const { capturedAt, claves } = entrada();
    const texto = Object.fromEntries(Object.entries(claves).map(([k, v]) => [k, JSON.stringify(v)]));
    expect(migrateV1ToV2({ capturedAt, claves: texto })).toEqual(migrateV1ToV2(entrada()));
  });

  it("entrenar más semanas no cambia los UUID de lo anterior", () => {
    const antes = migrar(martesCompleto()).sessions[0];
    const despues = migrar({ ...martesCompleto(), ...martesCompleto(addDiasKey(W, 7)) }, rutina(), local(24, 12)).sessions[0];
    expect(despues.id).toBe(antes.id);
    expect(series(despues).map((s) => s.id)).toEqual(series(antes).map((s) => s.id));
  });
});

describe("rutinas vacías", () => {
  it("sin datos, con basura o con días sin ejercicios sale una rutina usable de 7 días", () => {
    for (const r of [undefined, null, {}, "no es json", { LUNES: null }, { LUNES: { ejercicios: "x" } }, { LUNES: { label: "A", ejercicios: [] } }]) {
      const e = migrateV1ToV2(crudo({ gym_rutina: r, gym_registros: {} }));
      expect(rutinaActiva(e).days.map((d) => d.weekday)).toEqual(DIAS);
      expect(rutinaActiva(e).days.every((d) => d.exercises.length === 0)).toBe(true);
      expect(e.sessions).toEqual([]);
      expect(e.userSettings.weeklyGoalDays).toBe(1);
      expect(migrateV1ToV2(e)).toEqual(e);
    }
    expect(esEstadoV2(migrateV1ToV2(undefined))).toBe(true);
  });

  it("una nota en un día de descanso no se pierde ni cuenta como entreno", () => {
    const [s] = migrar({ [claveNota(W, "LUNES")]: "me dolía la rodilla" }).sessions;
    expect(s).toMatchObject({ weekday: "LUNES", workoutDate: W, notes: "me dolía la rodilla", status: "abandoned", exercises: [] });
  });
});

describe("pesos", () => {
  it("la coma decimal se normaliza y lo que no es un número queda en null", () => {
    const [s] = migrar({ ...hecha(W, "ej_a", 0, "62,5"), ...hecha(W, "ej_a", 1, "abc") }).sessions;
    expect(s.exercises[0].sets.map((x) => x.weight)).toEqual([62.5, null]);
    expect(s.exercises[0].sets.every((x) => x.completed)).toBe(true);
  });
});

describe("entrenos en curso y medianoche", () => {
  const aMedias = {
    ...hecha(W, "ej_a", 0, "60"),
    [claveTiempo(W, "MARTES", "inicio")]: String(local(14, 23, 20).getTime()),
    [claveTiempo(W, "MARTES", "fin")]: String(local(14, 23, 50).getTime()),
  };

  it("a medias hoy sigue en curso, con lo pendiente dentro", () => {
    const [s] = migrar(aMedias, rutina(), local(14, 23, 55)).sessions;
    expect(s).toMatchObject({ status: "in_progress", completedAt: null, startedAt: local(14, 23, 20).toISOString(), lastSetAt: local(14, 23, 50).toISOString() });
    expect(series(s).map((x) => x.completed)).toEqual([true, false, false, false]);
  });

  it("si cruza la medianoche conserva la fecha en que empezó y sigue en curso", () => {
    const [s] = migrar(aMedias, rutina(), local(15, 0, 20)).sessions;
    expect(s).toMatchObject({ workoutDate: "2026-07-14", weekKey: W, status: "in_progress" });
  });

  it("pasado su día queda como abandonada, sin perder los pesos", () => {
    const [s] = migrar(aMedias, rutina(), local(17, 12)).sessions;
    expect(s.status).toBe("abandoned");
    expect(s.exercises[0].sets[0].weight).toBe(60);
  });

  it("un entreno del domingo que acaba el lunes no cambia de semana", () => {
    const r = { DOMINGO: { label: "Full", color: "#fff", ejercicios: [ej("ej_d", "Peso muerto", 1, 5)] } };
    const [s] = migrar({
      ...hecha(W, "ej_d", 0, "80"),
      [claveTiempo(W, "DOMINGO", "inicio")]: String(local(19, 23, 40).getTime()),
      [claveTiempo(W, "DOMINGO", "fin")]: String(local(20, 0, 15).getTime()),
    }, r, local(20, 0, 20)).sessions;
    expect(s).toMatchObject({ workoutDate: "2026-07-19", weekKey: W, status: "completed", completedAt: local(20, 0, 15).toISOString() });
  });
});

describe("ejercicios renombrados, borrados o sin guía", () => {
  const conPrevio = (nueva) => {
    const registros = martesCompleto();
    const previo = comprimirDoc(materializarSesiones({ rutina: rutina(), registros }));
    return migrateV1ToV2(crudo({ gym_rutina: nueva, gym_registros: registros, gym_data_v3: previo }));
  };

  it("renombrado: la sesión guarda el nombre de entonces y la misma clave", () => {
    const r = rutina();
    r.MARTES.ejercicios[0].nombre = "Empuje de cadera";
    const e = conPrevio(r);
    expect(e.sessions[0].exercises[0]).toMatchObject({ exerciseKey: "ej_a", nameSnapshot: "Hip Thrust" });
    expect(diaDeRutina(rutinaActiva(e), "MARTES").exercises[0]).toMatchObject({ exerciseKey: "ej_a", name: "Empuje de cadera" });
  });

  it("borrado: su historial se conserva con el nombre que tenía", () => {
    const r = rutina();
    r.MARTES.ejercicios.splice(0, 1);
    const todos = conPrevio(r).sessions.flatMap((s) => s.exercises);
    const borrado = todos.find((x) => x.exerciseKey === "ej_a");
    expect(borrado.nameSnapshot).toBe("Hip Thrust");
    expect(borrado.sets.map((x) => x.weight)).toEqual([60, 62.5]);
  });

  it("borrado y sin documento previo: se conservan los pesos aunque no se sepa el nombre", () => {
    const e = migrar({ ...hecha(W, "ej_viejo", 0, "45") });
    const x = e.sessions.flatMap((s) => s.exercises).find((y) => y.exerciseKey === "ej_viejo");
    expect(x).toMatchObject({ nameSnapshot: "Ejercicio eliminado", libraryId: null });
    expect(x.sets[0].weight).toBe(45);
  });
});

describe("datos parciales o de versiones anteriores", () => {
  it("si el historial plano está corrupto se recupera del documento de sesiones", () => {
    const registros = { ...martesCompleto(), [claveNota(W, "MARTES")]: "nota", [claveRegistro(W, "ej_a", 0, "rir")]: "0" };
    const doc = materializarSesiones({ rutina: rutina(), registros });
    const esperado = migrar(registros);
    for (const v3 of [doc, comprimirDoc(doc), JSON.stringify(comprimirDoc(doc))]) {
      expect(migrateV1ToV2(crudo({ gym_rutina: rutina(), gym_registros: "{roto", gym_data_v3: v3 })).sessions).toEqual(esperado.sessions);
    }
  });

  it("un documento de sesiones corrupto no impide migrar", () => {
    const e = migrateV1ToV2(crudo({ gym_rutina: rutina(), gym_registros: martesCompleto(), gym_data_v3: { v: 4, ses: 7 } }));
    expect(e.sessions).toHaveLength(1);
  });

  it("primera versión: claves por nombre, sin ids y con la semana en domingo", () => {
    const r = { MARTES: { label: "Lower", color: "#f00", ejercicios: [{ nombre: "Hip Thrust", series: 1, reps: 8 }] } };
    const datos = crudo({ gym_rutina: r, gym_registros: {
      "2026-07-12_MARTES_Hip Thrust_0_check": true,
      "2026-07-12_MARTES_Hip Thrust_0_peso": "55,5",
      "2026-07-12_MARTES_Ya borrado_0_peso": "20",
      "2026-07-12_MARTES_nota": "ok",
    } });
    const e = migrateV1ToV2(datos);
    expect(migrateV1ToV2(datos)).toEqual(e); // los ids que faltaban no salen del azar
    const todos = e.sessions.flatMap((s) => s.exercises);
    const clave = diaDeRutina(rutinaActiva(e), "MARTES").exercises[0].exerciseKey;
    expect(e.sessions.every((s) => s.weekKey === W)).toBe(true);
    expect(todos.find((x) => x.exerciseKey === clave).sets[0]).toMatchObject({ weight: 55.5, completed: true });
    expect(todos.find((x) => x.nameSnapshot === "Ya borrado").sets[0].weight).toBe(20);
    expect(e.sessions.find((s) => s.weekday === "MARTES").notes).toBe("ok");
  });

  it("una copia de seguridad antigua se reconoce por su contenido, no por su número", () => {
    for (const schemaVersion of [undefined, 1, 2, 3, 4]) {
      const copia = { app: "xime-gym-tracker", schemaVersion, exportedAt: local(17, 12).toISOString(), rutina: rutina(), registros: martesCompleto() };
      expect(migrateV1ToV2(copia)).toEqual(migrar(martesCompleto()));
    }
  });
});

describe("rachas e historial fijo", () => {
  // Cuatro semanas entrenando 3 días de 5, que es lo que pedía la regla antigua.
  const cinco = () => Object.fromEntries(DIAS.slice(0, 5).map((d, i) => [d, { label: d, color: "#fff", ejercicios: [ej(`ej_${i}`, `E${i}`, 2, 10)] }]));
  const historial = () => Object.assign({}, ...[0, 1, 2, 3].flatMap((n) => [0, 1, 2].flatMap((i) =>
    [0, 1].map((s) => hecha(addDiasKey(W, -7 * n), `ej_${i}`, s, "40")))));
  const migrado = () => migrar(historial(), cinco(), local(17, 12));

  it("la racha es la misma que enseñaba la app antes de migrar", () => {
    const e = migrado();
    expect(calcularStreak(historial(), cinco(), W)).toBe(4);
    // La semana en curso pide ya la meta nueva (5 días): va a medias, no suma pero no rompe.
    expect(e.userSettings.weeklyGoalDays).toBe(5);
    expect(rachaSemanal(e, addDiasKey(W, -7))).toBe(3);
    expect(rachaSemanal(e, W)).toBeGreaterThanOrEqual(3);
  });

  it("agregar una serie a la rutina no altera sesiones ni rachas pasadas", () => {
    const e = migrado();
    const antes = structuredClone(e.sessions);
    const racha = rachaSemanal(e, W);
    const editado = {
      ...e,
      routines: e.routines.map((r) => ({
        ...r, days: r.days.map((d) => ({ ...d, exercises: d.exercises.map((x) => ({ ...x, name: x.name + " nuevo", targetSets: x.targetSets + 1 })) })),
      })),
    };
    const despues = sincronizarSesionesAbiertas(editado, "2026-07-17", local(17, 12).toISOString());
    expect(despues.sessions).toEqual(antes);
    expect(rachaSemanal(despues, W)).toBe(racha);
    // Con el formato antiguo, la misma edición dejaba la racha en 0.
    const r = cinco();
    for (const d of Object.values(r)) d.ejercicios[0].series++;
    expect(calcularStreak(historial(), r, W)).toBe(0);
  });
});
