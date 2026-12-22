import { describe, it, expect } from "vitest";
import { jornadaDe, siguienteJornada, MARGEN_SESION_MS } from "./jornada.js";
import * as almacen from "./almacen.js";
import { estadoDe, ctxDe } from "./estado.testutil.js";

// Domingo 27 de diciembre de 2026, 23:50: último día de la semana del 21.
const domingoNoche = new Date(2026, 11, 27, 23, 50);
const domingo = jornadaDe(domingoNoche);

describe("siguienteJornada", () => {
  it("parte de la semana y el día del calendario local", () => {
    expect(domingo).toEqual({ semana: "2026-12-21", dia: "DOMINGO" });
  });

  it("al retomar la app en otra semana, pasa a la semana nueva", () => {
    expect(siguienteJornada(domingo, new Date(2026, 11, 28, 7, 0), null))
      .toEqual({ semana: "2026-12-28", dia: "LUNES" });
    // mismo día de la semana, siete días después
    expect(siguienteJornada(domingo, new Date(2027, 0, 3, 10, 0), null).semana).toBe("2026-12-28");
  });

  it("dentro del mismo día devuelve la misma referencia", () => {
    expect(siguienteJornada(domingo, new Date(2026, 11, 27, 23, 59), null)).toBe(domingo);
  });

  it("no cambia de día a mitad de un entreno que cruza la medianoche", () => {
    const pasadaMedianoche = new Date(2026, 11, 28, 0, 10);
    expect(siguienteJornada(domingo, pasadaMedianoche, domingoNoche.getTime())).toBe(domingo);
  });

  it("cambia en cuanto pasa el margen desde la última serie", () => {
    const despues = new Date(domingoNoche.getTime() + MARGEN_SESION_MS);
    expect(siguienteJornada(domingo, despues, domingoNoche.getTime()).dia).toBe("LUNES");
  });

  it("una marca en el futuro (reloj cambiado) no la deja bloqueada", () => {
    const lunes = new Date(2026, 11, 28, 7, 0);
    expect(siguienteJornada(domingo, lunes, lunes.getTime() + 1000).dia).toBe("LUNES");
  });
});

describe("ultimaSerieDeDia", () => {
  it("lee la última marca de tiempo del día, o null", () => {
    const vacio = estadoDe({ DOMINGO: { label: "D", color: "#fff", ejercicios: [{ id: "ej_a", nombre: "A", series: 1, reps: 5 }] } });
    const ctx = ctxDe(domingo.semana, domingo.dia, { ahora: domingoNoche.toISOString() });
    const e = almacen.conSeriesMarcadasHasta(vacio, ctx, "ej_a", 0);
    expect(almacen.ultimaSerieDeDia(e, domingo.semana, domingo.dia)).toBe(domingoNoche.getTime());
    expect(almacen.ultimaSerieDeDia(vacio, domingo.semana, domingo.dia)).toBeNull();
  });
});
