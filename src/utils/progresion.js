// Progresión completa de UN ejercicio a lo largo de todo el historial.
//
// A diferencia del índice general (`indiceMaxPesos`, que recorre todo para todos los
// ejercicios), esto hace una pasada filtrando por un `exerciseKey` concreto: se usa al abrir
// el detalle de un ejercicio, bajo demanda, no en cada render de una lista.
//
// Va por clave estable, así que la progresión sobrevive a renombrar o mover de día.

import { vivos } from "./esquemaV2.js";

// Devuelve las semanas CON datos, de más antigua a más reciente:
//   { semanas: [{ semana, maxPeso, seriesHechas }], record, primera, ultima, totalSeries }
// `maxPeso` es null si esa semana solo tiene series marcadas sin peso anotado.
export function progresionEjercicio(estado, exerciseKey) {
  if (!exerciseKey) return vacia();
  const porSemana = new Map();

  for (const sesion of vivos(estado.sessions)) {
    for (const ej of vivos(sesion.exercises)) {
      if (ej.exerciseKey !== exerciseKey) continue;
      let s = porSemana.get(sesion.weekKey);
      if (!s) {
        s = { semana: sesion.weekKey, maxPeso: null, seriesHechas: 0 };
        porSemana.set(sesion.weekKey, s);
      }
      for (const { weight, completed } of vivos(ej.sets)) {
        if (weight !== null && (s.maxPeso === null || weight > s.maxPeso)) s.maxPeso = weight;
        if (completed) s.seriesHechas++;
      }
    }
  }

  const semanas = [...porSemana.values()]
    .filter((s) => s.maxPeso !== null || s.seriesHechas > 0)
    .sort((a, b) => (a.semana < b.semana ? -1 : 1));

  if (!semanas.length) return vacia();

  // Récord: mejor peso; ante empate, la primera vez que se consiguió.
  let record = null;
  for (const s of semanas) {
    if (s.maxPeso === null) continue;
    if (!record || s.maxPeso > record.peso) record = { peso: s.maxPeso, semana: s.semana };
  }

  return {
    semanas,
    record,
    primera: semanas[0].semana,
    ultima: semanas[semanas.length - 1].semana,
    totalSeries: semanas.reduce((acc, s) => acc + s.seriesHechas, 0),
  };
}

function vacia() {
  return { semanas: [], record: null, primera: null, ultima: null, totalSeries: 0 };
}

// Variación de peso de cada semana respecto a la anterior CON peso anotado.
// Devuelve un mapa `{ semana: delta }`; las semanas sin referencia previa no salen.
export function deltasDePeso(semanas) {
  const deltas = {};
  let previo = null;
  for (const s of semanas) {
    if (s.maxPeso === null) continue;
    if (previo !== null && s.maxPeso !== previo) deltas[s.semana] = s.maxPeso - previo;
    previo = s.maxPeso;
  }
  return deltas;
}
