import { describe, it, expect } from "vitest";
import { leerPeso, normalizarPeso } from "./peso.js";
import * as almacen from "./almacen.js";
import { progresionEjercicio } from "./progresion.js";
import { materializarSesiones } from "./sesiones.js";
import { migrateV1ToV2 } from "./migrateV1ToV2.js";
import { estadoDe, ctxDe } from "./estado.testutil.js";

const SEM = "2026-12-21";
const rutina = { LUNES: { label: "A", color: "#fff", ejercicios: [{ id: "ej_a", nombre: "Press", series: 3, reps: 8 }] } };
const ctx = ctxDe(SEM, "LUNES");
const press = (e) => almacen.vistaDeDia(e, SEM, "LUNES").exercises[0];

describe("leerPeso / normalizarPeso", () => {
  it("la coma es decimal, igual que el punto", () => {
    expect(leerPeso("62,5")).toBe(62.5);
    expect(leerPeso("62.5")).toBe(62.5);
    expect(normalizarPeso(" 62,5 ")).toBe("62.5");
  });

  it("sin peso da NaN y texto vacío", () => {
    for (const v of ["", undefined, null, "abc"]) expect(leerPeso(v)).toBeNaN();
    expect(normalizarPeso(undefined)).toBe("");
  });
});

describe("pesos con coma en el almacén", () => {
  it("se guardan como número, también al propagarlos", () => {
    const r = almacen.conPeso(estadoDe(rutina), ctx, "ej_a", 0, "62,5");
    expect(press(r).sets[0].weight).toBe(62.5);
    const p = almacen.conPesoPropagado(estadoDe(rutina), ctx, "ej_a", 0, "62,5");
    expect(press(p).sets[2].weight).toBe(62.5);
  });

  it("vaciar el campo sigue quitando el peso", () => {
    const con = almacen.conPeso(estadoDe(rutina), ctx, "ej_a", 0, "60");
    expect(press(almacen.conPeso(con, ctx, "ej_a", 0, "")).sets[0].weight).toBe(null);
  });

  it("los que ya estaban guardados con coma cuentan enteros en todas las métricas", () => {
    const viejos = { [`${SEM}_ej_a_0_check`]: true, [`${SEM}_ej_a_0_peso`]: "62,5" };
    const e = migrateV1ToV2({ capturedAt: ctx.ahora, claves: { gym_rutina: rutina, gym_registros: viejos } });
    expect(almacen.volumenDeDia(almacen.vistaDeDia(e, SEM, "LUNES")).kg).toBe(500);
    expect(almacen.indiceMaxPesos(e)[SEM].ej_a).toBe(62.5);
    expect(almacen.estimacion1RM(press(e))).toBeCloseTo(62.5 * (1 + 8 / 30));
    expect(progresionEjercicio(e, "ej_a").record.peso).toBe(62.5);
    expect(materializarSesiones({ rutina, registros: viejos }).series[0].weightKg).toBe(62.5);
  });
});
