import { describe, it, expect } from "vitest";
import * as almacen from "../../utils/almacen.js";
import { ctxDe, estadoConPesos } from "../../utils/estado.testutil.js";
import { mergeState } from "./syncEngine.js";
import { stateToRows } from "./mappers.js";
import { unirMismoDia } from "./mismoDia.js";
import { USER } from "./supabaseSimulado.js";

const W = "2026-07-13";
const RUTINA = { MARTES: { label: "Lower", color: "#f00", ejercicios: ["ej_a", "ej_b"].map((id) => ({ id, nombre: id, series: 2, reps: 8 })) } };
const inicio = estadoConPesos({}, { rutina: RUTINA });
const ctx = (hora) => ctxDe(W, "MARTES", { ahora: `2026-07-14T${hora}:00.000Z` });
const juntar = (a, b) => mergeState(a, stateToRows(b, USER));
const series = (e, clave) => almacen.vistaDeSemana(e, W).MARTES.exercises.find((x) => x.exerciseKey === clave).sets
  .map((s) => [s.weight, s.completed]);

// En el teléfono, sin conexión, el primer ejercicio; más tarde, en el ordenador, el segundo.
let telefono = almacen.conPeso(inicio, ctx("10:00"), "ej_a", 0, "60");
telefono = almacen.conEjercicioCompleto(telefono, ctx("10:10"), "ej_a");
telefono = almacen.conNota(telefono, ctx("10:11"), "bien");
let ordenador = almacen.conPeso(inicio, ctx("12:00"), "ej_b", 0, "20");
ordenador = almacen.conEjercicioCompleto(ordenador, ctx("12:10"), "ej_b");

describe("unirMismoDia", () => {
  it("deja una sola sesión con lo hecho en los dos, y el día completo", () => {
    const e = unirMismoDia(juntar(telefono, ordenador));
    expect(e.sessions.filter((s) => !s.deletedAt)).toHaveLength(1);
    expect(series(e, "ej_a")).toEqual([[60, true], [null, true]]);
    expect(series(e, "ej_b")).toEqual([[20, true], [null, true]]);
    expect(almacen.sesionDe(e, W, "MARTES")).toMatchObject({
      status: "completed", notes: "bien", startedAt: "2026-07-14T10:10:00.000Z", lastSetAt: "2026-07-14T12:10:00.000Z",
    });
  });

  it("los dos teléfonos llegan a lo mismo, y repetirlo no cambia nada", () => {
    const a = unirMismoDia(juntar(telefono, ordenador));
    const b = unirMismoDia(juntar(ordenador, telefono));
    expect(b.sessions).toEqual(a.sessions);
    expect(unirMismoDia(a)).toBe(a);
    expect(unirMismoDia(juntar(a, b)).sessions).toEqual(a.sessions);
  });

  it("si la misma serie está en los dos, vale la más reciente", () => {
    const otro = almacen.conPeso(inicio, ctx("13:00"), "ej_a", 0, "65");
    expect(series(unirMismoDia(juntar(telefono, otro)), "ej_a")[0]).toEqual([65, false]);
    const anterior = almacen.conPeso(inicio, ctx("09:00"), "ej_a", 0, "65");
    expect(series(unirMismoDia(juntar(telefono, anterior)), "ej_a")[0]).toEqual([60, true]);
  });

  it("un ejercicio que solo está en la otra sesión se añade", () => {
    const sinB = { ...telefono, sessions: telefono.sessions.map((s) => ({ ...s, exercises: s.exercises.filter((x) => x.exerciseKey === "ej_a") })) };
    const e = unirMismoDia(juntar(sinB, ordenador));
    expect(series(e, "ej_b")).toEqual([[20, true], [null, true]]);
  });

  it("editar la que se quitó, desde un teléfono que aún no lo sabe, no pierde la edición", () => {
    const unido = unirMismoDia(juntar(telefono, ordenador));
    const tarde = almacen.conPeso(ordenador, ctx("14:00"), "ej_b", 0, "25");
    const e = unirMismoDia(juntar(unido, tarde));
    expect(e.sessions.filter((s) => !s.deletedAt)).toHaveLength(1);
    expect(series(e, "ej_b")[0]).toEqual([25, true]);
  });

  it("no toca días distintos ni ejercicios sin día", () => {
    const dos = almacen.conPeso(telefono, ctxDe("2026-07-06", "MARTES"), "ej_a", 0, "50");
    const sueltas = { ...dos, sessions: dos.sessions.flatMap((s) => [s, { ...s, id: `x${s.id}`, weekday: null }]) };
    expect(unirMismoDia(sueltas)).toBe(sueltas);
  });
});
