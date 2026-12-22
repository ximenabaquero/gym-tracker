// SOLO PARA LEER DATOS ANTIGUOS (`gym_data_v3`). El formato actual está en compactoV2.js.

// Serialización compacta del documento de sesiones (`gym_data_v3` en localStorage).
//
// POR QUÉ: el modelo de sesiones ocupa ~5,5× lo que el historial plano, y la app guarda
// los dos a la vez. Con dos años de entrenamientos eso son ~5,8 MB contra una cuota de
// localStorage de ~5 MB: se pasa. Casi todo el peso es redundancia, no datos —
//   · `exerciseNameSnapshot` repetido en CADA serie del mismo ejercicio,
//   · `id`, que es determinista por construcción,
//   · campos que en los datos heredados son siempre null o el valor por defecto.
//
// QUÉ NO CAMBIA: el modelo en memoria. `materializarSesiones` sigue devolviendo objetos
// completos y todo el que los consume los ve igual. Esto solo cambia los bytes que se
// escriben, y `expandirDoc(comprimirDoc(doc))` devuelve exactamente el mismo documento.
//
// Las SESIONES se guardan tal cual: son pocas (una por día entrenado) y no compensan el
// riesgo. Todo el peso está en las SERIES, que son miles.

export const VERSION_FORMATO = 4;

// [campo, claveCorta, valorPorDefecto] — si el valor coincide con el default, se omite.
const CAMPOS = [
  ["weightKg", "w", null],
  ["reps", "r", null],
  ["repsSource", "rs", null],
  ["targetRepsSnapshot", "t", null],
  ["rir", "ir", null],
  ["type", "y", "working"],
  ["completed", "c", false],
  ["completedAt", "ca", null],
  ["orphaned", "o", false],
  ["legacy", "g", false],
];

// Campos que se tratan aparte (referencias a diccionario, o derivados).
const APARTE = new Set(["id", "sessionId", "routineExerciseId", "exerciseNameSnapshot", "setNumber"]);
const CONOCIDOS = new Set([...APARTE, ...CAMPOS.map(([c]) => c)]);

// Id determinista que `materializarSesiones` genera para las series heredadas.
const idCanonico = (weekKey, ejId, setNumber) => `set_legacy_${weekKey}_${ejId}_${setNumber}`;

export function esCompacto(obj) {
  return !!obj && typeof obj === "object" && obj.v === VERSION_FORMATO;
}

// Índice estable en un array + diccionario (mantiene el orden de aparición).
// El Map se indexa por el VALOR crudo, no por su versión en texto: un ejercicio que se
// llamara literalmente "null" colisionaría con el nulo al convertirlo a string.
function internar(dic, indice, valor) {
  if (valor === undefined) return undefined;
  let i = indice.get(valor);
  if (i === undefined) {
    i = dic.length;
    dic.push(valor);
    indice.set(valor, i);
  }
  return i;
}

export function comprimirDoc(doc) {
  const sesiones = doc?.sesiones || [];
  const series = doc?.series || [];

  // Las sesiones se referencian por posición; ya van en un orden determinista.
  const posSesion = new Map();
  sesiones.forEach((s, i) => posSesion.set(s.id, i));

  const ejercicios = [], iEjercicios = new Map();
  const nombres = [], iNombres = new Map();

  const setsCompactos = series.map((set) => {
    const out = {};
    const sIdx = posSesion.get(set.sessionId);
    // Si la sesión no está en el documento (no debería), se guarda el id literal.
    if (sIdx === undefined) out.S = set.sessionId; else out.s = sIdx;
    out.e = internar(ejercicios, iEjercicios, set.routineExerciseId);
    out.m = internar(nombres, iNombres, set.exerciseNameSnapshot);
    out.n = set.setNumber;

    // El id solo se guarda si NO es el canónico. Se comprueba de verdad en vez de
    // darlo por hecho: así un documento raro nunca pierde su id.
    const weekKey = sIdx === undefined ? undefined : sesiones[sIdx]?.weekKey;
    const canonico = weekKey === undefined
      ? undefined
      : idCanonico(weekKey, set.routineExerciseId, set.setNumber);
    if (set.id !== canonico) out.i = set.id;

    for (const [campo, corta, porDefecto] of CAMPOS) {
      if (!(campo in set)) continue;
      const v = set[campo];
      if (v === porDefecto) continue;
      out[corta] = v;
    }

    // Cualquier campo que no conozcamos viaja tal cual: que una versión futura añada
    // algo no debe hacer que esta lo tire por el camino.
    let extra;
    for (const k in set) {
      if (CONOCIDOS.has(k)) continue;
      (extra || (extra = {}))[k] = set[k];
    }
    if (extra) out.z = extra;

    return out;
  });

  return {
    v: VERSION_FORMATO,
    ses: sesiones,
    ej: ejercicios,
    nom: nombres,
    set: setsCompactos,
    diag: doc?.diagnostico ?? { clavesNoReconocidas: [], conflictos: [] },
  };
}

export function expandirDoc(compacto) {
  if (!esCompacto(compacto)) return compacto; // formato antiguo: se devuelve tal cual
  const sesiones = compacto.ses || [];
  const ejercicios = compacto.ej || [];
  const nombres = compacto.nom || [];

  const series = (compacto.set || []).map((c) => {
    const sesion = c.s === undefined ? undefined : sesiones[c.s];
    const sessionId = c.S !== undefined ? c.S : sesion?.id;
    const routineExerciseId = ejercicios[c.e];
    const setNumber = c.n;

    const set = {
      id: "i" in c
        ? c.i
        : idCanonico(sesion?.weekKey, routineExerciseId, setNumber),
      sessionId,
      routineExerciseId,
      exerciseNameSnapshot: nombres[c.m],
      setNumber,
    };
    for (const [campo, corta, porDefecto] of CAMPOS) {
      set[campo] = corta in c ? c[corta] : porDefecto;
    }
    if (c.z) Object.assign(set, c.z);
    return set;
  });

  return { sesiones, series, diagnostico: compacto.diag ?? { clavesNoReconocidas: [], conflictos: [] } };
}

// Lee el documento venga en el formato que venga (compacto o el verboso anterior).
export function leerDoc(obj) {
  return esCompacto(obj) ? expandirDoc(obj) : obj;
}
