import { describe, it, expect } from "vitest";
import { generarRespaldo, validarRespaldo, normalizarRespaldo, respaldoDeEmergencia } from "./respaldo.js";
import { migrateV1ToV2 } from "./migrateV1ToV2.js";
import { comprimirEstado } from "./compactoV2.js";
import { CLAVE_ESTADO } from "./persistenciaV2.js";
import { diaDeRutina, rutinaActiva, COLOR_DESCANSO, LABEL_DESCANSO } from "./esquemaV2.js";
import { DIAS } from "../constants/rutina.js";

const rutinaOk = {
  MARTES: {
    label: "Lower A 🍑",
    color: "#FF6B9D",
    ejercicios: [{ id: "ej_a", nombre: "Hip Thrust", series: 4, reps: 8, catalogoId: "1409" }],
  },
};
const registrosOk = { "2026-08-24_ej_a_0_peso": "62.5", "2026-08-24_MARTES_nota": "buen día" };

// Una copia como las que descargaba la app antes, en cualquiera de sus versiones.
const antigua = (rutina, registros = {}, extra = {}) => ({
  app: "xime-gym-tracker", schemaVersion: 4, exportedAt: "2026-08-28T12:00:00.000Z", rutina, registros, ...extra,
});
const rutinaDe = (copia) => rutinaActiva(normalizarRespaldo(copia).estado);
const dia = (rutina, d) => diaDeRutina(rutina, d);

describe("rutinas incompletas o editadas a mano", () => {
  it("completa los 7 días (un respaldo al que le faltan tumbaba el tracker)", () => {
    const r = rutinaDe(antigua(rutinaOk));
    expect(r.days.map((d) => d.weekday)).toEqual(DIAS);
    for (const d of r.days) expect(Array.isArray(d.exercises)).toBe(true);
  });

  it("un día ausente queda como descanso, no como entreno vacío", () => {
    expect(dia(rutinaDe(antigua(rutinaOk)), "DOMINGO")).toMatchObject({ label: LABEL_DESCANSO, color: COLOR_DESCANSO, exercises: [] });
  });

  it("conserva intactos los días buenos, incluido el vínculo al catálogo", () => {
    const d = dia(rutinaDe(antigua(rutinaOk)), "MARTES");
    expect(d.label).toBe("Lower A 🍑");
    expect(d.color).toBe("#FF6B9D");
    expect(d.exercises[0]).toMatchObject({ exerciseKey: "ej_a", name: "Hip Thrust", targetSets: 4, targetReps: 8, libraryId: "1409" });
  });

  it("`ejercicios` que no es array se vuelve array vacío", () => {
    for (const ejercicios of ["corrupto", null, { 0: "x" }]) {
      expect(dia(rutinaDe(antigua({ MARTES: { ejercicios } })), "MARTES").exercises).toEqual([]);
    }
  });

  it("descarta entradas basura pero mantiene las buenas", () => {
    const d = dia(rutinaDe(antigua({
      MARTES: { ejercicios: [null, "texto", { sinNombre: 1 }, { nombre: "Sentadilla", series: 3, reps: 10 }] },
    })), "MARTES");
    expect(d.exercises.map((e) => e.name)).toEqual(["Sentadilla"]);
  });

  it("asigna clave estable a los ejercicios que no la traen", () => {
    const d = dia(rutinaDe(antigua({ MARTES: { ejercicios: [{ nombre: "Sentadilla", series: 3, reps: 10 }] } })), "MARTES");
    expect(d.exercises[0].exerciseKey).toMatch(/^ej_/);
  });

  it("normaliza series/reps inválidos a valores usables", () => {
    const d = dia(rutinaDe(antigua({
      MARTES: { ejercicios: [{ nombre: "X", series: "abc", reps: -5 }, { nombre: "Y", series: "4", reps: 8.7 }] },
    })), "MARTES");
    expect(d.exercises[0]).toMatchObject({ targetSets: 3, targetReps: 12 });
    expect(d.exercises[1]).toMatchObject({ targetSets: 4, targetReps: 8 });
  });

  it("aguanta null / undefined / basura como rutina entera", () => {
    for (const entrada of [null, undefined, "texto", 42]) {
      const r = rutinaDe(antigua(entrada));
      expect(r.days).toHaveLength(7);
      for (const d of r.days) expect(d.exercises).toEqual([]);
    }
  });

  it("lo mismo vale para un archivo v2 estropeado", () => {
    const { estado } = normalizarRespaldo({ routines: [{ days: [{ weekday: "LUNES", exercises: "x" }, null] }], sessions: [null, { workoutDate: "2026-07-14" }] });
    expect(rutinaActiva(estado).days).toHaveLength(7);
    expect(estado.sessions).toHaveLength(1);
    expect(estado.sessions[0]).toMatchObject({ weekKey: "2026-07-13", exercises: [], status: "abandoned" });
  });
});

