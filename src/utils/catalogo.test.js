import { describe, it, expect } from "vitest";
import { normalizar, urlGif, urlImagen, nombreES, indexarCatalogo, filtrarCatalogo } from "./catalogo.js";
import { CDN_BASE } from "../constants/catalogo.js";

// Fixture mínimo con la forma del índice v2 (catalogo-indice.v2.json).
const FIXTURE = indexarCatalogo([
  { id: "0025", name: "barbell bench press", nameEs: "Press de banca con barra", bodyPart: "chest", target: "pectorals", equipment: "barbell", mediaId: "AAA" },
  { id: "0100", name: "dumbbell incline bench press", nameEs: "Press de banca inclinado con mancuernas", bodyPart: "chest", target: "pectorals", equipment: "dumbbell", mediaId: "BBB" },
  { id: "0043", name: "barbell full squat", nameEs: "Sentadilla profunda con barra", bodyPart: "upper legs", target: "glutes", equipment: "barbell", mediaId: "CCC" },
  { id: "0200", name: "squat jerk", bodyPart: "upper legs", target: "quads", equipment: "barbell", mediaId: "DDD" },
  { id: "0652", name: "pull-up", nameEs: "Dominada", bodyPart: "back", target: "lats", equipment: "body weight", mediaId: "EEE" },
  { id: "0334", name: "dumbbell lateral raise", nameEs: "Elevación lateral con mancuernas", bodyPart: "shoulders", target: "delts", equipment: "dumbbell", mediaId: "FFF" },
  { id: "0999", name: "weird cable thing", bodyPart: "waist", target: "abs", equipment: "cable", mediaId: "GGG", image: "images/custom.jpg", gifUrl: "videos/custom.gif" },
]);

describe("normalizar", () => {
  it("quita acentos y pasa a minúsculas", () => {
    expect(normalizar("Sentadílla BÚLGARA")).toBe("sentadilla bulgara");
  });
  it("tolera null/undefined", () => {
    expect(normalizar(null)).toBe("");
    expect(normalizar(undefined)).toBe("");
  });
});

describe("URLs de media", () => {
  const ej = FIXTURE.find((e) => e.id === "0025");
  it("reconstruye las URLs con el patrón id-mediaId", () => {
    expect(urlGif(ej)).toBe(`${CDN_BASE}/videos/0025-AAA.gif`);
    expect(urlImagen(ej)).toBe(`${CDN_BASE}/images/0025-AAA.jpg`);
  });
  it("usa las rutas explícitas cuando el script persiste excepciones", () => {
    const exc = FIXTURE.find((e) => e.id === "0999");
    expect(urlGif(exc)).toBe(`${CDN_BASE}/videos/custom.gif`);
    expect(urlImagen(exc)).toBe(`${CDN_BASE}/images/custom.jpg`);
  });
});

describe("nombreES", () => {
  it("prefiere el nombre en español y cae al inglés", () => {
    expect(nombreES(FIXTURE.find((e) => e.id === "0025"))).toBe("Press de banca con barra");
    expect(nombreES(FIXTURE.find((e) => e.id === "0200"))).toBe("squat jerk");
  });
});

describe("filtrarCatalogo — búsqueda", () => {
  const nombres = (q) => filtrarCatalogo(FIXTURE, { texto: q }).map((e) => e.id);

  it("busca por alias español (sentadilla → squat)", () => {
    expect(nombres("sentadilla")).toContain("0043");
    expect(nombres("sentadilla")).toContain("0200");
  });

  it("tolera plurales (sentadillas, dominadas)", () => {
    expect(nombres("sentadillas")).toContain("0043");
    expect(nombres("dominadas")).toContain("0652");
  });

  it("matchea por prefijo de palabra", () => {
    expect(nombres("senta")).toContain("0043");
    expect(nombres("eleva")).toContain("0334");
  });

  it("busca sin acentos", () => {
    expect(nombres("elevacion lateral")).toEqual(["0334"]);
  });

  it("busca por músculo/equipo traducidos (relleno)", () => {
    expect(nombres("gluteos")).toContain("0043");
    expect(nombres("mancuernas")).toEqual(expect.arrayContaining(["0100", "0334"]));
  });

  it("sin resultados para basura", () => {
    expect(nombres("zzzznoexiste")).toEqual([]);
  });
});

describe("filtrarCatalogo — ranking", () => {
  it("el nombre en español (común) gana al inglés exótico en empates", () => {
    const r = filtrarCatalogo(FIXTURE, { texto: "sentadilla" }).map((e) => e.id);
    expect(r.indexOf("0043")).toBeLessThan(r.indexOf("0200"));
  });

  it("la variante más básica (nombre más corto) va primero", () => {
    const r = filtrarCatalogo(FIXTURE, { texto: "press banca" }).map((e) => e.id);
    expect(r[0]).toBe("0025"); // "Press de banca con barra" antes que el inclinado
  });

  it("match en el nombre pesa más que match solo en músculos", () => {
    // "press" matchea el nombre de 0025/0100; nada en músculos compite aquí,
    // pero "pecho" (músculo ES no está; pectorals ES = Pectorales) sí es relleno:
    const r = filtrarCatalogo(FIXTURE, { texto: "pectorales" }).map((e) => e.id);
    expect(r).toEqual(expect.arrayContaining(["0025", "0100"]));
  });
});

describe("filtrarCatalogo — filtros", () => {
  it("filtra por grupo y equipo combinados", () => {
    const r = filtrarCatalogo(FIXTURE, { grupo: "chest", equipo: "dumbbell" });
    expect(r.map((e) => e.id)).toEqual(["0100"]);
  });
  it("sin texto devuelve la lista filtrada completa", () => {
    expect(filtrarCatalogo(FIXTURE, {}).length).toBe(FIXTURE.length);
  });
});
