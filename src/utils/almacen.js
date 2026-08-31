// LA ÚNICA CAPA QUE SABE CÓMO ESTÁ GUARDADO EL ENTRENAMIENTO.
//
// Todo lo que lee o escribe entrenamientos pasa por aquí y habla en términos del
// dominio ("el peso de esta serie", "la nota de este día"), no de claves de
// localStorage. Ni `GymContext` ni los componentes vuelven a construir una clave.
//
// POR QUÉ: la Fase 2 del modelo de sesiones cambia DÓNDE se guarda el entrenamiento.
// Cambiar el almacén y las quince lecturas repartidas por la app en el mismo
// movimiento es justo donde las migraciones salen mal. Con esta capa, ese cambio se
// reduce a reescribir el interior de este archivo: los llamantes no se enteran.
//
// `datos` es OPACO a propósito. Hoy es el mapa plano `gym_registros`; mañana será el
// documento de sesiones. Quien llama no debe asumir su forma.
//
// Las escrituras son PURAS: devuelven un `datos` nuevo y no mutan el que reciben, para
// poder usarlas dentro de un updater de `setState`.

import { addDiasKey } from "./fecha.js";
import {
  claveRegistro, claveNota, claveTiempo,
  progresoDia as _progresoDia,
  diaCompletado as _diaCompletado,
  calcular1RM as _calcular1RM,
  volumenDia as _volumenDia,
  calcularStreak as _calcularStreak,
  indexarMaxPesos as _indexarMaxPesos,
  maxPesoDe as _maxPesoDe,
  repsAnotadas as _repsAnotadas,
  repsEfectivas as _repsEfectivas,
  rirAnotado as _rirAnotado,
  seriesCalentamiento as _seriesCalentamiento,
  esCalentamiento as _esCalentamiento,
} from "./registros.js";
import { progresionEjercicio as _progresionEjercicio } from "./progresion.js";

// ---------------------------------------------------------------- lecturas puntuales

// Peso anotado en una serie, como string ("" si no hay). Es string y no número
// porque el input lo edita en crudo: "62.5", "62." mientras se escribe, etc.
export function pesoDeSerie(datos, semana, ejId, serie) {
  return datos[claveRegistro(semana, ejId, serie, "peso")] || "";
}

// Peso de esa misma serie la semana pasada, para sugerirlo. null si no hay.
export function pesoDeLaSemanaAnterior(datos, semana, ejId, serie) {
  return datos[claveRegistro(addDiasKey(semana, -7), ejId, serie, "peso")] || null;
}

export function serieCompletada(datos, semana, ejId, serie) {
  return !!datos[claveRegistro(semana, ejId, serie, "check")];
}

// ¿Están hechas TODAS las series hasta `serie` (incluida)? Es lo que decide si tocar
// un círculo marca hasta ahí o desmarca desde ahí.
export function completasHasta(datos, semana, ejId, serie) {
  for (let s = 0; s <= serie; s++) {
    if (!datos[claveRegistro(semana, ejId, s, "check")]) return false;
  }
  return true;
}

// Repeticiones REALES anotadas, o null si se hicieron las de la rutina.
export const repsDeSerie = (datos, semana, ejId, serie) => _repsAnotadas(datos, semana, ejId, serie);

// Las que cuentan, con su procedencia: { reps, fuente: "manual" | "target" }.
export const repsEfectivas = (datos, semana, ejId, serie, objetivo) =>
  _repsEfectivas(datos, semana, ejId, serie, objetivo);

// RIR anotado en una serie (0-10), o null. El 0 cuenta: es "hasta el fallo".
export const rirDeSerie = (datos, semana, ejId, serie) => _rirAnotado(datos, semana, ejId, serie);

// Una sesión más larga que esto no es una sesión: es que se marcaron series por la
// mañana y alguna más por la noche. Preferimos no enseñar nada a enseñar un número
// que sabemos falso.
export const DURACION_MAX_MIN = 240;

// Duración de la sesión de un día en MINUTOS, o null si no se puede saber.
// Devuelve null también cuando todo se marcó de golpe (span < 1 min): en ese caso
// no sabemos cuánto duró el entreno, y suponerlo sería inventar.
export function duracionDeDia(datos, semana, dia) {
  const ini = parseInt(datos[claveTiempo(semana, dia, "inicio")], 10);
  const fin = parseInt(datos[claveTiempo(semana, dia, "fin")], 10);
  if (!Number.isFinite(ini) || !Number.isFinite(fin) || fin <= ini) return null;
  // El umbral se comprueba en MILISEGUNDOS, no en el resultado ya redondeado: 30
  // segundos redondean a 1 y se colarían como "1 min".
  const ms = fin - ini;
  if (ms < 60000 || ms > DURACION_MAX_MIN * 60000) return null;
  return Math.round(ms / 60000);
}

export function notaDeDia(datos, semana, dia) {
  return datos[claveNota(semana, dia)] || "";
}

// ---------------------------------------------------------------- escrituras (puras)

export function conPeso(datos, semana, ejId, serie, valor) {
  const next = { ...datos };
  const k = claveRegistro(semana, ejId, serie, "peso");
  if (valor) next[k] = valor; else delete next[k];
  return next;
}

