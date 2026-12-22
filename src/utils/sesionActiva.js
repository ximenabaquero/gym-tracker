// Vida de una sesión: se crea copiando el día de la rutina, sigue sus cambios mientras está
// abierta y queda fija cuando pasa su día.
//
// QUÉ SESIONES SIGUEN A LA RUTINA: las de hoy en adelante. Las de días anteriores no se tocan
// nunca al editarla; solo cambian si la usuaria corrige algo en ellas a propósito.
//
// Lógica pura. `ahora` es siempre un ISO que se pasa desde fuera.

import { fechaDeDia, semanaDeFecha } from "./fecha.js";
import { MARGEN_SESION_MS } from "./jornada.js";
import { crearSesion, crearEjercicioSesion, crearSerie, diaDeRutina, rutinaActiva, vivos } from "./esquemaV2.js";

// Copia con `cambios` y `updatedAt`, o el MISMO objeto si no cambia nada: así una acción sin
// efecto no crea sesiones ni marca filas como modificadas.
export function actualizar(obj, cambios, ahora) {
  for (const k in cambios) {
    if (obj[k] !== cambios[k]) return { ...obj, ...cambios, updatedAt: ahora };
  }
  return obj;
}

// Como `Array.map`, pero devuelve el mismo array si ningún elemento cambió.
export function mapearSiCambia(arr, fn) {
  let cambio = false;
  const nuevo = arr.map((x, i) => {
    const y = fn(x, i);
    if (y !== x) cambio = true;
    return y;
  });
  return cambio ? nuevo : arr;
}

// ---------------------------------------------------------------- crear desde la rutina

const seriesDelPlan = (p) => Array.from({ length: p.targetSets }, (_, setIndex) => ({
  setIndex, setType: setIndex < p.warmupSets ? "warmup" : "working", targetReps: p.targetReps,
}));

const datosDelPlan = (p, order) => ({
  libraryId: p.libraryId, nameSnapshot: p.name, order, supersetGroupId: p.supersetGroupId,
});

const ejercicioDelPlan = (p, order, ahora) => crearEjercicioSesion({
  exerciseKey: p.exerciseKey,
  ...datosDelPlan(p, order),
  sets: seriesDelPlan(p).map((s) => ({ ...s, updatedAt: ahora })),
  updatedAt: ahora,
});

// Sesión nueva de un día de la rutina, con todas sus series pendientes.
export function iniciarSesion(rutina, semana, weekday, ahora) {
  const dia = diaDeRutina(rutina, weekday);
  return crearSesion({
    routineId: rutina?.id,
    routineDayId: dia?.id,
    weekday,
    color: dia?.color,
    dayNameSnapshot: dia?.label,
    workoutDate: fechaDeDia(semana, weekday),
    status: "in_progress",
    exercises: (dia?.exercises ?? []).map((p, i) => ejercicioDelPlan(p, i, ahora)),
    updatedAt: ahora,
  });
}

// ---------------------------------------------------------------- estado

export function todasHechas(sesion) {
  const series = vivos(sesion.exercises).flatMap((e) => vivos(e.sets));
  return series.length > 0 && series.every((s) => s.completed);
}

// ¿Sigue siendo la sesión de hoy (o de un día que aún no llega)? Un entreno que cruzó la
// medianoche cuenta como abierto mientras no pase una hora desde la última serie.
export function sigueAbierta(sesion, fechaHoy, ahoraMs) {
  if (!sesion.weekday) return false;
  if (sesion.workoutDate >= fechaHoy) return true;
  const hace = ahoraMs === null || !sesion.lastSetAt ? NaN : ahoraMs - Date.parse(sesion.lastSetAt);
  return hace >= 0 && hace < MARGEN_SESION_MS;
}

export function estadoDe(sesion, fechaHoy) {
  if (todasHechas(sesion)) return "completed";
  return sesion.workoutDate >= fechaHoy ? "in_progress" : "abandoned";
}

