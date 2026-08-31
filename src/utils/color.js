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

// Luminancia relativa (WCAG), entrada 0-255. Los tres coeficientes suman 1.
export function relLum(r, g, b) {
  const ch = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

// Ratio de contraste WCAG entre dos luminancias.
const contraste = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

// Peor caso del tema claro: --surface-hi (#edecf5), el más oscuro de sus fondos.
// Se apunta a un CONTRASTE concreto y no a un umbral de luminancia suelto, para que
// el criterio quede explícito y comprobable (ver color.test.js).
const L_FONDO_CLARO = relLum(0xed, 0xec, 0xf5);
export const CONTRASTE_MIN = 4.5; // WCAG AA, texto normal

// Ojo: parseInt("zzzzzz", 16) es NaN, pero (NaN >> 16) & 255 es 0 — un hex inválido
// se volvería negro en silencio en vez de fallar. Por eso se valida el formato antes.
const ES_HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function textoColor(hex, tema) {
  if (tema !== "light" || typeof hex !== "string" || !ES_HEX.test(hex)) return hex;
  const { r, g, b } = hexToRgb(hex);
  // Oscurece mezclando con negro hasta alcanzar el contraste mínimo sobre el fondo
  // claro. Si el color ya contrasta bien, no cambia nada.
  let t = 0;
  while (t < 0.9 && contraste(relLum(r * (1 - t), g * (1 - t), b * (1 - t)), L_FONDO_CLARO) < CONTRASTE_MIN) {
    t += 0.02;
  }
  const f = 1 - t;
  return rgbToHex(r * f, g * f, b * f);
}

// Contraste de un color hex contra otro. Expuesto para los tests.
export function contrasteHex(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return contraste(relLum(a.r, a.g, a.b), relLum(b.r, b.g, b.b));
}
