// Récords personales (PR): el mejor peso registrado en cada ejercicio.
//
// Se apoya en `indiceMaxPesos` del almacén (`{semana → {exerciseKey → maxPeso}}`), el mismo
// que usa el historial, para que el "65 kg max" de una sparkline y el récord de esa
// misma barra NUNCA se contradigan. Eso implica contar cualquier serie con peso
// anotado, esté marcada o no — es el criterio que la app ya venía mostrando.
//
// El récord va por `exerciseKey` (aquí `ejId`), que no cambia, así que renombrar un ejercicio o moverlo de
// día conserva su récord, igual que el resto del historial.

// Mejor peso de cada ejercicio en TODO el historial.
// Devuelve `{ [ejId]: { peso, semana } }`; ante un empate gana la semana más antigua
// (la primera vez que se consiguió, que es cuando de verdad fue un récord).
export function recordsHistoricos(indice) {
  const mejor = {};
  for (const semana of Object.keys(indice)) {
    for (const [ejId, peso] of Object.entries(indice[semana])) {
      const actual = mejor[ejId];
      if (!actual || peso > actual.peso || (peso === actual.peso && semana < actual.semana)) {
        mejor[ejId] = { peso, semana };
      }
    }
  }
  return mejor;
}

// Mejor peso de cada ejercicio ANTES de `semana` (sin incluirla): `{ [ejId]: peso }`.
// Es la marca a batir. Excluir la semana en curso es lo que permite que, al navegar a
// una semana pasada, el PR se juzgue con lo que se sabía entonces y no con el futuro.
export function recordsAntesDe(indice, semana) {
  const mejor = {};
  for (const s of Object.keys(indice)) {
    if (s >= semana) continue;
    for (const [ejId, peso] of Object.entries(indice[s])) {
      if (mejor[ejId] === undefined || peso > mejor[ejId]) mejor[ejId] = peso;
    }
  }
  return mejor;
}

// ¿La semana `semana` batió el récord de `ejId`? Devuelve null si no, o
// `{ peso, anterior }` si sí. `anterior` es null la primera vez que se registra
// el ejercicio: eso NO cuenta como récord (no había nada que batir).
export function recordDeLaSemana(indice, semana, ejId, previos) {
  const peso = indice[semana]?.[ejId];
  if (peso === undefined) return null;
  const anterior = previos[ejId];
  if (anterior === undefined || peso <= anterior) return null;
  return { peso, anterior };
}

// Todos los récords conseguidos en `semana`: `[{ ejId, peso, anterior }]`.
// Se usa en el resumen que se comparte.
export function recordsDeLaSemana(indice, semana) {
  const previos = recordsAntesDe(indice, semana);
  const deEstaSemana = indice[semana] || {};
  const salida = [];
  for (const [ejId, peso] of Object.entries(deEstaSemana)) {
    const anterior = previos[ejId];
    if (anterior !== undefined && peso > anterior) salida.push({ ejId, peso, anterior });
  }
  return salida;
}
