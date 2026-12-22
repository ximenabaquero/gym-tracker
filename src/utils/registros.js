// SOLO PARA LEER DATOS ANTIGUOS. Este es el formato plano de `gym_registros`, anterior a las
// sesiones de esquemaV2.js. Lo usa migrateV1ToV2.js; el resto de la app pasa por almacen.js.

// Lógica pura sobre el objeto `registros` (persistido en localStorage).
// Claves v2 (esquema `gym_schema_version` = 2, ver utils/migraciones.js):
//   `${semana}_${ejId}_${serie}_${tipo}`  (tipo: "check" | "peso" | "reps" | "rir") — por ID inmutable
//
// `reps` guarda las repeticiones REALES de esa serie, y solo existe si difieren de las
// que marca la rutina: su AUSENCIA significa "hice las que tocaban". Por eso un año de
// historial sin esta clave sigue siendo válido, y el volumen de entonces es ESTIMADO.
//   `${semana}_${dia}_nota`               (las notas son por día)
// El id del ejercicio es estable: renombrar o mover de día no toca los registros.

import { DIAS } from "../constants/rutina.js";
import { getCurrentWeekKey, addDiasKey } from "./fecha.js";
import { leerPeso } from "./peso.js";

export function claveRegistro(semana, ejId, serie, tipo = "check") {
  return `${semana}_${ejId}_${serie}_${tipo}`;
}

export function claveNota(semana, dia) {
  return `${semana}_${dia}_nota`;
}

// Marcas de tiempo de la sesión de un día (epoch ms como string).
export function claveTiempo(semana, dia, extremo) {
  return `${semana}_${dia}_${extremo}`; // extremo: "inicio" | "fin"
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
    const num = leerPeso(registros[key]);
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

// Repeticiones REALES anotadas en una serie, o null si no se anotaron.
export function repsAnotadas(registros, semana, ejId, serie) {
  const v = registros[claveRegistro(semana, ejId, serie, "reps")];
  if (v === undefined || v === null || v === "") return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// RIR (repeticiones en reserva) de una serie, o null si no se anotó.
// OJO: 0 es un valor VÁLIDO y significativo — quiere decir que llegaste al fallo.
// Por eso no vale la validación de reps, que descarta el 0.
export function rirAnotado(registros, semana, ejId, serie) {
  const v = registros[claveRegistro(semana, ejId, serie, "rir")];
  if (v === undefined || v === null || v === "") return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
}

// Repeticiones que CUENTAN para esta serie, y de dónde salen. Sin anotar se usan las
// de la rutina, y eso es lo que marca una métrica como estimada.
export function repsEfectivas(registros, semana, ejId, serie, objetivo) {
  const anotadas = repsAnotadas(registros, semana, ejId, serie);
  if (anotadas !== null) return { reps: anotadas, fuente: "manual" };
  return { reps: objetivo ?? null, fuente: "target" };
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

// 1RM estimado (Epley): peso × (1 + reps/30). Cada serie usa SUS repeticiones:
// levantar 60×5 y 60×12 no es lo mismo aunque el peso coincida.
// `desde` permite saltarse las series de calentamiento: aproximar el 1RM con una
// serie ligera no dice nada.
export function calcular1RM(registros, semana, ejId, totalSeries, objetivo, desde = 0) {
  let max1rm = null;
  for (let s = desde; s < totalSeries; s++) {
    const peso = leerPeso(registros[claveRegistro(semana, ejId, s, "peso")]);
    if (isNaN(peso) || peso <= 0) continue;
    const { reps } = repsEfectivas(registros, semana, ejId, s, objetivo);
    if (reps == null) continue;
    const rm = peso * (1 + reps / 30);
    if (max1rm === null || rm > max1rm) max1rm = rm;
  }
  return max1rm;
}

// Cuántas series iniciales de un ejercicio son de calentamiento. Es una propiedad de
// la RUTINA (las primeras N series), no de cada día: así no hay que marcar nada durante
// el entreno, que es donde la app tiene que estorbar lo mínimo.
export function seriesCalentamiento(ej) {
  const n = parseInt(ej?.calentamiento, 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, ej?.series ?? 0);
}

// ¿Es esta serie un calentamiento? Son siempre las primeras.
export function esCalentamiento(ej, serie) {
  return serie < seriesCalentamiento(ej);
}

// Volumen del día: `{ kg, estimado }`, o null si no hay nada que sumar.
// `estimado` es true si ALGUNA serie tuvo que usar las reps de la rutina en vez de
// unas anotadas — es lo que decide si la app enseña "≈" o el número exacto.
export function volumenDia(registros, semana, dia, rutina) {
  const ejs = rutina[dia]?.ejercicios || [];
  let kg = 0;
  let estimado = false;
  ejs.forEach((e) => {
    const cal = seriesCalentamiento(e);
    for (let s = cal; s < e.series; s++) { // el calentamiento no es volumen de trabajo
      if (!registros[claveRegistro(semana, e.id, s, "check")]) continue;
      const p = leerPeso(registros[claveRegistro(semana, e.id, s, "peso")]);
      if (isNaN(p) || p <= 0) continue;
      const { reps, fuente } = repsEfectivas(registros, semana, e.id, s, e.reps);
      if (reps == null) continue;
      kg += p * reps;
      if (fuente === "target") estimado = true;
    }
  });
  return kg > 0 ? { kg, estimado } : null;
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
