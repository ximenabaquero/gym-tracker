import { describe, it, expect } from "vitest";
import { claveRegistro, claveNota, indexarMaxPesos, maxPesoDe, progresoDia, diaCompletado, calcular1RM, volumenDia, calcularStreak, repsAnotadas, repsEfectivas } from "./registros.js";
import { fmtPeso } from "./formato.js";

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
  it("el índice de pesos es por id exacto", () => {
    const idx = indexarMaxPesos(registros);
    expect(maxPesoDe(idx, W, "ej_a")).toBe(60);
    expect(maxPesoDe(idx, W, "ej_b")).toBe(null);
  });
});

describe("indexarMaxPesos", () => {
  it("se queda con el peso máximo de cada ejercicio y semana", () => {
    const W2 = "2026-07-06";
    const idx = indexarMaxPesos({
      [claveRegistro(W, "ej_a", 0, "peso")]: "50",
      [claveRegistro(W, "ej_a", 1, "peso")]: "62.5",
      [claveRegistro(W, "ej_a", 2, "peso")]: "55",
      [claveRegistro(W2, "ej_a", 0, "peso")]: "40",
    });
    expect(maxPesoDe(idx, W, "ej_a")).toBe(62.5);
    expect(maxPesoDe(idx, W2, "ej_a")).toBe(40);
  });

  it("ignora checks, notas, pesos vacíos y claves no reconocidas", () => {
    const idx = indexarMaxPesos({
      [claveRegistro(W, "ej_a", 0)]: true,
      [claveNota(W, "MARTES")]: "buen día",
      [claveRegistro(W, "ej_a", 1, "peso")]: "",
      [claveRegistro(W, "ej_a", 2, "peso")]: "abc",
      basura_peso: "99",
      gym_algo_raro: "1",
    });
    expect(idx).toEqual({});
    expect(maxPesoDe(idx, W, "ej_a")).toBe(null);
  });

  it("parsea bien ids con guiones bajos y números de serie de 2 cifras", () => {
    // El ejId lleva "_" dentro y puede acabar en dígitos: la serie es el último tramo.
    const idx = indexarMaxPesos({
      [claveRegistro(W, "ej_abc12", 3, "peso")]: "70",
      [claveRegistro(W, "ej_abc", 12, "peso")]: "80",
    });
    expect(maxPesoDe(idx, W, "ej_abc12")).toBe(70);
    expect(maxPesoDe(idx, W, "ej_abc")).toBe(80);
  });

  it("no mezcla ejercicios cuyo id es prefijo de otro", () => {
    const idx = indexarMaxPesos({
      [claveRegistro(W, "ej_a", 0, "peso")]: "100",
      [claveRegistro(W, "ej_ab", 0, "peso")]: "20",
    });
    expect(maxPesoDe(idx, W, "ej_a")).toBe(100);
    expect(maxPesoDe(idx, W, "ej_ab")).toBe(20);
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
    expect(volumenDia(registros, W, "MARTES", rutina)).toEqual({ kg: 50 * 10 + 55 * 10, estimado: true });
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

describe("repsAnotadas / repsEfectivas", () => {
  it("null cuando no hay clave: significa \"hice las de la rutina\"", () => {
    expect(repsAnotadas({}, W, "ej_a", 0)).toBe(null);
    expect(repsEfectivas({}, W, "ej_a", 0, 12)).toEqual({ reps: 12, fuente: "target" });
  });

  it("devuelve las anotadas cuando existen", () => {
    const r = { [claveRegistro(W, "ej_a", 0, "reps")]: "8" };
    expect(repsAnotadas(r, W, "ej_a", 0)).toBe(8);
    expect(repsEfectivas(r, W, "ej_a", 0, 12)).toEqual({ reps: 8, fuente: "manual" });
  });

  it("descarta valores que no son un número de repeticiones", () => {
    for (const v of ["", "abc", "0", "-2", null]) {
      expect(repsAnotadas({ [claveRegistro(W, "ej_a", 0, "reps")]: v }, W, "ej_a", 0)).toBe(null);
    }
  });

  it("sin objetivo en la rutina, las efectivas son null (no se inventa nada)", () => {
    expect(repsEfectivas({}, W, "ej_a", 0, undefined)).toEqual({ reps: null, fuente: "target" });
  });
});

describe("fmtDuracion", () => {
  it("formatea minutos y horas en español", async () => {
    const { fmtDuracion } = await import("./formato.js");
    expect(fmtDuracion(1)).toBe("1 min");
    expect(fmtDuracion(48)).toBe("48 min");
    expect(fmtDuracion(60)).toBe("1 h");
    expect(fmtDuracion(72)).toBe("1 h 12 min");
    expect(fmtDuracion(125)).toBe("2 h 5 min");
  });

  it("no enseña nada cuando no hay duración fiable", () => {
    const f = (v) => import("./formato.js").then((m) => m.fmtDuracion(v));
    return Promise.all([f(0), f(null), f(undefined), f(NaN)]).then((r) =>
      expect(r).toEqual([null, null, null, null])
    );
  });
});
