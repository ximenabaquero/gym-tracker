import { describe, it, expect } from "vitest";
import { generarTextoResumen } from "./resumen.js";
import { claveRegistro } from "./registros.js";

const W1 = "2026-07-06";
const W2 = "2026-07-13";

const rutina = {
  LUNES: { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] },
  MARTES: {
    label: "Lower A 🍑",
    color: "#FF6B9D",
    ejercicios: [
      { id: "ej_hip", nombre: "Hip Thrust", series: 2, reps: 8 },
      { id: "ej_sq", nombre: "Sentadilla", series: 2, reps: 8 },
    ],
  },
  MIÉRCOLES: { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] },
  JUEVES: { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] },
  VIERNES: { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] },
  SÁBADO: { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] },
  DOMINGO: { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] },
};

// Semana 1: 60 y 40. Semana 2: 65 (récord) y 40 (igual, no es récord).
const registros = {
  [claveRegistro(W1, "ej_hip", 0, "peso")]: "60",
  [claveRegistro(W1, "ej_sq", 0, "peso")]: "40",
  [claveRegistro(W2, "ej_hip", 0, "peso")]: "65",
  [claveRegistro(W2, "ej_hip", 0)]: true,
  [claveRegistro(W2, "ej_hip", 1, "peso")]: "65",
  [claveRegistro(W2, "ej_hip", 1)]: true,
  [claveRegistro(W2, "ej_sq", 0, "peso")]: "40",
  [claveRegistro(W2, "ej_sq", 0)]: true,
};

describe("generarTextoResumen", () => {
  it("incluye cabecera, nombre y semana", () => {
    const t = generarTextoResumen(registros, rutina, W2, "XIME");
    expect(t).toContain("XIME Gym Tracker 💪");
    expect(t).toContain(`Semana del ${W2}`);
  });

  it("lista los días con su estado", () => {
    const t = generarTextoResumen(registros, rutina, W2, "XIME");
    expect(t).toContain("😴 LUNES – Descanso");
    expect(t).toMatch(/MARTES – Lower A 🍑 \(\d+%\)/);
  });

  it("anuncia los récords de la semana con la marca anterior", () => {
    const t = generarTextoResumen(registros, rutina, W2, "XIME");
    expect(t).toContain("🏆 Récord nuevo:");
    expect(t).toContain("Hip Thrust — 65 kg (antes 60)");
  });

  it("igualar la marca NO sale como récord", () => {
    const t = generarTextoResumen(registros, rutina, W2, "XIME");
    expect(t).not.toContain("Sentadilla");
  });

  it("la primera semana no anuncia récords (no había nada que batir)", () => {
    const t = generarTextoResumen(registros, rutina, W1, "XIME");
    expect(t).not.toContain("🏆");
  });

  it("usa plural cuando hay varios récords", () => {
    const r = { ...registros, [claveRegistro(W2, "ej_sq", 0, "peso")]: "45" };
    const t = generarTextoResumen(r, rutina, W2, "XIME");
    expect(t).toContain("🏆 Récords nuevos:");
    expect(t).toContain("Sentadilla — 45 kg (antes 40)");
  });

  it("no nombra récords de ejercicios que ya no están en la rutina", () => {
    const r = { ...registros, [claveRegistro(W1, "ej_borrado", 0, "peso")]: "10", [claveRegistro(W2, "ej_borrado", 0, "peso")]: "20" };
    const t = generarTextoResumen(r, rutina, W2, "XIME");
    expect(t).not.toContain("ej_borrado");
    expect(t).toContain("Hip Thrust — 65 kg");
  });

  it("incluye el volumen movido, marcado como estimado si faltan reps reales", () => {
    const t = generarTextoResumen(registros, rutina, W2, "XIME");
    expect(t).toContain("≈");
    expect(t).toContain("kg movidos esta semana");
  });

  it("sin \"≈\" cuando TODAS las series llevan reps anotadas", () => {
    const conReps = { ...registros };
    for (const k of Object.keys(registros)) {
      const m = /^(.+)_(\d+)_check$/.exec(k);
      if (m) conReps[`${m[1]}_${m[2]}_reps`] = "8";
    }
    const t = generarTextoResumen(conReps, rutina, W2, "XIME");
    expect(t).toContain("kg movidos esta semana");
    expect(t).not.toContain("≈");
  });
});
