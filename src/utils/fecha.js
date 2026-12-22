// Utilidades de fechas y claves de semana (la semana empieza el lunes).
//
// IMPORTANTE: las claves de semana son fechas de CALENDARIO LOCAL (YYYY-MM-DD),
// nunca instantes UTC. No usar toISOString() (convierte a UTC y en zonas UTC+
// corre la fecha al día anterior) ni new Date("YYYY-MM-DD") (parsea como UTC).

import { DIAS } from "../constants/rutina.js";

export function getHoy(ahora = new Date()) {
  const d = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];
  return d[ahora.getDay()];
}

// Serializa una fecha como YYYY-MM-DD usando el calendario local.
export function formatoFechaLocal(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Parsea una clave YYYY-MM-DD como fecha local (medianoche local).
export function parseWeekKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// Suma n días a una clave YYYY-MM-DD (en calendario local).
export function addDiasKey(key, n) {
  const d = parseWeekKey(key);
  d.setDate(d.getDate() + n);
  return formatoFechaLocal(d);
}

// Lunes de la semana de `ahora` (el domingo pertenece a la semana anterior).
export function getCurrentWeekKey(ahora = new Date()) {
  const day = ahora.getDay();
  const diff = ahora.getDate() - day + (day === 0 ? -6 : 1);
  const lunes = new Date(ahora.getFullYear(), ahora.getMonth(), diff);
  return formatoFechaLocal(lunes);
}

// Las n semanas hasta `baseWeekKey` inclusive, de más antigua a más reciente.
export function getWeeksBefore(baseWeekKey, n) {
  const weeks = [];
  for (let i = n - 1; i >= 0; i--) {
    weeks.push(addDiasKey(baseWeekKey, -i * 7));
  }
  return weeks;
}

// Lunes de la semana de una fecha YYYY-MM-DD: el `weekKey` de una sesión.
export function semanaDeFecha(fecha) {
  return getCurrentWeekKey(parseWeekKey(fecha));
}

// Fecha YYYY-MM-DD de un día ("MARTES") dentro de una semana.
export function fechaDeDia(semana, dia) {
  return addDiasKey(semana, Math.max(0, DIAS.indexOf(dia)));
}

export function esFecha(valor) {
  return typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor);
}
