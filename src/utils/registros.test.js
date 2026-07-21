import { describe, it, expect } from "vitest";
import { claveRegistro, claveNota, fmtPeso, getMaxPeso, progresoDia, diaCompletado, calcular1RM, volumenDia, calcularStreak } from "./registros.js";

const W = "2026-07-13";
const rutina = {
  MARTES: {
    label: "Lower",
    color: "#f00",
    ejercicios: [
      { id: "ej_a", nombre: "Press banca", series: 2, reps: 10 },
      { id: "ej_b", nombre: "Press banca", series: 2, reps: 10 }, // mismo nombre, otro id
    ],
  },
};

describe("claves", () => {
  it("clave v2 por id", () => {
    expect(claveRegistro(W, "ej_a", 0, "peso")).toBe("2026-07-13_ej_a_0_peso");
    expect(claveNota(W, "MARTES")).toBe("2026-07-13_MARTES_nota");
  });
});

describe("fmtPeso", () => {
  it("quita decimales innecesarios", () => {
    expect(fmtPeso(20.0)).toBe("20");
    expect(fmtPeso(22.5)).toBe("22.5");
    expect(fmtPeso(22.456)).toBe("22.46");
  });
});

describe("duplicados de nombre NO colisionan (ids distintos)", () => {
  const registros = {
    [claveRegistro(W, "ej_a", 0)]: true,
    [claveRegistro(W, "ej_a", 0, "peso")]: "60",
  };
  it("marcar series de uno no marca el otro", () => {
    expect(registros[claveRegistro(W, "ej_b", 0)]).toBeUndefined();
  });
  it("progresoDia cuenta cada instancia por separado", () => {
    const p = progresoDia(registros, W, "MARTES", rutina);
    expect(p).toEqual({ total: 4, hechas: 1, pct: 25 });
  });
  it("getMaxPeso es por id exacto", () => {
    expect(getMaxPeso(registros, W, "ej_a")).toBe(60);
    expect(getMaxPeso(registros, W, "ej_b")).toBe(null);
  });
});

describe("cálculos", () => {
  const registros = {
    [claveRegistro(W, "ej_a", 0)]: true,
    [claveRegistro(W, "ej_a", 0, "peso")]: "50",
    [claveRegistro(W, "ej_a", 1)]: true,
    [claveRegistro(W, "ej_a", 1, "peso")]: "55",
    [claveRegistro(W, "ej_b", 0)]: true, // sin peso
  };
  it("calcular1RM usa el mejor set (Epley)", () => {
    expect(calcular1RM(registros, W, "ej_a", 2, 10)).toBeCloseTo(55 * (1 + 10 / 30));
    expect(calcular1RM(registros, W, "ej_b", 2, 10)).toBe(null);
  });
  it("volumenDia suma solo series con check y peso", () => {
    expect(volumenDia(registros, W, "MARTES", rutina)).toBe(50 * 10 + 55 * 10);
  });
  it("diaCompletado exige todas las series", () => {
    expect(diaCompletado(registros, W, "MARTES", rutina)).toBe(false);
  });
});

describe("calcularStreak", () => {
  // Rutina con 3 días de entrenamiento de 1 ejercicio × 1 serie
  const r3 = {};
  ["LUNES", "MARTES", "JUEVES"].forEach((d, i) => {
    r3[d] = { label: d, color: "#000", ejercicios: [{ id: `st_${i}`, nombre: d, series: 1, reps: 10 }] };
  });
  const completarSemana = (registros, week) => {
    ["st_0", "st_1", "st_2"].forEach((id) => (registros[claveRegistro(week, id, 0)] = true));
  };

  it("cuenta semanas consecutivas con 3+ días completos", () => {
    const registros = {};
    completarSemana(registros, "2026-07-13");
    completarSemana(registros, "2026-07-06");
    expect(calcularStreak(registros, r3, "2026-07-13")).toBe(2);
  });

  it("la semana actual en progreso no rompe la racha", () => {
    const registros = {};
    completarSemana(registros, "2026-07-06"); // solo la semana pasada
    expect(calcularStreak(registros, r3, "2026-07-13")).toBe(1);
  });

  it("un hueco corta la racha", () => {
    const registros = {};
    completarSemana(registros, "2026-07-13");
    completarSemana(registros, "2026-06-29"); // hueco el 06-jul
    expect(calcularStreak(registros, r3, "2026-07-13")).toBe(1);
  });
});
