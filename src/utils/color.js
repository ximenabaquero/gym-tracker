// Ajuste de color para legibilidad como TEXTO.
// Los colores de cada día (rutina[dia].color) funcionan bien como fondo (con texto
// oscuro encima), pero varios son demasiado claros para usarse como texto sobre la
// superficie del tema claro (ej. el amarillo #FFD93D sobre #f4f4fa casi no se lee).
// `textoColor` oscurece esos colores SOLO en tema claro hasta alcanzar contraste
// suficiente; en tema oscuro devuelve el color tal cual.

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}

// Luminancia relativa (WCAG), entrada 0-255.
function relLum(r, g, b) {
  const ch = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.4072 * ch[2];
}

export function textoColor(hex, tema) {
  if (tema !== "light" || typeof hex !== "string" || !hex.startsWith("#")) return hex;
  const { r, g, b } = hexToRgb(hex);
  // Oscurece mezclando con negro hasta que la luminancia sea baja (buen contraste
  // sobre el fondo claro). Si ya es oscuro, no cambia nada.
  const target = 0.2;
  let t = 0;
  while (t < 0.85 && relLum(r * (1 - t), g * (1 - t), b * (1 - t)) > target) t += 0.05;
  const f = 1 - t;
  return rgbToHex(r * f, g * f, b * f);
}
