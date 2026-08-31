import { describe, it, expect } from "vitest";
import { generarRespaldo, validarRespaldo, normalizarRespaldo, sanearRutina } from "./respaldo.js";
import { DIAS } from "../constants/rutina.js";

const rutinaOk = {
  MARTES: {
    label: "Lower A 🍑",
    color: "#FF6B9D",
    ejercicios: [{ id: "ej_a", nombre: "Hip Thrust", series: 4, reps: 8, catalogoId: "1409" }],
  },
};

describe("sanearRutina", () => {
  it("completa los 7 días (un respaldo al que le faltan tumbaba el tracker)", () => {
    const r = sanearRutina(rutinaOk);
    expect(Object.keys(r).sort()).toEqual([...DIAS].sort());
    for (const d of DIAS) expect(Array.isArray(r[d].ejercicios)).toBe(true);
  });

  it("un día ausente queda como descanso, no como entreno vacío", () => {
    const r = sanearRutina(rutinaOk);
    expect(r.DOMINGO).toEqual({ label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] });
  });

  it("conserva intactos los días buenos, incluido catalogoId", () => {
    const r = sanearRutina(rutinaOk);
    expect(r.MARTES.label).toBe("Lower A 🍑");
    expect(r.MARTES.color).toBe("#FF6B9D");
    expect(r.MARTES.ejercicios[0]).toEqual({ id: "ej_a", nombre: "Hip Thrust", series: 4, reps: 8, catalogoId: "1409" });
  });

  it("`ejercicios` que no es array se vuelve array vacío", () => {
    expect(sanearRutina({ MARTES: { ejercicios: "corrupto" } }).MARTES.ejercicios).toEqual([]);
    expect(sanearRutina({ MARTES: { ejercicios: null } }).MARTES.ejercicios).toEqual([]);
    expect(sanearRutina({ MARTES: { ejercicios: { 0: "x" } } }).MARTES.ejercicios).toEqual([]);
  });

  it("descarta entradas basura pero mantiene las buenas", () => {
    const r = sanearRutina({
      MARTES: { ejercicios: [null, "texto", { sinNombre: 1 }, { nombre: "Sentadilla", series: 3, reps: 10 }] },
    });
    expect(r.MARTES.ejercicios).toHaveLength(1);
    expect(r.MARTES.ejercicios[0].nombre).toBe("Sentadilla");
  });

  it("asigna id estable a los ejercicios que no lo traen", () => {
    const r = sanearRutina({ MARTES: { ejercicios: [{ nombre: "Sentadilla", series: 3, reps: 10 }] } });
    expect(r.MARTES.ejercicios[0].id).toMatch(/^ej_/);
  });

  it("normaliza series/reps inválidos a valores usables", () => {
    const r = sanearRutina({
      MARTES: { ejercicios: [{ nombre: "X", series: "abc", reps: -5 }, { nombre: "Y", series: "4", reps: 8.7 }] },
    });
    expect(r.MARTES.ejercicios[0]).toMatchObject({ series: 3, reps: 12 });
    expect(r.MARTES.ejercicios[1]).toMatchObject({ series: 4, reps: 8 });
  });

  it("aguanta null / undefined / basura como rutina entera", () => {
    for (const entrada of [null, undefined, "texto", 42]) {
      const r = sanearRutina(entrada);
      expect(Object.keys(r)).toHaveLength(7);
      for (const d of DIAS) expect(r[d].ejercicios).toEqual([]);
    }
  });
});

describe("ida y vuelta generar → validar → normalizar", () => {
  it("un respaldo generado se valida y se normaliza sin perder nada", () => {
    const registros = { "2026-08-24_ej_a_0_peso": "62.5", "2026-08-24_MARTES_nota": "buen día" };
    const respaldo = generarRespaldo({ rutina: rutinaOk, registros, prefs: { tema: "light", nombre: "XIME" } });
    expect(validarRespaldo(respaldo)).toBe(true);
    const datos = normalizarRespaldo(respaldo);
    expect(datos.registros).toEqual(registros);
    expect(datos.prefs).toEqual({ tema: "light", nombre: "XIME" });
    expect(datos.rutina.MARTES.ejercicios[0].id).toBe("ej_a");
    expect(Object.keys(datos.rutina)).toHaveLength(7); // saneado al vuelo
  });

  it("normalizarRespaldo sanea también un respaldo con la rutina rota", () => {
    const respaldo = generarRespaldo({ rutina: { MARTES: { ejercicios: "corrupto" } }, registros: {}, prefs: {} });
    const datos = normalizarRespaldo(respaldo);
    expect(datos.rutina.MARTES.ejercicios).toEqual([]);
    expect(Object.keys(datos.rutina)).toHaveLength(7);
  });
});
