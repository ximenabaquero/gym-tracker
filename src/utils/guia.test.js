import { describe, it, expect } from "vitest";
import { guiaDelDia, vecinosDeGuia, resumenSeries } from "./guia.js";
import { conVinculo } from "./rutinaEdicion.js";

const lista = [{ id: "0025", name: "bench press" }, { id: "0043", name: "squat" }];
const ejercicios = [
  { exerciseKey: "ej_a", name: "Sentadilla", targetSets: 4, targetReps: 8, libraryId: "0043" },
  { exerciseKey: "ej_b", name: "Lo mío", targetSets: 3, targetReps: 12, libraryId: null },
  { exerciseKey: "ej_c", name: "Banca", targetSets: 3, targetReps: 10, libraryId: "0025" },
  { exerciseKey: "ej_d", name: "Retirado", targetSets: 3, targetReps: 10, libraryId: "9999" },
];

describe("guiaDelDia", () => {
  it("respeta el orden de la rutina y encuentra cada ejercicio en el catálogo", () => {
    const g = guiaDelDia(ejercicios, lista);
    expect(g.map((x) => x.ej.exerciseKey)).toEqual(["ej_a", "ej_b", "ej_c", "ej_d"]);
    expect(g.map((x) => x.item?.id ?? null)).toEqual(["0043", null, "0025", null]);
  });

  it("sin vínculo, o con uno que ya no existe, no hay guía", () => {
    expect(guiaDelDia(ejercicios, lista).map((x) => x.conGuia)).toEqual([true, false, true, false]);
  });

  it("con el catálogo sin cargar se fía del vínculo", () => {
    expect(guiaDelDia(ejercicios, null).map((x) => x.conGuia)).toEqual([true, false, true, true]);
  });

  it("un día sin ejercicios da una lista vacía", () => {
    expect(guiaDelDia(undefined, lista)).toEqual([]);
  });
});

describe("vecinosDeGuia", () => {
  const g = guiaDelDia(ejercicios, lista);

  it("salta los que no tienen guía", () => {
    expect(vecinosDeGuia(g, "ej_a")).toEqual({ posicion: 1, total: 2, anterior: null, siguiente: "ej_c" });
    expect(vecinosDeGuia(g, "ej_c")).toEqual({ posicion: 2, total: 2, anterior: "ej_a", siguiente: null });
  });

  it("null para uno sin guía", () => {
    expect(vecinosDeGuia(g, "ej_b")).toBeNull();
  });
});

describe("resumenSeries", () => {
  it("separa las series de calentamiento", () => {
    expect(resumenSeries({ targetSets: 4, targetReps: 8 })).toBe("4 × 8 reps");
    expect(resumenSeries({ targetSets: 4, targetReps: 8, warmupSets: 1 })).toBe("3 × 8 reps + 1 cal.");
  });
});

describe("conVinculo", () => {
  const rutina = { days: [{ weekday: "LUNES", exercises: ejercicios }, { weekday: "MARTES", exercises: [{ exerciseKey: "ej_z", name: "Z" }] }] };

  it("vincula solo ese ejercicio y conserva su nombre", () => {
    const r = conVinculo(rutina, "ej_b", "0025");
    expect(r.days[0].exercises[1]).toEqual({ ...ejercicios[1], libraryId: "0025" });
    expect(r.days[0].exercises[0]).toBe(ejercicios[0]);
    expect(r.days[1]).toBe(rutina.days[1]);
    expect(ejercicios[1].libraryId).toBe(null);
  });
});