// Copia `valor` a todas las series POSTERIORES a `desde` (el botón "= todas").
export function conPesoPropagado(datos, semana, ejId, desde, totalSeries, valor) {
  const next = { ...datos };
  for (let s = desde + 1; s < totalSeries; s++) {
    const k = claveRegistro(semana, ejId, s, "peso");
    if (valor) next[k] = valor; else delete next[k];
  }
  return next;
}

// Marca las series 0..serie y desmarca las de después: tocar el círculo 3 significa
// "he hecho tres", no "he hecho la tercera".
export function conSeriesMarcadasHasta(datos, semana, ejId, serie, totalSeries) {
  const next = { ...datos };
  for (let s = 0; s <= serie; s++) next[claveRegistro(semana, ejId, s, "check")] = true;
  for (let s = serie + 1; s < totalSeries; s++) delete next[claveRegistro(semana, ejId, s, "check")];
  return next;
}

export function sinSeriesDesde(datos, semana, ejId, serie, totalSeries) {
  const next = { ...datos };
  for (let s = serie; s < totalSeries; s++) delete next[claveRegistro(semana, ejId, s, "check")];
  return next;
}

export function conEjercicioCompleto(datos, semana, ejId, totalSeries) {
  const next = { ...datos };
  for (let s = 0; s < totalSeries; s++) next[claveRegistro(semana, ejId, s, "check")] = true;
  return next;
}

export function sinEjercicio(datos, semana, ejId, totalSeries) {
  const next = { ...datos };
  for (let s = 0; s < totalSeries; s++) delete next[claveRegistro(semana, ejId, s, "check")];
  return next;
}

// Anota las repeticiones de una serie. Vaciarlo BORRA la clave, que vuelve a
// significar "hice las que marcaba la rutina".
export function conReps(datos, semana, ejId, serie, valor) {
  const next = { ...datos };
  const k = claveRegistro(semana, ejId, serie, "reps");
  const n = parseInt(valor, 10);
  if (Number.isFinite(n) && n > 0) next[k] = String(n); else delete next[k];
  return next;
}

// Anota el RIR de una serie. Vaciarlo borra la clave. El 0 SÍ se guarda.
export function conRir(datos, semana, ejId, serie, valor) {
  const next = { ...datos };
  const k = claveRegistro(semana, ejId, serie, "rir");
  const n = parseInt(valor, 10);
  if (Number.isFinite(n) && n >= 0 && n <= 10) next[k] = String(n); else delete next[k];
  return next;
}

// Deja constancia de cuándo se está entrenando. `inicio` se pone la primera vez y no
// se toca más; `fin` se actualiza en cada serie que se marca. `ahora` se pasa desde
// fuera (epoch ms) para que esta función siga siendo pura y usable en un updater.
export function conMarcaDeTiempo(datos, semana, dia, ahora) {
  const kIni = claveTiempo(semana, dia, "inicio");
  const next = { ...datos, [claveTiempo(semana, dia, "fin")]: String(ahora) };
  if (!next[kIni]) next[kIni] = String(ahora);
  return next;
}

export function conNota(datos, semana, dia, valor) {
  const next = { ...datos };
  const k = claveNota(semana, dia);
  if (valor) next[k] = valor; else delete next[k];
  return next;
}

// Borra TODO lo de una semana (series, pesos y notas).
export function sinSemana(datos, semana) {
  const next = {};
  const prefijo = semana + "_";
  for (const k in datos) {
    if (!k.startsWith(prefijo)) next[k] = datos[k];
  }
  return next;
}

// ------------------------------------------------------------------------ derivados
// Se reexportan desde aquí para que la app tenga UN solo sitio del que importar
// lecturas de entrenamiento, aunque el cálculo viva en su módulo puro.

export const progresoDeDia = (datos, semana, dia, rutina) => _progresoDia(datos, semana, dia, rutina);
export const diaCompletado = (datos, semana, dia, rutina) => _diaCompletado(datos, semana, dia, rutina);
export const volumenDeDia = (datos, semana, dia, rutina) => _volumenDia(datos, semana, dia, rutina);
export const estimacion1RM = (datos, semana, ejId, totalSeries, reps, desde = 0) =>
  _calcular1RM(datos, semana, ejId, totalSeries, reps, desde);
// Calentamiento: propiedad de la rutina, no de los registros. Se reexporta desde aquí
// para que la app tenga un solo sitio del que preguntar por el entrenamiento.
export const seriesCalentamiento = (ej) => _seriesCalentamiento(ej);
export const esCalentamiento = (ej, serie) => _esCalentamiento(ej, serie);
export const rachaSemanal = (datos, rutina, semanaActual) => _calcularStreak(datos, rutina, semanaActual);
export const indiceMaxPesos = (datos) => _indexarMaxPesos(datos);
// Lee ese índice. Va aquí y no suelto porque el índice lo produce esta misma capa.
export const maxPesoDe = (indice, semana, ejId) => _maxPesoDe(indice, semana, ejId);
export const progresionDeEjercicio = (datos, ejId) => _progresionEjercicio(datos, ejId);
