import { describe, it, expect } from "vitest";
import { textoColor, contrasteHex, relLum, CONTRASTE_MIN } from "./color.js";
import { COLORES_PRESET } from "../constants/rutina.js";

// Fondos del tema claro (styles/theme.css). --surface-hi es el más oscuro: peor caso.
const FONDOS_CLAROS = ["#ffffff", "#f4f4fa", "#edecf5"];

describe("relLum", () => {
  it("usa los coeficientes WCAG (suman 1)", () => {
    // Si el coeficiente del azul estuviera mal (estuvo en 0.4072), el blanco no daría 1.
    expect(relLum(255, 255, 255)).toBeCloseTo(1, 5);
    expect(relLum(0, 0, 0)).toBeCloseTo(0, 5);
  });

  it("el verde pesa más que el rojo, y el rojo más que el azul", () => {
    expect(relLum(0, 255, 0)).toBeGreaterThan(relLum(255, 0, 0));
    expect(relLum(255, 0, 0)).toBeGreaterThan(relLum(0, 0, 255));
  });
});

describe("textoColor", () => {
  it("en tema oscuro devuelve el color intacto", () => {
    for (const c of COLORES_PRESET) expect(textoColor(c, "dark")).toBe(c);
  });

  it("en tema claro TODOS los colores del preset alcanzan el contraste AA", () => {
    for (const c of COLORES_PRESET) {
      const ajustado = textoColor(c, "light");
      for (const fondo of FONDOS_CLAROS) {
        expect(
          contrasteHex(ajustado, fondo),
          `${c} -> ${ajustado} sobre ${fondo}`
        ).toBeGreaterThanOrEqual(CONTRASTE_MIN);
      }
    }
  });

  it("no oscurece un color que ya contrasta de sobra", () => {
    expect(textoColor("#000000", "light")).toBe("#000000");
    expect(textoColor("#1a1a2e", "light")).toBe("#1a1a2e");
  });

  it("el amarillo (el caso que motivó esto) sí se oscurece", () => {
    const ajustado = textoColor("#FFD93D", "light");
    expect(ajustado).not.toBe("#FFD93D");
    expect(contrasteHex("#FFD93D", "#edecf5")).toBeLessThan(CONTRASTE_MIN); // ilegible tal cual
    expect(contrasteHex(ajustado, "#edecf5")).toBeGreaterThanOrEqual(CONTRASTE_MIN);
  });

  it("conserva el tono al oscurecer (no lo vuelve gris)", () => {
    // El rosa sigue teniendo el rojo como canal dominante.
    const rosa = textoColor("#FF6B9D", "light");
    const [, r, g, b] = /^#(..)(..)(..)$/.exec(rosa).map((x, i) => (i ? parseInt(x, 16) : x));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });

  it("aguanta entradas que no son un color", () => {
    expect(textoColor(undefined, "light")).toBe(undefined);
    expect(textoColor(null, "light")).toBe(null);
    expect(textoColor("rebeccapurple", "light")).toBe("rebeccapurple");
    expect(textoColor("#zzz", "light")).toBe("#zzz");
  });

  it("acepta hex de 3 dígitos", () => {
    expect(textoColor("#fd3", "light")).toMatch(/^#[0-9a-f]{6}$/);
  });
});
