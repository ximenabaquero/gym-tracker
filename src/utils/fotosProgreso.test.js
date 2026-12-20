import { describe, it, expect } from "vitest";
import {
  leerNombreFoto, planificarFirmas, hayFirmasPorRenovar, traducirError, EDAD_RENOVACION_MS,
} from "./fotosProgreso.js";

const P = "u1/";
const archivo = (name, updated_at = "2026-12-14T10:00:00Z") => ({ name, updated_at });

describe("leerNombreFoto", () => {
  it("lee semana y pose", () => {
    expect(leerNombreFoto("2026-12-14_perfil.jpg")).toEqual({ semana: "2026-12-14", pose: "perfil" });
  });
  it("las fotos sin pose son de frente", () => {
    expect(leerNombreFoto("2026-11-23.jpg")).toEqual({ semana: "2026-11-23", pose: "frente" });
  });
  it("ignora lo que no es una foto de progreso", () => {
    expect(leerNombreFoto(".emptyFolderPlaceholder")).toBeNull();
    expect(leerNombreFoto("2026-12-14_frente.png")).toBeNull();
    expect(leerNombreFoto(undefined)).toBeNull();
  });
});

describe("planificarFirmas", () => {
  const ahora = 1_000_000_000;

  it("sin caché firma todas las fotos y nada más", () => {
    const { fotos, porFirmar } = planificarFirmas(
      [archivo("2026-12-07_frente.jpg"), archivo(".emptyFolderPlaceholder"), archivo("2026-12-14_frente.jpg")],
      new Map(), P, ahora,
    );
    expect(porFirmar).toEqual(["u1/2026-12-07_frente.jpg", "u1/2026-12-14_frente.jpg"]);
    expect(fotos.map((f) => f.archivo)).toEqual(["2026-12-07_frente.jpg", "2026-12-14_frente.jpg"]);
  });

  it("subir una foto nueva solo pide la URL de esa", () => {
    const cache = new Map([
      ["u1/2026-12-07_frente.jpg", { url: "a", version: "2026-12-14T10:00:00Z", firmadaEn: ahora - 1000 }],
    ]);
    const { porFirmar } = planificarFirmas(
      [archivo("2026-12-07_frente.jpg"), archivo("2026-12-14_frente.jpg")], cache, P, ahora,
    );
    expect(porFirmar).toEqual(["u1/2026-12-14_frente.jpg"]);
  });

  it("una foto reemplazada (otra versión) pide URL nueva aunque la vieja siga vigente", () => {
    const cache = new Map([
      ["u1/2026-12-14_frente.jpg", { url: "a", version: "2026-12-14T10:00:00Z", firmadaEn: ahora - 1000 }],
    ]);
    const { porFirmar } = planificarFirmas(
      [archivo("2026-12-14_frente.jpg", "2026-12-14T11:30:00Z")], cache, P, ahora,
    );
    expect(porFirmar).toEqual(["u1/2026-12-14_frente.jpg"]);
  });

  it("renueva la URL que ya pasó la mitad de su vida", () => {
    const cache = new Map([
      ["u1/2026-12-07_frente.jpg", { url: "a", version: "2026-12-14T10:00:00Z", firmadaEn: ahora - EDAD_RENOVACION_MS }],
    ]);
    const { porFirmar } = planificarFirmas([archivo("2026-12-07_frente.jpg")], cache, P, ahora);
    expect(porFirmar).toEqual(["u1/2026-12-07_frente.jpg"]);
  });

  it("no reutiliza las URLs de otra cuenta con el mismo nombre de archivo", () => {
    const cache = new Map([
      ["u1/2026-12-14_frente.jpg", { url: "de-u1", version: "2026-12-14T10:00:00Z", firmadaEn: ahora }],
    ]);
    const { porFirmar } = planificarFirmas([archivo("2026-12-14_frente.jpg")], cache, "u2/", ahora);
    expect(porFirmar).toEqual(["u2/2026-12-14_frente.jpg"]);
  });
});

describe("hayFirmasPorRenovar", () => {
  it("solo cuando alguna URL pasó la mitad de su vida", () => {
    const ahora = 5_000_000_000;
    expect(hayFirmasPorRenovar(new Map(), ahora)).toBe(false);
    expect(hayFirmasPorRenovar(new Map([["x", { firmadaEn: ahora - 1000 }]]), ahora)).toBe(false);
    expect(hayFirmasPorRenovar(new Map([
      ["x", { firmadaEn: ahora - 1000 }],
      ["y", { firmadaEn: ahora - EDAD_RENOVACION_MS }],
    ]), ahora)).toBe(true);
  });
});

describe("traducirError", () => {
  it("traduce los fallos de red de cada navegador", () => {
    expect(traducirError("Failed to fetch")).toBe("Sin conexión con la nube de fotos");
    expect(traducirError("NetworkError when attempting to fetch resource.")).toBe("Sin conexión con la nube de fotos");
    expect(traducirError("Load failed")).toBe("Sin conexión con la nube de fotos");
  });
  it("conserva las traducciones que ya había", () => {
    expect(traducirError("Bucket not found")).toBe("Falta crear el bucket 'progreso' en Supabase");
    expect(traducirError("new row violates row-level security policy")).toBe("Faltan las políticas de acceso del bucket (RLS)");
    expect(traducirError("Token has expired or is invalid")).toBe("Código incorrecto o vencido, pide uno nuevo");
  });
  it("sin mensaje, uno genérico", () => {
    expect(traducirError("")).toBe("Algo salió mal, inténtalo de nuevo");
    expect(traducirError(undefined)).toBe("Algo salió mal, inténtalo de nuevo");
  });
});
