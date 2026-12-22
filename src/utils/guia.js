// Guía del día: cruza los ejercicios de la rutina con el catálogo (GIF + pasos).

import { seriesCalentamiento } from "./esquemaV2.js";

// `[{ ej, item, conGuia }]` en el orden de la rutina.
// - `item`: la entrada del catálogo, o null si no está vinculado, si su vínculo ya no
//   existe o si el catálogo aún no ha cargado (`lista` null).
// - `conGuia`: si se puede abrir su detalle. Sin catálogo cargado se confía en el vínculo:
//   el propio detalle ya enseña la carga o el error.
export function guiaDelDia(ejercicios, lista) {
  return (ejercicios || []).map((ej) => {
    const item = (ej.libraryId && lista?.find((x) => x.id === ej.libraryId)) || null;
    return { ej, item, conGuia: lista ? !!item : !!ej.libraryId };
  });
}

// Ejercicios con guía antes y después de `exerciseKey`, para pasar de uno a otro sin volver a la
// lista. null si no tiene guía.
export function vecinosDeGuia(guia, exerciseKey) {
  const conGuia = guia.filter((g) => g.conGuia);
  const i = conGuia.findIndex((g) => g.ej.exerciseKey === exerciseKey);
  if (i === -1) return null;
  return {
    posicion: i + 1,
    total: conGuia.length,
    anterior: conGuia[i - 1]?.ej.exerciseKey ?? null,
    siguiente: conGuia[i + 1]?.ej.exerciseKey ?? null,
  };
}

// "3 × 8 reps + 1 cal." — las series de trabajo, con el calentamiento aparte.
export function resumenSeries(ej) {
  const cal = seriesCalentamiento(ej);
  return `${ej.targetSets - cal} × ${ej.targetReps} reps${cal > 0 ? ` + ${cal} cal.` : ""}`;
}
