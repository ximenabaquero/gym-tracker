// Compresión de imágenes en el cliente antes de subirlas: reduce a un lado máximo
// y re-encoda a JPEG. Una foto de móvil (~4 MB) queda en ~100-300 KB.

const LADO_MAX = 1200;
const CALIDAD = 0.8;

export async function comprimirImagen(file, ladoMax = LADO_MAX, calidad = CALIDAD) {
  const bitmap = await crearBitmap(file);
  const escala = Math.min(1, ladoMax / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * escala);
  const h = Math.round(bitmap.height * escala);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la imagen"))), "image/jpeg", calidad);
  });
  // Si por algún motivo la "compresión" sale más pesada que el original, usa el original.
  return blob.size < file.size ? blob : file;
}

async function crearBitmap(file) {
  // createImageBitmap respeta la orientación EXIF en navegadores modernos.
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {}
  }
  // Fallback: <img> + object URL.
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Imagen inválida")); };
    img.src = url;
  });
}
