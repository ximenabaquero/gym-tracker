import { describe, it, expect, vi } from "vitest";
import { pedirAlmacenamientoPersistente } from "./almacenamientoPersistente.js";

describe("pedirAlmacenamientoPersistente", () => {
  it("sin soporte no hace nada ni falla", async () => {
    expect(await pedirAlmacenamientoPersistente(undefined)).toBeNull();
    expect(await pedirAlmacenamientoPersistente({})).toBeNull();
    expect(await pedirAlmacenamientoPersistente({ persist: async () => true })).toBeNull();
  });

  it("si ya está concedido no lo vuelve a pedir", async () => {
    const persist = vi.fn(async () => true);
    expect(await pedirAlmacenamientoPersistente({ persisted: async () => true, persist })).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it("si no está concedido lo pide y devuelve la respuesta del navegador", async () => {
    const persist = vi.fn(async () => false);
    expect(await pedirAlmacenamientoPersistente({ persisted: async () => false, persist })).toBe(false);
    expect(persist).toHaveBeenCalledOnce();
  });

  it("un error del navegador no rompe el arranque", async () => {
    const storage = { persisted: async () => false, persist: async () => { throw new Error("SecurityError"); } };
    expect(await pedirAlmacenamientoPersistente(storage)).toBeNull();
  });
});
