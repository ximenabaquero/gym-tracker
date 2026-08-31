import { describe, it, expect } from "vitest";
import { progresionEjercicio, deltasDePeso } from "./progresion.js";
import { claveRegistro, claveNota } from "./registros.js";

const W1 = "2026-06-29";
const W2 = "2026-07-06";
const W3 = "2026-07-13";

describe("progresionEjercicio", () => {
  const registros = {
    [claveRegistro(W1, "ej_a", 0, "peso")]: "50",
    [claveRegistro(W1, "ej_a", 0)]: true,
    [claveRegistro(W1, "ej_a", 1, "peso")]: "55",
    [claveRegistro(W1, "ej_a", 1)]: true,
    [claveRegistro(W3, "ej_a", 0, "peso")]: "60",
    [claveRegistro(W3, "ej_a", 0)]: true,
    // otro ejercicio y una nota: no deben contaminar
    [claveRegistro(W2, "ej_b", 0, "peso")]: "999",
    [claveNota(W2, "MARTES")]: "nota suelta",
  };

  it("agrupa por semana, de más antigua a más reciente", () => {
    const p = progresionEjercicio(registros, "ej_a");
    expect(p.semanas.map((s) => s.semana)).toEqual([W1, W3]);
  });

  it("se queda con el mejor peso de cada semana y cuenta las series hechas", () => {
    const p = progresionEjercicio(registros, "ej_a");
    expect(p.semanas[0]).toEqual({ semana: W1, maxPeso: 55, seriesHechas: 2 });
    expect(p.semanas[1]).toEqual({ semana: W3, maxPeso: 60, seriesHechas: 1 });
  });

  it("no incluye semanas sin datos de ese ejercicio", () => {
    expect(progresionEjercicio(registros, "ej_a").semanas.some((s) => s.semana === W2)).toBe(false);
  });

  it("ignora otros ejercicios y las notas", () => {
    const p = progresionEjercicio(registros, "ej_a");
    expect(p.record.peso).toBe(60);
    expect(p.semanas.every((s) => s.maxPeso !== 999)).toBe(true);
  });

  it("devuelve récord, primera, última y total de series", () => {
    const p = progresionEjercicio(registros, "ej_a");
    expect(p.record).toEqual({ peso: 60, semana: W3 });
    expect(p.primera).toBe(W1);
    expect(p.ultima).toBe(W3);
    expect(p.totalSeries).toBe(3);
  });

  it("ante empate el récord es la primera vez que se logró", () => {
    const r = {
      [claveRegistro(W1, "ej_a", 0, "peso")]: "60",
      [claveRegistro(W3, "ej_a", 0, "peso")]: "60",
    };
    expect(progresionEjercicio(r, "ej_a").record).toEqual({ peso: 60, semana: W1 });
  });

  it("una semana con series marcadas pero sin peso sale con maxPeso null", () => {
    const r = { [claveRegistro(W1, "ej_a", 0)]: true };
    const p = progresionEjercicio(r, "ej_a");
    expect(p.semanas).toEqual([{ semana: W1, maxPeso: null, seriesHechas: 1 }]);
    expect(p.record).toBe(null);
  });

  it("un ejercicio sin historial devuelve la forma vacía", () => {
    const p = progresionEjercicio(registros, "ej_desconocido");
    expect(p).toEqual({ semanas: [], record: null, primera: null, ultima: null, totalSeries: 0 });
    expect(progresionEjercicio({}, "ej_a").semanas).toEqual([]);
    expect(progresionEjercicio(registros, null).semanas).toEqual([]);
  });

  it("no confunde ejercicios cuyo id es prefijo de otro", () => {
    const r = {
      [claveRegistro(W1, "ej_a", 0, "peso")]: "50",
      [claveRegistro(W1, "ej_ab", 0, "peso")]: "90",
    };
    expect(progresionEjercicio(r, "ej_a").record.peso).toBe(50);
    expect(progresionEjercicio(r, "ej_ab").record.peso).toBe(90);
  });

  it("parsea bien ids con guion bajo y series de dos cifras", () => {
    const r = {
      [claveRegistro(W1, "ej_x_y", 12, "peso")]: "70",
      [claveRegistro(W1, "ej_x_y", 12)]: true,
    };
    const p = progresionEjercicio(r, "ej_x_y");
    expect(p.semanas[0]).toEqual({ semana: W1, maxPeso: 70, seriesHechas: 1 });
  });
});

describe("deltasDePeso", () => {
  it("calcula la variación respecto a la semana anterior con peso", () => {
    const semanas = [
      { semana: W1, maxPeso: 50, seriesHechas: 2 },
      { semana: W2, maxPeso: null, seriesHechas: 1 }, // se salta, no rompe la cadena
      { semana: W3, maxPeso: 57.5, seriesHechas: 2 },
    ];
    expect(deltasDePeso(semanas)).toEqual({ [W3]: 7.5 });
  });

  it("no marca delta si el peso no cambia, ni en la primera semana", () => {
    const semanas = [
      { semana: W1, maxPeso: 60, seriesHechas: 1 },
      { semana: W2, maxPeso: 60, seriesHechas: 1 },
    ];
    expect(deltasDePeso(semanas)).toEqual({});
  });

  it("registra bajadas con signo negativo", () => {
    const semanas = [
      { semana: W1, maxPeso: 60, seriesHechas: 1 },
      { semana: W2, maxPeso: 55, seriesHechas: 1 },
    ];
    expect(deltasDePeso(semanas)).toEqual({ [W2]: -5 });
  });
});
