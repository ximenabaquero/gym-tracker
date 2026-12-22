import { describe, it, expect } from "vitest";
import { rachaSemanal, metaDeSemana, conMetaSemanal } from "./racha.js";
import { conRutinaActiva, prepararParaGuardar } from "./rutinaEdicion.js";
import { crearSesion, rutinaActiva, conDia, crearEjercicioRutina } from "./esquemaV2.js";
import { estadoDe } from "./estado.testutil.js";
import { addDiasKey, fechaDeDia } from "./fecha.js";
import { DIAS } from "../constants/rutina.js";

const W = "2026-07-13";
const AHORA = "2026-07-15T12:00:00.000Z";
const semana = (n) => addDiasKey(W, 7 * n);

// Rutina de `activos` días y, por semana, cuántos se completaron.
function estado(activos, porSemana) {
  const e = estadoDe(Object.fromEntries(DIAS.slice(0, activos).map((d) => [d, { label: d, color: "#fff", ejercicios: [{ id: "ej_" + d, nombre: d, series: 1, reps: 5 }] }])));
  const sessions = Object.entries(porSemana).flatMap(([n, dias]) =>
    DIAS.slice(0, dias).map((d) => crearSesion({ weekday: d, workoutDate: fechaDeDia(semana(+n), d), status: "completed" })));
  return { ...e, sessions };
}

describe("rachaSemanal", () => {
  it("la meta por defecto son los días de la rutina", () => {
    expect(estado(4, {}).userSettings.weeklyGoalDays).toBe(4);
    expect(estado(0, {}).userSettings.weeklyGoalDays).toBe(1);
    expect(rachaSemanal(estado(4, { "-1": 4, "-2": 4, "-3": 3 }), W)).toBe(2);
  });

  it("la semana en curso suma si ya se cumplió, y no rompe si va a medias", () => {
    expect(rachaSemanal(estado(2, { 0: 1, "-1": 2 }), W)).toBe(1);
    expect(rachaSemanal(estado(2, { 0: 2, "-1": 2 }), W)).toBe(2);
    expect(rachaSemanal(estado(2, { 0: 2, "-2": 2 }), W)).toBe(1);
  });

  it("no cuentan las borradas, las abandonadas, las que no tienen día ni dos del mismo día", () => {
    const e = estado(1, {});
    const s = (x) => crearSesion({ weekday: "LUNES", workoutDate: W, status: "completed", ...x });
    for (const mala of [{ deletedAt: AHORA }, { status: "abandoned" }, { weekday: null }]) {
      expect(rachaSemanal({ ...e, sessions: [s(mala)] }, W)).toBe(0);
    }
    const dos = { ...estado(2, {}), sessions: [s(), s()] };
    expect(rachaSemanal(dos, W)).toBe(0);
  });

  it("cuenta más de dos años", () => {
    const e = estado(1, Object.fromEntries(Array.from({ length: 150 }, (_, i) => [-i, 1])));
    expect(rachaSemanal(e, W)).toBe(150);
  });
});

describe("cambiar la meta", () => {
  const base = () => estado(3, { "-1": 3, "-2": 3 });

  it("subirla no rompe las semanas ya ganadas; bajarla no regala las perdidas", () => {
    expect(rachaSemanal(conMetaSemanal(base(), 6, W, AHORA), W)).toBe(2);
    const fallida = estado(3, { "-1": 3, "-2": 1 });
    expect(rachaSemanal(conMetaSemanal(fallida, 1, W, AHORA), W)).toBe(1);
  });

  it("cuenta desde esta semana, salvo que ya esté ganada: entonces, desde la próxima", () => {
    const e = conMetaSemanal(base(), 5, W, AHORA);
    expect([semana(-1), W, semana(1)].map((s) => metaDeSemana(e.userSettings, s))).toEqual([3, 5, 5]);
    const ganada = conMetaSemanal(estado(3, { 0: 3 }), 5, W, AHORA);
    expect([W, semana(1)].map((s) => metaDeSemana(ganada.userSettings, s))).toEqual([3, 5]);
    expect(rachaSemanal(ganada, W)).toBe(1);
  });

  it("ir y volver no deja rastro en la meta, y repetirla no cambia nada", () => {
    const e = conMetaSemanal(conMetaSemanal(base(), 5, W, AHORA), 3, W, AHORA);
    expect([semana(-1), W, semana(1)].map((s) => metaDeSemana(e.userSettings, s))).toEqual([3, 3, 3]);
    expect(conMetaSemanal(e, 3, W, AHORA)).toBe(e);
  });

  it("se queda entre 1 y 7", () => {
    expect(conMetaSemanal(base(), 0, W, AHORA).userSettings.weeklyGoalDays).toBe(1);
    expect(conMetaSemanal(base(), 9, W, AHORA).userSettings.weeklyGoalDays).toBe(7);
  });
});

describe("la meta acompaña a la rutina hasta que se elige otra", () => {
  const conUnDiaMas = (e) => conRutinaActiva(e, prepararParaGuardar(
    conDia(rutinaActiva(e), "DOMINGO", (d) => ({ ...d, exercises: [crearEjercicioRutina({ name: "X" })] })), AHORA), "2026-07-15", AHORA);

  it("añadir un día de entreno la sube", () => {
    expect(conUnDiaMas(estado(3, {})).userSettings.weeklyGoalDays).toBe(4);
  });

  it("si se eligió a mano, se respeta", () => {
    expect(conUnDiaMas(conMetaSemanal(estado(3, {}), 2, W, AHORA)).userSettings.weeklyGoalDays).toBe(2);
  });
});