describe("ida y vuelta generar → validar → normalizar", () => {
  const estado = () => migrateV1ToV2(antigua(rutinaOk, registrosOk));

  it("un respaldo generado se valida y se normaliza sin perder nada", () => {
    const prefs = { tema: "light", nombre: "XIME", rir: true };
    const archivo = JSON.parse(JSON.stringify(generarRespaldo({ estado: estado(), prefs })));
    expect(archivo.schemaVersion).toBe(2);
    expect(validarRespaldo(archivo)).toBe(true);
    expect(normalizarRespaldo(archivo)).toEqual({ estado: estado(), prefs });
  });

  it("una copia antigua, de la versión que sea, conserva historial, notas y preferencias", () => {
    for (const schemaVersion of [2, 3, 4]) {
      const copia = antigua(rutinaOk, registrosOk, { schemaVersion, prefs: { tema: "light" } });
      expect(validarRespaldo(copia)).toBe(true);
      const { estado: e, prefs } = normalizarRespaldo(copia);
      expect(prefs).toEqual({ tema: "light" });
      expect(e.sessions[0]).toMatchObject({ weekKey: "2026-08-24", weekday: "MARTES", notes: "buen día" });
      expect(e.sessions[0].exercises[0].sets[0].weight).toBe(62.5);
    }
  });
});

describe("validarRespaldo", () => {
  const v2 = () => generarRespaldo({ estado: migrateV1ToV2(antigua(rutinaOk)), prefs: {} });

  it("rechaza con un mensaje claro lo que no es una copia", () => {
    expect(() => validarRespaldo([])).toThrow("no es un respaldo válido");
    expect(() => validarRespaldo({ app: "otra" })).toThrow("no es un respaldo de XIME");
    expect(() => validarRespaldo({ ...antigua(rutinaOk), schemaVersion: undefined })).toThrow("versión de esquema");
    expect(() => validarRespaldo(antigua("x"))).toThrow("rutina válida");
    expect(() => validarRespaldo(antigua(rutinaOk, []))).toThrow("registros válidos");
    expect(() => validarRespaldo(antigua(rutinaOk, { a: 1 }))).toThrow("formato inválido");
    expect(() => validarRespaldo({ ...v2(), prefs: [] })).toThrow("preferencias inválidas");
  });

  it("rechaza las de una versión posterior, en los dos formatos", () => {
    expect(() => validarRespaldo({ ...antigua(rutinaOk), schemaVersion: 5 })).toThrow("más nueva");
    expect(() => validarRespaldo({ ...v2(), schemaVersion: 3 })).toThrow("más nueva");
  });
});

describe("copia de emergencia (pantalla de error)", () => {
  const de = (datos) => respaldoDeEmergencia({ getItem: (k) => datos[k] ?? null });

  it("sale del estado guardado y se puede restaurar", () => {
    const estado = migrateV1ToV2(antigua(rutinaOk, registrosOk));
    const copia = de({ [CLAVE_ESTADO]: comprimirEstado(estado), gym_rir: "true", gym_theme: "light" });
    expect(validarRespaldo(copia)).toBe(true);
    expect(normalizarRespaldo(copia)).toEqual({ estado, prefs: { tema: "light", timerAuto: true, sonido: true, nombre: "XIME", rir: true } });
  });

  it("si aún no se migró, sale de las claves antiguas", () => {
    const copia = de({ gym_rutina: JSON.stringify(rutinaOk), gym_registros: JSON.stringify(registrosOk), gym_schema_version: "4" });
    expect(validarRespaldo(copia)).toBe(true);
    expect(normalizarRespaldo(copia).estado.sessions).toHaveLength(1);
  });

  it("con el estado ilegible conserva al menos el texto original", () => {
    expect(de({ [CLAVE_ESTADO]: "{roto" }).ilegible).toBe("{roto");
  });
});
