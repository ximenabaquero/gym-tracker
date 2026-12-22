// Lecturas y escrituras de entrenamiento sobre el estado v2 (ver esquemaV2.js).
//
// Todo lo que lee o escribe un entrenamiento pasa por aquí y habla en términos del dominio
// ("el peso de esta serie", "la nota de este día"). El contexto y los componentes no
// recorren `sessions` por su cuenta.
//
// La pieza central es la VISTA DE UN DÍA (`vistaDeDia`): si ese día tiene sesión, enseña la
// sesión tal como quedó; si no, lo que tocaría según la rutina. Las pantallas pintan la vista
// y no necesitan saber de cuál de las dos sale.
//
// Las escrituras son PURAS: devuelven un estado nuevo, o el MISMO si no cambia nada, para
// poder usarlas dentro de un updater de `setState`. Reciben el contexto de la edición:
//   ctx = { semana, dia, fechaHoy, ahora, enVivo }
//     semana/dia — qué día se está editando.  fechaHoy — la fecha de la jornada.
//     ahora      — ISO, se calcula fuera del updater.
//     enVivo     — se está entrenando ahora mismo. Rellenar un día pasado no lo es, y por
//                  eso no deja horas: fabricaría una duración falsa.

import { DIAS } from "../constants/rutina.js";
import { addDiasKey } from "./fecha.js";
import { actualizar, mapearSiCambia, iniciarSesion, estadoDe } from "./sesionActiva.js";
import { rutinaActiva, diaDeRutina, vivos, numeroONull, repsONull, rirONull } from "./esquemaV2.js";

export { seriesCalentamiento } from "./esquemaV2.js";
export { rachaSemanal, metaDeSemana, conMetaSemanal } from "./racha.js";
export { progresionEjercicio as progresionDeEjercicio } from "./progresion.js";

// ---------------------------------------------------------------- vistas

const esDe = (semana, dia) => (s) => !s.deletedAt && s.weekKey === semana && s.weekday === dia;

export function sesionDe(estado, semana, dia) {
  return estado.sessions.find(esDe(semana, dia)) ?? null;
}

// Pesos de una semana por ejercicio y serie, para sugerirlos en la siguiente.
function pesosDeSemana(estado, semana) {
  const pesos = new Map();
  for (const s of estado.sessions) {
    if (s.deletedAt || s.weekKey !== semana) continue;
    for (const e of vivos(s.exercises)) {
      for (const x of vivos(e.sets)) {
        if (x.weight !== null) pesos.set(`${e.exerciseKey}|${x.setIndex}`, x.weight);
      }
    }
  }
  return pesos;
}

// Un ejercicio tal como se pinta en Hoy: mismos nombres que en la rutina (`name`,
// `targetSets`…) y sus series dentro.
function vistaEjercicio(base, sets, anteriores) {
  const trabajo = sets.find((s) => s.setType !== "warmup") ?? sets[0];
  return {
    ...base,
    targetSets: sets.length,
    targetReps: trabajo?.targetReps ?? null,
    warmupSets: sets.filter((s) => s.setType === "warmup").length,
    sets: sets.map((s) => ({ ...s, pesoAnterior: anteriores.get(`${base.exerciseKey}|${s.setIndex}`) ?? null })),
  };
}

function construirVista(estado, semana, dia, anteriores) {
  const rutina = rutinaActiva(estado);
  const plan = diaDeRutina(rutina, dia);
  const guardada = sesionDe(estado, semana, dia);
  const enRutina = new Map((rutina?.days ?? []).flatMap((d) => d.exercises.map((e) => [e.exerciseKey, e])));
  // Sin sesión se pinta la que se crearía al anotar algo, así las dos ramas son la misma.
  const sesion = guardada ?? iniciarSesion(rutina, semana, dia, "");
  const exercises = vivos(sesion.exercises)
    .sort((a, b) => a.order - b.order)
    .map((e) => {
      const r = enRutina.get(e.exerciseKey);
      return vistaEjercicio({
        exerciseKey: e.exerciseKey,
        name: e.nameSnapshot,
        // La guía y los ajustes de comodidad no son historial: valen los de ahora.
        libraryId: e.libraryId ?? r?.libraryId ?? null,
        restSeconds: r?.restSeconds ?? null,
        weightStep: r?.weightStep ?? null,
        supersetGroupId: e.supersetGroupId,
      }, vivos(e.sets).sort((a, b) => a.setIndex - b.setIndex), anteriores);
    })
    .filter((e) => e.sets.length > 0);
  return {
    weekday: dia,
    label: sesion.dayNameSnapshot || plan?.label || "",
    color: sesion.color ?? plan?.color ?? "#888",
    notes: sesion.notes,
    sesion: guardada,
    exercises,
  };
}

export function vistaDeDia(estado, semana, dia) {
  return construirVista(estado, semana, dia, pesosDeSemana(estado, addDiasKey(semana, -7)));
}

