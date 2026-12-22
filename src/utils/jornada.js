// La "jornada" es el día que la app trata como HOY: `{ semana, dia }`.
//
// No basta con leer el reloj al abrir: la PWA instalada se queda en memoria y se retoma
// días después. Sin refrescarla, la primera serie del lunes se guardaba en la semana
// anterior. Y tampoco basta con seguir el reloj a ciegas: a medianoche cambiaría de día
// (o de semana) a mitad de un entreno.

import { getCurrentWeekKey, getHoy } from "./fecha.js";

// Margen desde la última serie marcada durante el que se considera que sigue el entreno.
export const MARGEN_SESION_MS = 60 * 60 * 1000;

export function jornadaDe(ahora = new Date()) {
  return { semana: getCurrentWeekKey(ahora), dia: getHoy(ahora) };
}

// Jornada que toca ahora. Devuelve la MISMA referencia si no hay que cambiar.
// - `ultimaSerie`: epoch ms de la última serie marcada en `actual`, o null.
export function siguienteJornada(actual, ahora, ultimaSerie) {
  const nueva = jornadaDe(ahora);
  if (nueva.semana === actual.semana && nueva.dia === actual.dia) return actual;
  if (ultimaSerie != null) {
    const hace = ahora.getTime() - ultimaSerie;
    if (hace >= 0 && hace < MARGEN_SESION_MS) return actual;
  }
  return nueva;
}
