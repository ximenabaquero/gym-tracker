// Lectura y escritura de pesos tecleados. La ÚNICA forma de pasar de texto a número:
// un teclado en español escribe "62,5", y `parseFloat("62,5")` devuelve 62 sin avisar.

// Texto -> número (NaN si no hay peso). Acepta coma porque puede haber pesos con coma
// guardados de antes de normalizar la escritura.
export function leerPeso(valor) {
  return parseFloat(String(valor ?? "").replace(",", "."));
}

// Texto tal como se guarda: con punto. Sigue siendo string, incluso a medias ("62.").
export function normalizarPeso(valor) {
  return String(valor ?? "").trim().replace(",", ".");
}
