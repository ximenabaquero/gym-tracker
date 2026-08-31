// Progresión completa de UN ejercicio a lo largo de todo el historial.
//
// A diferencia del índice general (`indexarMaxPesos`, que recorre todo para todos los
// ejercicios), esto hace una pasada filtrando por un `ejId` concreto: se usa al abrir
// el detalle de un ejercicio, bajo demanda, no en cada render de una lista.
//
// Va por id inmutable, así que la progresión sobrevive a renombrar o mover de día.

// `${semana}_${ejId}_${serie}_${tipo}` — el ejId lleva "_" dentro, de ahí la regex.
const RE_CLAVE = /^(\d{4}-\d{2}-\d{2})_(.+)_(\d+)_(peso|check)$/;

// Devuelve las semanas CON datos, de más antigua a más reciente:
//   { semanas: [{ semana, maxPeso, seriesHechas }], record, primera, ultima, totalSeries }
// `maxPeso` es null si esa semana solo tiene series marcadas sin peso anotado.
export function progresionEjercicio(registros, ejId) {
  if (!ejId) return vacia();
  const marca = `_${ejId}_`; // pre-filtro barato antes de la regex
  const porSemana = new Map();

  for (const key in registros) {
    if (!key.includes(marca)) continue;
    const m = RE_CLAVE.exec(key);
    if (!m || m[2] !== ejId) continue;
    const [, semana, , , tipo] = m;
    let s = porSemana.get(semana);
    if (!s) {
      s = { semana, maxPeso: null, seriesHechas: 0 };
      porSemana.set(semana, s);
    }
    if (tipo === "peso") {
      const n = parseFloat(registros[key]);
      if (!isNaN(n) && (s.maxPeso === null || n > s.maxPeso)) s.maxPeso = n;
    } else if (registros[key]) {
      s.seriesHechas++;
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