// Los 7 días de una semana: `{ LUNES: vista, … }`.
export function vistaDeSemana(estado, semana) {
  const anteriores = pesosDeSemana(estado, addDiasKey(semana, -7));
  return Object.fromEntries(DIAS.map((dia) => [dia, construirVista(estado, semana, dia, anteriores)]));
}

// ---------------------------------------------------------------- derivados de una vista

// `{ total, hechas, pct }`, o null si ese día no hay nada que hacer.
export function progresoDeDia(vista) {
  const series = vista.exercises.flatMap((e) => e.sets);
  if (!series.length) return null;
  const total = series.length;
  // Una sesión antigua puede darse por completada aunque le quede una serie suelta.
  const hechas = diaCompletado(vista) ? total : series.filter((s) => s.completed).length;
  return { total, hechas, pct: Math.round((hechas / total) * 100) };
}

export function diaCompletado(vista) {
  return vista.sesion?.status === "completed";
}

// Repeticiones que CUENTAN en una serie y de dónde salen. Sin anotar valen las que tocaban, y
// eso es lo que marca una métrica como estimada.
export function repsEfectivas(serie) {
  return serie.reps !== null
    ? { reps: serie.reps, fuente: "manual" }
    : { reps: serie.targetReps, fuente: "target" };
}

// Volumen del día: `{ kg, estimado }`, o null si no hay nada que sumar. `estimado` decide si
// la app enseña "≈".
export function volumenDeDia(vista) {
  let kg = 0;
  let estimado = false;
  for (const s of vista.exercises.flatMap((e) => e.sets)) {
    if (s.setType === "warmup" || !s.completed || !(s.weight > 0)) continue;
    const { reps, fuente } = repsEfectivas(s);
    if (reps === null) continue;
    kg += s.weight * reps;
    if (fuente === "target") estimado = true;
  }
  return kg > 0 ? { kg, estimado } : null;
}

// 1RM estimado (Epley): peso × (1 + reps/30), con las reps de CADA serie y sin contar el
// calentamiento. null si no hay pesos.
export function estimacion1RM(ejercicio) {
  let mejor = null;
  for (const s of ejercicio.sets) {
    if (s.setType === "warmup" || !(s.weight > 0)) continue;
    const { reps } = repsEfectivas(s);
    if (reps === null) continue;
    const rm = s.weight * (1 + reps / 30);
    if (mejor === null || rm > mejor) mejor = rm;
  }
  return mejor;
}

// Una sesión más larga que esto no es una sesión: es que se marcaron series por la mañana y
// alguna más por la noche. Preferimos no enseñar nada a enseñar un número falso.
export const DURACION_MAX_MIN = 240;

// Minutos entre la primera y la última serie marcadas, o null si no se puede saber. También
// null cuando todo se marcó de golpe: suponer una duración sería inventarla.
export function duracionDeDia(vista) {
  const ms = Date.parse(vista.sesion?.lastSetAt) - Date.parse(vista.sesion?.startedAt);
  // El umbral va en MILISEGUNDOS: 30 segundos redondean a 1 y se colarían como "1 min".
  if (!(ms >= 60000 && ms <= DURACION_MAX_MIN * 60000)) return null;
  return Math.round(ms / 60000);
}

// Momento (epoch ms) de la última serie marcada entrenando ese día, o null.
export function ultimaSerieDeDia(estado, semana, dia) {
  const ms = Date.parse(sesionDe(estado, semana, dia)?.lastSetAt);
  return Number.isFinite(ms) ? ms : null;
}

// ---------------------------------------------------------------- derivados del historial

// Mejor peso por semana y ejercicio, en UNA pasada: `{ [semana]: { [exerciseKey]: peso } }`.
// Alimenta sparklines y récords. Cuenta cualquier serie con peso, marcada o no.
export function indiceMaxPesos(estado) {
  const indice = {};
  for (const s of estado.sessions) {
    if (s.deletedAt) continue;
    for (const e of vivos(s.exercises)) {
      for (const x of e.sets) {
        if (x.deletedAt || x.weight === null) continue;
        const deSemana = indice[s.weekKey] || (indice[s.weekKey] = {});
        const actual = deSemana[e.exerciseKey];
        if (actual === undefined || x.weight > actual) deSemana[e.exerciseKey] = x.weight;
      }
    }
  }
  return indice;
}

export function maxPesoDe(indice, semana, exerciseKey) {
  return indice[semana]?.[exerciseKey] ?? null;
}

// ---------------------------------------------------------------- escrituras (puras)

// Aplica `cambiar` a la sesión del día, creándola si hace falta. Si `cambiar` devuelve la
// misma, el estado no cambia: borrar un campo vacío no crea una sesión.
function editarSesion(estado, ctx, cambiar) {
  const i = estado.sessions.findIndex(esDe(ctx.semana, ctx.dia));
  const actual = i === -1 ? iniciarSesion(rutinaActiva(estado), ctx.semana, ctx.dia, ctx.ahora) : estado.sessions[i];
  const nueva = cambiar(actual);
  if (nueva === actual) return estado;
  const sessions = i === -1 ? [...estado.sessions, nueva] : estado.sessions.map((s, j) => (j === i ? nueva : s));
  return { ...estado, sessions };
}

