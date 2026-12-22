// Clave estable y corta de un ejercicio (`ej_…`): es su `exerciseKey`, a la que va unido
// el historial. No cambia al renombrarlo ni al moverlo de día.
export function nuevoId(prefijo = "ej_") {
  return prefijo + nuevoUUID().slice(0, 8);
}

// Identificador de cualquier fila nueva (rutina, sesión, ejercicio de sesión, serie).
export function nuevoUUID() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {}
  return uuidDe(`${Math.random()}|${Math.random()}|${Date.now()}`); // sin contexto seguro (http)
}

// UUID calculado a partir de un texto: el mismo texto da SIEMPRE el mismo UUID. Lo usa la
// migración, que tiene que devolver lo mismo cada vez que se ejecuta. Es un hash de 128 bits
// (cyrb128) con la versión 8 de UUID, la reservada para esquemas propios.
export function uuidDe(texto) {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < texto.length; i++) {
    const k = texto.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067);
    b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213);
    d = a ^ Math.imul(d ^ k, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d; b ^= a; c ^= a; d ^= a;
  const h = [a, b, c, d].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
  const variante = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variante}${h.slice(17, 20)}-${h.slice(20)}`;
}
