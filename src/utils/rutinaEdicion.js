// Lógica pura del borrador que se edita en la pestaña Rutina, y de cómo llega al estado al
// guardarlo. Trabaja con `Routine` (esquemaV2.js) y nada muta lo que recibe.

import {
  LABEL_DESCANSO, conDia, crearRutina, diaDeRutina, diasActivos, rutinaActiva,
} from "./esquemaV2.js";
import { sincronizarSesionesAbiertas } from "./sesionActiva.js";
import { conMetaSemanal } from "./racha.js";
import { semanaDeFecha } from "./fecha.js";

export { LABEL_DESCANSO };
export const LABEL_ENTRENO = "Entreno 💪";

// Añade un ejercicio al final del día. Si el día era de descanso y conservaba la etiqueta
// por defecto, pasa a llamarse entreno (la misma que pone el importador de CSV).
export function conEjercicioNuevo(rutina, weekday, ejercicio) {
  return conDia(rutina, weekday, (d) => ({
    ...d,
    label: d.exercises.length === 0 && d.label === LABEL_DESCANSO ? LABEL_ENTRENO : d.label,
    exercises: [...d.exercises, ejercicio],
  }));
}

// Vincula un ejercicio al catálogo (GIF + pasos), esté en el día que esté. Conserva su nombre.
export function conVinculo(rutina, exerciseKey, libraryId) {
  return {
    ...rutina,
    days: rutina.days.map((d) =>
      d.exercises.some((e) => e.exerciseKey === exerciseKey)
        ? { ...d, exercises: d.exercises.map((e) => (e.exerciseKey === exerciseKey ? { ...e, libraryId } : e)) }
        : d),
  };
}

// Marca el día como descanso guardando sus ejercicios en `_saved`, o los recupera.
// Sin nada que recuperar no hace nada.
export function alternarDescanso(rutina, weekday) {
  const actual = diaDeRutina(rutina, weekday);
  if (actual?.exercises.length > 0) {
    return conDia(rutina, weekday, (d) => ({ ...d, _saved: d.exercises, exercises: [] }));
  }
  if (!actual?._saved?.length) return rutina;
  return conDia(rutina, weekday, ({ _saved, ...d }) => ({ ...d, exercises: _saved }));
}

// Borrador -> rutina que se guarda: sin campos internos, con el orden al día y con clave en
// TODOS los ejercicios (sin ella no se les podría unir el historial).
export function prepararParaGuardar(borrador, ahora) {
  return crearRutina({ ...sinInternos(borrador), updatedAt: ahora });
}

export function hayCambiosSinGuardar(rutina, borrador) {
  if (!borrador) return false;
  return JSON.stringify(sinInternos(borrador)) !== JSON.stringify(sinInternos(rutina));
}

function sinInternos(rutina) {
  return { ...rutina, days: rutina.days.map(({ _saved, ...d }) => d) };
}

// Pone `rutina` como la activa. Los entrenos de hoy en adelante la siguen; los de días
// anteriores no se tocan (ver sesionActiva.js).
//
// La meta semanal es, por defecto, los días que se entrena: mientras no se haya elegido otra,
// acompaña a la rutina.
export function conRutinaActiva(estado, rutina, fechaHoy, ahora) {
  const anterior = rutinaActiva(estado);
  const seguiaRutina = !anterior || estado.userSettings.weeklyGoalDays === Math.max(1, diasActivos(anterior));
  const routines = estado.routines.some((r) => r.id === rutina.id)
    ? estado.routines.map((r) => (r.id === rutina.id ? rutina : r))
    : [...estado.routines.map((r) => (r.isActive ? { ...r, isActive: false, updatedAt: ahora } : r)), rutina];
  const nuevo = sincronizarSesionesAbiertas({ ...estado, routines }, fechaHoy, ahora);
  return seguiaRutina ? conMetaSemanal(nuevo, diasActivos(rutina), semanaDeFecha(fechaHoy), ahora) : nuevo;
}
