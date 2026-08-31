// Lógica pura sobre el objeto `registros` (persistido en localStorage).
// Claves v2 (esquema `gym_schema_version` = 2, ver utils/migraciones.js):
//   `${semana}_${ejId}_${serie}_${tipo}`  (tipo: "check" | "peso") — por ID inmutable
//   `${semana}_${dia}_nota`               (las notas son por día)
// El id del ejercicio es estable: renombrar o mover de día no toca los registros.

import { DIAS } from "../constants/rutina.js";
import { getCurrentWeekKey, addDiasKey } from "./fecha.js";

export function claveRegistro(semana, ejId, serie, tipo = "check") {
  return `${semana}_${ejId}_${serie}_${tipo}`;
}

export function claveNota(semana, dia) {
  return `${semana}_${dia}_nota`;
}

// Formatea un número de peso quitando ceros/decimales innecesarios (22.5 -> "22.5", 20.0 -> "20")
export function fmtPeso(n) {
  const v = Math.round(n * 100) / 100;
  return String(v);
}

// Índice de pesos máximos: UNA sola pasada sobre `registros` que devuelve
// `{ [semana]: { [ejId]: maxPeso } }`. Sustituye a un getMaxPeso(semana, ejId) que
// recorría todo el mapa en cada llamada: el historial pide 8 semanas × N ejercicios,
// así que el coste pasaba a ser cuadrático (segundos de bloqueo con meses de datos).
// Quien lo use debe memoizarlo por `registros` (ver HistorialView).
//
// La clave es `${semana}_${ejId}_${serie}_peso` y el ejId lleva "_" dentro
// (`ej_a1b2c3d4`), por eso se parsea con regex y no con split.
const RE_PESO = /^(\d{4}-\d{2}-\d{2})_(.+)_(\d+)_peso$/;

export function indexarMaxPesos(registros) {
  const porSemana = {};
  for (const key in registros) {
    if (!key.endsWith("_peso")) continue;
    const m = RE_PESO.exec(key);
    if (!m) continue;
    const num = parseFloat(registros[key]);
    if (isNaN(num)) continue;
    const [, semana, ejId] = m;
    const deSemana = porSemana[semana] || (porSemana[semana] = {});
    const actual = deSemana[ejId];
    if (actual === undefined || num > actual) deSemana[ejId] = num;
  }
  return porSemana;
}

// Lectura cómoda del índice: null cuando no hay registro (igual que antes).
export function maxPesoDe(indice, weekKey, ejId) {
  const v = indice[weekKey]?.[ejId];
  return v === undefined ? null : v;
}

export function progresoDia(registros, semana, dia, rutina) {
  const ejs = rutina[dia]?.ejercicios || [];
  if (!ejs.length) return null;
  let total = 0, hechas = 0;
  ejs.forEach((e) => {
    for (let s = 0; s < e.series; s++) {
      total++;
      if (registros[claveRegistro(semana, e.id, s)]) hechas++;
    }
  });
  return { total, hechas, pct: Math.round((hechas / total) * 100) };
}

export function diaCompletado(registros, semana, dia, rutina) {
  const p = progresoDia(registros, semana, dia, rutina);
  return p && p.hechas === p.total;
}

// 1RM estimado (Epley): peso × (1 + reps/30)
export function calcular1RM(registros, semana, ejId, totalSeries, reps) {
  let max1rm = null;
  for (let s = 0; s < totalSeries; s++) {
    const peso = parseFloat(registros[claveRegistro(semana, ejId, s, "peso")]);
    if (!isNaN(peso) && peso > 0) {
      const rm = peso * (1 + reps / 30);
      if (max1rm === null || rm > max1rm) max1rm = rm;
    }
  }
  return max1rm;
}

export function volumenDia(registros, semana, dia, rutina) {
  const ejs = rutina[dia]?.ejercicios || [];
  let vol = 0;
  ejs.forEach((e) => {
    for (let s = 0; s < e.series; s++) {
      if (registros[claveRegistro(semana, e.id, s, "check")]) {
        const p = parseFloat(registros[claveRegistro(semana, e.id, s, "peso")]);
        if (!isNaN(p) && p > 0) vol += p * e.reps;
      }
    }
  });
  return vol > 0 ? vol : null;
}

export function calcularStreak(registros, rutina, semanaActual = getCurrentWeekKey()) {
  let streak = 0;
  let weekKey = semanaActual;
  const diasEntrenamiento = DIAS.filter((d) => rutina[d]?.ejercicios?.length > 0);

  for (let i = 0; i < 104; i++) {
    const diasCompletados = diasEntrenamiento.filter((dia) => diaCompletado(registros, weekKey, dia, rutina));
    if (diasCompletados.length >= 3) {
      streak++;
    } else {
      // Si es la semana actual, puede estar en progreso — no romper racha
      if (i === 0) { weekKey = addDiasKey(weekKey, -7); continue; }
      break;
    }
    weekKey = addDiasKey(weekKey, -7);
  }
  return streak;
}
