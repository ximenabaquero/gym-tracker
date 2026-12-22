import { describe, it, expect } from "vitest";
import { progresionEjercicio, deltasDePeso } from "./progresion.js";
import * as almacen from "./almacen.js";
import { estadoConPesos, estadoDe, ctxDe } from "./estado.testutil.js";

const W1 = "2026-06-29";
const W2 = "2026-07-06";
const W3 = "2026-07-13";

describe("progresionEjercicio", () => {
  const rutina = { MARTES: { label: "A", color: "#f00", ejercicios: [
    { id: "ej_a", nombre: "A", series: 2, reps: 10 }, { id: "ej_b", nombre: "B", series: 1, reps: 10 },
  ] } };
  const conPesos = (mapa) => estadoConPesos(mapa, { rutina, hechas: true });
  // W2 solo tiene una nota: no debe contaminar.
  const estado = almacen.conNota(
    conPesos({ [W1]: { ej_a: [50, 55] }, [W3]: { ej_a: [60] } }), ctxDe(W2, "JUEVES"), "nota suelta");

  it("agrupa por semana, de más antigua a más reciente", () => {
    const p = progresionEjercicio(estado, "ej_a");
    expect(p.semanas.map((s) => s.semana)).toEqual([W1, W3]);
  });

  it("se queda con el mejor peso de cada semana y cuenta las series hechas", () => {
    const p = progresionEjercicio(estado, "ej_a");
    expect(p.semanas[0]).toEqual({ semana: W1, maxPeso: 55, seriesHechas: 2 });
    expect(p.semanas[1]).toEqual({ semana: W3, maxPeso: 60, seriesHechas: 1 });
  });

  it("no incluye semanas sin datos de ese ejercicio", () => {
    expect(progresionEjercicio(estado, "ej_a").semanas.some((s) => s.semana === W2)).toBe(false);
  });

  it("ignora otros ejercicios y las notas", () => {
    const p = progresionEjercicio(conPesos({ [W1]: { ej_a: [50] }, [W2]: { ej_b: [999] }, [W3]: { ej_a: [60] } }), "ej_a");
    expect(p.record.peso).toBe(60);
    expect(p.semanas.every((s) => s.maxPeso !== 999)).toBe(true);
  });

  it("devuelve récord, primera, última y total de series", () => {
    const p = progresionEjercicio(estado, "ej_a");
    expect(p.record).toEqual({ peso: 60, semana: W3 });
    expect(p.primera).toBe(W1);
    expect(p.ultima).toBe(W3);
    expect(p.totalSeries).toBe(3);
  });

  it("ante empate el récord es la primera vez que se logró", () => {
    expect(progresionEjercicio(conPesos({ [W1]: { ej_a: [60] }, [W3]: { ej_a: [60] } }), "ej_a").record).toEqual({ peso: 60, semana: W1 });
  });

  it("una semana con series marcadas pero sin peso sale con maxPeso null", () => {
    const p = progresionEjercicio(almacen.conSeriesMarcadasHasta(estadoDe(rutina), ctxDe(W1, "MARTES"), "ej_a", 0), "ej_a");
    expect(p.semanas).toEqual([{ semana: W1, maxPeso: null, seriesHechas: 1 }]);
    expect(p.record).toBe(null);
  });

  it("un ejercicio sin historial devuelve la forma vacía", () => {
    const p = progresionEjercicio(estado, "ej_desconocido");
    expect(p).toEqual({ semanas: [], record: null, primera: null, ultima: null, totalSeries: 0 });
    expect(progresionEjercicio(estadoDe(rutina), "ej_a").semanas).toEqual([]);
    expect(progresionEjercicio(estado, null).semanas).toEqual([]);
  });

  it("no confunde ejercicios cuya clave es prefijo de otra", () => {
    const r = estadoConPesos({ [W1]: { ej_a: [50], ej_ab: [90] } });
    expect(progresionEjercicio(r, "ej_a").record.peso).toBe(50);
    expect(progresionEjercicio(r, "ej_ab").record.peso).toBe(90);
  });

  it("lee bien claves con guion bajo y más de diez series", () => {
    const r = estadoConPesos({ [W1]: { ej_x_y: [...Array(12).fill(null), 70] } }, { hechas: true });
    const p = progresionEjercicio(r, "ej_x_y");
    expect(p.semanas[0]).toEqual({ semana: W1, maxPeso: 70, seriesHechas: 13 }); // marcar la 13 marca todas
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
