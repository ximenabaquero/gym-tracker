import { describe, it, expect, vi, afterEach } from "vitest";
import { comprimirImagen } from "./imagen.js";

// Vitest corre en Node: no hay <canvas> ni createImageBitmap. Se simulan para fijar la
// regla que importa —qué archivo sale— sin depender de cómo codifica cada navegador.
function prepararLienzo({ ancho, alto, bytesSalida }) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: vi.fn() }),
    toBlob: (cb, tipo) => cb(bytesSalida == null ? null : new Blob([new Uint8Array(bytesSalida)], { type: tipo })),
  };
  vi.stubGlobal("document", { createElement: () => canvas });
  vi.stubGlobal("createImageBitmap", async () => ({ width: ancho, height: alto, close() {} }));
  return canvas;
}

afterEach(() => vi.unstubAllGlobals());

describe("comprimirImagen", () => {
  it("devuelve la versión re-codificada aunque pese MÁS que el original (sin EXIF)", async () => {
    prepararLienzo({ ancho: 400, alto: 300, bytesSalida: 5000 });
    const original = new Blob([new Uint8Array(1000)], { type: "image/webp" });

    const salida = await comprimirImagen(original);

    expect(salida).not.toBe(original);
    expect(salida.type).toBe("image/jpeg");
    expect(salida.size).toBe(5000);
  });

  it("reduce al lado máximo conservando la proporción", async () => {
    const canvas = prepararLienzo({ ancho: 3000, alto: 4000, bytesSalida: 10 });

    await comprimirImagen(new Blob([new Uint8Array(10)], { type: "image/jpeg" }));

    expect([canvas.width, canvas.height]).toEqual([900, 1200]);
  });

  it("si el lienzo no produce imagen, falla en vez de subir el original", async () => {
    prepararLienzo({ ancho: 400, alto: 300, bytesSalida: null });

    await expect(comprimirImagen(new Blob([new Uint8Array(10)], { type: "image/jpeg" })))
      .rejects.toThrow("No se pudo procesar la imagen");
  });
});
