// Solo para pruebas: construir estados v2 con poco texto.
import { normalizarEstado, rutinaDesdeMapa, estadoInicial, diaDeRutina } from "./esquemaV2.js";
import { fechaDeDia } from "./fecha.js";
import * as almacen from "./almacen.js";

export const AHORA = "2026-07-14T18:00:00.000Z";

// Pone id a los ejercicios de una plantilla, como hacía la app en el formato anterior.
export function asignarIds(mapa) {
  const copia = structuredClone(mapa);
  let n = 0;
  for (const dia of Object.values(copia)) for (const e of dia.ejercicios) e.id ??= `ej_t${n++}`;
  return copia;
}

export const rutinaDe = (mapa) => rutinaDesdeMapa(asignarIds(mapa));
export const estadoDe = (mapa = {}) => normalizarEstado(estadoInicial(asignarIds(mapa)));

// Contexto de una edición. Por defecto, entrenando ese mismo día.
export function ctxDe(semana, dia, extra = {}) {
  return { semana, dia, fechaHoy: fechaDeDia(semana, dia), ahora: AHORA, enVivo: true, ...extra };
}

// Estado con pesos anotados: `{ [semana]: { [clave]: [peso por serie] } }`. `hechas: true`
// además marca esas series.
export function estadoConPesos(mapa, { hechas = false, rutina } = {}) {
  const claves = [...new Set(Object.values(mapa).flatMap((s) => Object.keys(s)))];
  const series = Math.max(1, ...Object.values(mapa).flatMap((s) => Object.values(s).map((p) => p.length)));
  let e = estadoDe(rutina ?? {
    MARTES: { label: "Día", color: "#f00", ejercicios: claves.map((id) => ({ id, nombre: id, series, reps: 10 })) },
  });
  for (const [semana, ejercicios] of Object.entries(mapa)) {
    for (const [clave, pesos] of Object.entries(ejercicios)) {
      const dia = e.routines[0].days.find((d) => d.exercises.some((x) => x.exerciseKey === clave)).weekday;
      pesos.forEach((p, i) => {
        if (p != null) e = almacen.conPeso(e, ctxDe(semana, dia), clave, i, String(p));
        if (p != null && hechas) e = almacen.conSeriesMarcadasHasta(e, ctxDe(semana, dia), clave, i);
      });
    }
  }
  return e;
}

export const ejercicioDe = (rutina, dia, i = 0) => diaDeRutina(rutina, dia).exercises[i];
