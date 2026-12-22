import { describe, it, expect } from "vitest";
import {
  EPOCH, TABLES, stateToRows, rowsToState, settingsToRow, rowToSettings, sessionToRow, setToRow, rowToSet,
} from "./mappers.js";
import {
  USER, T, uuid, crearServidor, crearAjustes, crearEstado, crearEjercicio, crearRutina, crearSesion, crearSet,
} from "./supabaseSimulado.js";

// Un estado con todos los casos delicados y ningún campo del contrato en su valor por defecto.
const estadoCompleto = () => crearEstado({
  routines: [crearRutina(1), crearRutina(2, { isActive: false, days: [], updatedAt: EPOCH, deletedAt: T("11:00") })],
  sessions: [
    crearSesion(10, [
      crearEjercicio(20, [
        crearSet(30, { setType: "warmup", weight: 22.5, reps: 12, rir: 4.5, targetReps: 10 }),
        crearSet(31, { setIndex: 1, weight: 62.25, reps: null, rir: 0 }),
        crearSet(32, { setIndex: 2, setType: "dropset", weight: 0, reps: 6, rir: null, completed: false, completedAt: null }),
        crearSet(33, { setIndex: 3, weight: null, targetReps: null, deletedAt: T("10:30"), updatedAt: T("10:30") }),
      ], { supersetGroupId: "ss-1", notes: "agarre ancho" }),
      crearEjercicio(21, [], { order: 1, libraryId: null, deletedAt: T("10:31") }),
    ], { routineId: uuid(1), status: "completed", completedAt: "2026-12-22T11:02:03.456Z", notes: "buen día\n💪" }),
    crearSesion(11, [], {
      weekday: null, color: null, routineDayId: null, startedAt: null, lastSetAt: null, notes: null,
      status: "abandoned", workoutDate: "2026-12-01", weekKey: "2026-11-30", updatedAt: EPOCH,
    }),
  ],
});

describe("ida y vuelta", () => {
  it("no pierde ningún campo del contrato v2", () => {
    const estado = estadoCompleto();
    expect(rowsToState(stateToRows(estado, USER))).toEqual(estado);
  });

  it("tampoco pasando por lo que devuelve Postgres (numeric como texto, +00:00, jsonb reordenado)", async () => {
    const estado = estadoCompleto();
    const servidor = crearServidor();
    const filas = stateToRows(estado, USER);
    for (const { table, key } of TABLES) await servidor.from(table).upsert(filas[table], { onConflict: key === "id" ? "user_id,id" : key });
    const guardadas = Object.fromEntries(TABLES.map(({ table }) => [table, servidor.filas(table)]));
    expect(guardadas.gym_workout_sets[1].weight).toBe("62.25"); // el servidor simulado sí devuelve texto
    expect(guardadas.gym_workout_sets[1].updated_at).toMatch(/\+00:00$/);
    expect(rowsToState(guardadas)).toEqual(estado);
  });
});

describe("valores", () => {
  it("reps null, rir 0 y peso 0 no se confunden entre sí", () => {
    const fila = setToRow(crearSet(1, { reps: null, rir: 0, weight: 0 }), USER, uuid(2));
    expect(fila).toMatchObject({ reps: null, rir: 0, weight: 0, target_reps: 8 });
    expect(rowToSet({ ...fila, rir: "0.0", weight: "0.00" })).toMatchObject({ reps: null, rir: 0, weight: 0 });
  });

  it("redondea a los decimales de la columna, como Postgres", () => {
    const peso = (weight) => setToRow(crearSet(1, { weight }), USER, uuid(2)).weight;
    expect(peso(20.4117)).toBe(20.41); // 45 lb
    expect(peso(1.005)).toBe(1.01);
    expect(peso(62.25)).toBe(62.25);
  });

  it("todas las filas de una tabla llevan las mismas columnas aunque falten campos", () => {
    const claves = (o) => Object.keys(o).sort();
    expect(claves(sessionToRow({ id: uuid(1) }, USER))).toEqual(claves(sessionToRow(crearSesion(1), USER)));
    expect(claves(setToRow({ id: uuid(1) }, USER, uuid(2)))).toEqual(claves(setToRow(crearSet(1), USER, uuid(2))));
  });

  it("sin updatedAt, o ilegible, cuenta como dato antiguo", () => {
    expect(sessionToRow(crearSesion(1, [], { updatedAt: undefined }), USER).updated_at).toBe(EPOCH);
    expect(sessionToRow(crearSesion(1, [], { updatedAt: "ayer" }), USER).updated_at).toBe(EPOCH);
  });

  it("los ajustes conservan el historial de metas", () => {
    const ajustes = crearAjustes();
    expect(rowToSettings(settingsToRow(ajustes, USER))).toEqual(ajustes);
  });
});