// Al cambiar de día, lo que quedó a medias deja de estar en curso.
export function cerrarSesionesPasadas(estado, fechaHoy, ahora) {
  const sessions = mapearSiCambia(estado.sessions, (s) =>
    s.status === "in_progress" && !s.deletedAt && s.workoutDate < fechaHoy
      ? actualizar(s, { status: "abandoned" }, ahora) : s);
  return sessions === estado.sessions ? estado : { ...estado, sessions };
}

// Jornada `{ semana, dia }` de un entreno a medias que cruzó la medianoche, o null. Permite
// recargar la app a las 00:10 y seguir en el mismo entrenamiento.
export function jornadaEnCurso(estado, ahora = new Date()) {
  const abierta = estado.sessions.find((s) =>
    !s.deletedAt && s.status === "in_progress" && s.lastSetAt && sigueAbierta(s, "9999-12-31", ahora.getTime()));
  return abierta ? { semana: semanaDeFecha(abierta.workoutDate), dia: abierta.weekday } : null;
}

// ---------------------------------------------------------------- seguir a la rutina

const conDatos = (s) => s.completed || s.weight !== null || s.reps !== null || s.rir !== null;

function ejercicioSincronizado(ej, p, order, ahora) {
  const plan = seriesDelPlan(p);
  let sets = mapearSiCambia(ej.sets, (s) => {
    const enPlan = plan[s.setIndex];
    // Una serie que sobra se quita, salvo que ya tuviera algo anotado.
    if (!enPlan) return conDatos(s) ? s : actualizar(s, { deletedAt: s.deletedAt ?? ahora }, ahora);
    const setType = s.setType === "dropset" ? "dropset" : enPlan.setType;
    return actualizar(s, { setType, targetReps: enPlan.targetReps, deletedAt: null }, ahora);
  });
  const nuevas = plan.filter((x) => !sets.some((s) => s.setIndex === x.setIndex));
  if (nuevas.length) sets = [...sets, ...nuevas.map((x) => crearSerie({ ...x, updatedAt: ahora }))];
  return actualizar(ej, { ...datosDelPlan(p, order), deletedAt: null, sets }, ahora);
}

// La sesión con los cambios de la rutina: añade lo nuevo y quita lo que sobra, pero nunca
// algo que ya se hizo.
export function sincronizarSesion(sesion, rutina, ahora) {
  const dia = diaDeRutina(rutina, sesion.weekday);
  if (!dia) return sesion;
  const plan = dia.exercises;
  let exercises = mapearSiCambia(sesion.exercises, (ej) => {
    const i = plan.findIndex((p) => p.exerciseKey === ej.exerciseKey);
    if (i !== -1) return ejercicioSincronizado(ej, plan[i], i, ahora);
    if (ej.deletedAt || !vivos(ej.sets).some(conDatos)) return actualizar(ej, { deletedAt: ej.deletedAt ?? ahora }, ahora);
    return actualizar(ej, { order: plan.length + ej.order }, ahora);
  });
  const nuevos = plan.map((p, i) => [p, i]).filter(([p]) => !exercises.some((e) => e.exerciseKey === p.exerciseKey));
  if (nuevos.length) exercises = [...exercises, ...nuevos.map(([p, i]) => ejercicioDelPlan(p, i, ahora))];

  const s = actualizar(sesion, { dayNameSnapshot: dia.label, color: dia.color, exercises }, ahora);
  // Si no queda nada que guardar, no hubo sesión.
  if (!vivos(s.exercises).length && !s.notes) return actualizar(s, { deletedAt: ahora }, ahora);
  return s;
}

// Aplica la rutina activa a las sesiones de hoy en adelante. Las pasadas ni se miran.
export function sincronizarSesionesAbiertas(estado, fechaHoy, ahora) {
  const rutina = rutinaActiva(estado);
  const sessions = mapearSiCambia(estado.sessions, (s) => {
    if (s.deletedAt || !s.weekday || s.workoutDate < fechaHoy) return s;
    const nueva = sincronizarSesion(s, rutina, ahora);
    if (nueva === s || nueva.deletedAt) return nueva;
    const status = estadoDe(nueva, fechaHoy);
    return actualizar(nueva, { status, completedAt: status === "completed" ? nueva.completedAt : null }, ahora);
  });
  return sessions === estado.sessions ? estado : { ...estado, sessions };
}