// Cambia las series de un ejercicio. `cambios(serie)` devuelve los campos nuevos o null.
function cambiarSeries(sesion, exerciseKey, cambios, ahora) {
  const exercises = mapearSiCambia(sesion.exercises, (e) => {
    if (e.exerciseKey !== exerciseKey || e.deletedAt) return e;
    const sets = mapearSiCambia(e.sets, (s) => {
      const c = s.deletedAt ? null : cambios(s);
      return c ? actualizar(s, c, ahora) : s;
    });
    return actualizar(e, { sets }, ahora);
  });
  return actualizar(sesion, { exercises }, ahora);
}

const editarSerie = (estado, ctx, exerciseKey, setIndex, cambios) =>
  editarSesion(estado, ctx, (s) =>
    cambiarSeries(s, exerciseKey, (x) => (x.setIndex === setIndex ? cambios : null), ctx.ahora));

// El peso llega como se tecleó ("62,5") y se guarda como número.
export const conPeso = (estado, ctx, exerciseKey, setIndex, valor) =>
  editarSerie(estado, ctx, exerciseKey, setIndex, { weight: numeroONull(valor) });

// Repeticiones reales. Vaciarlas vuelve a significar "hice las que tocaban".
export const conReps = (estado, ctx, exerciseKey, setIndex, valor) =>
  editarSerie(estado, ctx, exerciseKey, setIndex, { reps: repsONull(valor) });

// El 0 SÍ se guarda.
export const conRir = (estado, ctx, exerciseKey, setIndex, valor) =>
  editarSerie(estado, ctx, exerciseKey, setIndex, { rir: rirONull(valor) });

// Copia el peso a todas las series POSTERIORES a `desde` (el botón "= todas").
export const conPesoPropagado = (estado, ctx, exerciseKey, desde, valor) =>
  editarSesion(estado, ctx, (s) =>
    cambiarSeries(s, exerciseKey, (x) => (x.setIndex > desde ? { weight: numeroONull(valor) } : null), ctx.ahora));

// Marca o desmarca series y recalcula el estado de la sesión. `hecha(serie)` devuelve true,
// false, o null para dejarla como está.
function marcar(estado, ctx, exerciseKey, hecha, { dejaHora }) {
  const { ahora, enVivo, fechaHoy } = ctx;
  return editarSesion(estado, ctx, (previa) => {
    const s = cambiarSeries(previa, exerciseKey, (x) => {
      const completed = hecha(x);
      if (completed === null || completed === x.completed) return null;
      return { completed, completedAt: completed && enVivo ? ahora : null };
    }, ahora);
    if (s === previa) return previa;
    const status = estadoDe(s, fechaHoy);
    const hora = enVivo ? ahora : null;
    return actualizar(s, {
      status,
      completedAt: status === "completed" ? s.completedAt ?? hora : null,
      ...(dejaHora && enVivo ? { startedAt: s.startedAt ?? ahora, lastSetAt: ahora } : {}),
    }, ahora);
  });
}

// ¿Están hechas TODAS las series hasta `setIndex`? Decide si tocar un círculo marca o desmarca.
export function completasHasta(ejercicio, setIndex) {
  return ejercicio.sets.every((s) => s.setIndex > setIndex || s.completed);
}

// Tocar el círculo 3 significa "he hecho tres", no "he hecho la tercera".
export const conSeriesMarcadasHasta = (estado, ctx, exerciseKey, setIndex) =>
  marcar(estado, ctx, exerciseKey, (s) => s.setIndex <= setIndex, { dejaHora: true });

export const sinSeriesDesde = (estado, ctx, exerciseKey, setIndex) =>
  marcar(estado, ctx, exerciseKey, (s) => (s.setIndex >= setIndex ? false : null), { dejaHora: false });

export const conEjercicioCompleto = (estado, ctx, exerciseKey) =>
  marcar(estado, ctx, exerciseKey, () => true, { dejaHora: true });

export const sinEjercicio = (estado, ctx, exerciseKey) =>
  marcar(estado, ctx, exerciseKey, () => false, { dejaHora: false });

export const conNota = (estado, ctx, valor) =>
  editarSesion(estado, ctx, (s) => actualizar(s, { notes: valor ?? "" }, ctx.ahora));

// Quita TODO lo de una semana. Es un borrado lógico, para poder propagarlo al sincronizar.
export function sinSemana(estado, semana, ahora) {
  const sessions = mapearSiCambia(estado.sessions, (s) =>
    s.weekKey === semana && !s.deletedAt ? actualizar(s, { deletedAt: ahora }, ahora) : s);
  return sessions === estado.sessions ? estado : { ...estado, sessions };
}
