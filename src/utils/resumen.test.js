import { describe, it, expect } from "vitest";
import { generarTextoResumen } from "./resumen.js";
import * as almacen from "./almacen.js";
import { conRutinaActiva, prepararParaGuardar } from "./rutinaEdicion.js";
import { conDia, rutinaActiva } from "./esquemaV2.js";
import { estadoConPesos, ctxDe } from "./estado.testutil.js";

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
const ctx = ctxDe(W2, "MARTES");
const conPesos = (w2) => estadoConPesos({ [W1]: { ej_hip: [60], ej_sq: [40] }, [W2]: w2 }, { rutina });
const base = (sq = 40) => {
  const e = almacen.conSeriesMarcadasHasta(conPesos({ ej_hip: [65, 65], ej_sq: [sq] }), ctx, "ej_hip", 1);
  return almacen.conSeriesMarcadasHasta(e, ctx, "ej_sq", 0);
};
const texto = (e = base(), semana = W2) => generarTextoResumen(e, semana, "XIME", W2);

describe("generarTextoResumen", () => {
  it("incluye cabecera, nombre y semana", () => {
    const t = texto();
    expect(t).toContain("XIME Gym Tracker 💪");
    expect(t).toContain(`Semana del ${W2}`);
  });

  it("lista los días con su estado", () => {
    const t = texto();
    expect(t).toContain("😴 LUNES – Descanso");
    expect(t).toMatch(/MARTES – Lower A 🍑 \(\d+%\)/);
  });

  it("anuncia los récords de la semana con la marca anterior", () => {
    const t = texto();
    expect(t).toContain("🏆 Récord nuevo:");
    expect(t).toContain("Hip Thrust — 65 kg (antes 60)");
  });

  it("igualar la marca NO sale como récord", () => {
    const t = texto();
    expect(t).not.toContain("Sentadilla");
  });

  it("la primera semana no anuncia récords (no había nada que batir)", () => {
    const t = texto(base(), W1);
    expect(t).not.toContain("🏆");
  });

  it("usa plural cuando hay varios récords", () => {
    const t = texto(base(45));
    expect(t).toContain("🏆 Récords nuevos:");
    expect(t).toContain("Sentadilla — 45 kg (antes 40)");
  });

  it("no nombra récords de ejercicios que ya no están en la rutina", () => {
    const e = base(45); // récord en los dos; después se quita la sentadilla de la rutina
    const sinSq = conDia(rutinaActiva(e), "MARTES", (d) => ({ ...d, exercises: d.exercises.slice(0, 1) }));
    const t = texto(conRutinaActiva(e, prepararParaGuardar(sinSq, ctx.ahora), ctx.fechaHoy, ctx.ahora));
    expect(t).not.toContain("Sentadilla —");
    expect(t).toContain("Hip Thrust — 65 kg");
  });

  it("incluye el volumen movido, marcado como estimado si faltan reps reales", () => {
    const t = texto();
    expect(t).toContain("≈");
    expect(t).toContain("kg movidos esta semana");
  });

  it("sin \"≈\" cuando TODAS las series llevan reps anotadas", () => {
    let e = base();
    for (const [clave, n] of [["ej_hip", 0], ["ej_hip", 1], ["ej_sq", 0]]) e = almacen.conReps(e, ctx, clave, n, "8");
    const t = texto(e);
    expect(t).toContain("kg movidos esta semana");
    expect(t).not.toContain("≈");
  });
});
