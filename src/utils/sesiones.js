// SOLO PARA LEER DATOS ANTIGUOS: el documento `gym_data_v3`, derivado del historial plano. Lo
// usa migrateV1ToV2.js. El modelo actual está en esquemaV2.js.

// Modelo de sesiones (esquema v3). Lógica PURA, sin React ni localStorage.
//
// El historial "plano" (gym_registros, claves v2 `${semana}_${ejId}_${serie}_${tipo}`
// y `${semana}_${dia}_nota`) se materializa como sesiones + series con IDs
// DETERMINISTAS (no aleatorios): dos materializaciones de los mismos datos son
// profundamente iguales (ids y orden incluidos).
//
// En la Fase 1 esto es una VISTA DERIVADA de (rutina, registros): gym_registros
// sigue siendo la fuente de verdad y se re-materializa en cada carga. Para no
// reescribir el pasado al renombrar/mover un ejercicio, la materialización recibe
// el documento `previo` y CONSERVA sus snapshots históricos cuando el id coincide.
//
// Ver el modelo en el README (WorkoutSession / WorkoutSet / RoutineExercise).

import { DIAS } from "../constants/rutina.js";
import { seriesCalentamiento } from "./registros.js";
import { leerPeso } from "./peso.js";

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const LABEL_ORPHAN = "Ejercicios eliminados";

// Defaults efectivos de un ejercicio de rutina (RoutineExercise). En la Fase 1 no se
// mutan los objetos de la rutina: se derivan de `series`/`reps` cuando faltan los
// campos nuevos. restSeconds = default del useTimer; incrementKg = step de ajustarPeso.
export const DEFAULTS_EJERCICIO = { restSeconds: 90, incrementKg: 2.5 };

export function metaEjercicio(ej) {
  const series = ej?.series ?? 0;
  const reps = ej?.reps ?? null;
  return {
    targetSets: ej?.targetSets ?? series,
    repMin: ej?.repMin ?? reps,
    repMax: ej?.repMax ?? reps,
    restSeconds: ej?.restSeconds ?? DEFAULTS_EJERCICIO.restSeconds,
    incrementKg: ej?.incrementKg ?? DEFAULTS_EJERCICIO.incrementKg,
  };
}

// Documento v3 vacío (instalación fresca).
export function docV3Vacio() {
  return { sesiones: [], series: [], diagnostico: { clavesNoReconocidas: [], conflictos: [] } };
}

// Índice `ejId -> { dia, label, nombre, reps }` (primer día en orden DIAS gana) y
// detección de conflictos (mismo id en varios días).
function indexarRutina(rutina) {
  const mapa = {};
  const diasPorId = {};
  DIAS.forEach((dia) => {
    const d = rutina?.[dia];
    (d?.ejercicios || []).forEach((e) => {
      if (!e?.id) return;
      (diasPorId[e.id] || (diasPorId[e.id] = [])).push(dia);
      if (!(e.id in mapa)) {
        mapa[e.id] = {
          dia, label: d?.label ?? "", nombre: e.nombre ?? "", reps: e.reps ?? null,
          calentamiento: seriesCalentamiento(e),
        };
      }
    });
  });
  const conflictos = [];
  const idsConflicto = new Set();
  Object.keys(diasPorId).forEach((id) => {
    if (diasPorId[id].length > 1) { conflictos.push({ ejId: id, dias: diasPorId[id] }); idsConflicto.add(id); }
  });
  return { mapa, conflictos, idsConflicto };
}

const rangoDia = (d) => { const i = DIAS.indexOf(d); return i === -1 ? DIAS.length : i; };
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Convierte (rutina, registros) v2 en el modelo v3. Función PURA y determinista.
//   { sesiones: WorkoutSession[], series: WorkoutSet[], diagnostico }
// `previo` (documento v3 anterior) se usa solo para conservar snapshots históricos.
export function materializarSesiones({ rutina, registros, previo } = {}) {
  const { mapa, conflictos, idsConflicto } = indexarRutina(rutina || {});
  const entradas = Object.entries(registros || {});

  // Índices del documento previo (para preservar snapshots por id determinista).
  const previoSets = new Map();
  const previoSes = new Map();
  (previo?.series || []).forEach((s) => { if (s?.id) previoSets.set(s.id, s); });
  (previo?.sesiones || []).forEach((s) => { if (s?.id) previoSes.set(s.id, s); });

  // Parsear registros: celdas con datos (check truthy o peso) y notas por día.
  const checks = new Set();          // `${weekKey}|${ejId}|${serie}`
  const pesos = new Map();           // celda -> number|null
  const reps = new Map();            // celda -> number (solo si se anotaron)
  const rires = new Map();           // celda -> number 0-10 (solo si se anotó)
  const celdas = new Set();          // union de celdas con datos
  const notas = new Map();           // `${weekKey}|${dia}` -> valor
  const tiempos = new Map();         // `${weekKey}|${dia}` -> { inicio, fin } en ms
  const clavesNoReconocidas = [];

  for (const [key, val] of entradas) {
    const parts = key.split("_");
    if (!RE_FECHA.test(parts[0])) { clavesNoReconocidas.push({ clave: key, valor: val }); continue; }
    const weekKey = parts[0];

    // Nota: `${weekKey}_${dia}_nota`
    if (parts.length === 3 && parts[2] === "nota" && DIAS.includes(parts[1])) {
      notas.set(`${weekKey}|${parts[1]}`, val);
      continue;
    }

    // Marcas de tiempo de la sesión: `${weekKey}_${dia}_inicio|fin`
    if (parts.length === 3 && (parts[2] === "inicio" || parts[2] === "fin") && DIAS.includes(parts[1])) {
      const ms = parseInt(val, 10);
      if (Number.isFinite(ms)) {
        const k = `${weekKey}|${parts[1]}`;
        const t = tiempos.get(k) || {};
        t[parts[2]] = ms;
        tiempos.set(k, t);
      }
      continue;
    }

    // Check/peso: `${weekKey}_${ejId...}_${serie}_${tipo}` (ejId contiene un `_`).
    const tipo = parts[parts.length - 1];
    const serie = parts[parts.length - 2];
    if (parts.length < 4 || (tipo !== "check" && tipo !== "peso" && tipo !== "reps" && tipo !== "rir") || !/^\d+$/.test(serie)) {
      clavesNoReconocidas.push({ clave: key, valor: val });
      continue;
    }
    const ejId = parts.slice(1, parts.length - 2).join("_");
    const celda = `${weekKey}|${ejId}|${serie}`;
    if (tipo === "check") {
      if (val === true || val === "true") { checks.add(celda); celdas.add(celda); }
    } else if (tipo === "reps") {
      const r = parseInt(val, 10);
      if (Number.isFinite(r) && r > 0) { reps.set(celda, r); celdas.add(celda); }
    } else if (tipo === "rir") {
      const r = parseInt(val, 10);
      if (Number.isFinite(r) && r >= 0 && r <= 10) { rires.set(celda, r); celdas.add(celda); }
    } else {
      const p = leerPeso(val);
      pesos.set(celda, isNaN(p) ? null : p);
      celdas.add(celda);
    }
  }

  // Construir series (WorkoutSet) y la metadata de cada sesión.
  const series = [];
  const sesionMeta = new Map();       // sessionId -> { weekKey, routineDayId, routineDayLabel }
  const notasPorSesion = new Map();   // sessionId -> texto
  let orfanadas = 0;
  let incompletas = 0;

  function registrarSesion(sessionId, weekKey, routineDayId, routineDayLabel) {
    if (!sesionMeta.has(sessionId)) sesionMeta.set(sessionId, { weekKey, routineDayId, routineDayLabel });
  }

  for (const celda of celdas) {
    const [weekKey, ejId, serieStr] = celda.split("|");
    const setNumber = Number(serieStr);
    const setId = `set_legacy_${weekKey}_${ejId}_${setNumber}`;
    const prev = previoSets.get(setId);

    const isOrphan = !(ejId in mapa);
    const completed = checks.has(celda);
    const weightKg = pesos.has(celda) ? pesos.get(celda) : null;
    if (!completed) incompletas++;
    if (isOrphan) orfanadas++;

    // Snapshots actuales (o vacío/huérfano); luego se preservan desde `previo`.
    let sessionId, sesDia, sesLabel, exerciseNameSnapshot, targetRepsSnapshot;
    if (isOrphan) {
      sessionId = `ses_legacy_${weekKey}_orphan`;
      sesDia = null;
      sesLabel = LABEL_ORPHAN;
      exerciseNameSnapshot = prev?.exerciseNameSnapshot ?? "";
      targetRepsSnapshot = prev?.targetRepsSnapshot ?? null;
    } else {
      const meta = mapa[ejId];
      sessionId = `ses_legacy_${weekKey}_${meta.dia}`;
      sesDia = meta.dia;
      sesLabel = meta.label;
      exerciseNameSnapshot = meta.nombre;
      targetRepsSnapshot = meta.reps ?? null;
    }
    if (prev) {
      if (prev.sessionId) sessionId = prev.sessionId;
      if ("exerciseNameSnapshot" in prev) exerciseNameSnapshot = prev.exerciseNameSnapshot;
      if ("targetRepsSnapshot" in prev) targetRepsSnapshot = prev.targetRepsSnapshot;
    }

    // Metadata de la sesión: la del documento previo manda (día/label históricos).
    const prevSes = previoSes.get(sessionId);
    registrarSesion(
      sessionId,
      weekKey,
      prevSes ? (prevSes.routineDayId ?? null) : sesDia,
      prevSes ? (prevSes.routineDayLabel ?? "") : sesLabel
    );

    const set = {
      id: setId,
      sessionId,
      routineExerciseId: ejId,
      exerciseNameSnapshot,
      setNumber,
      weightKg,
      // Reps REALES si se anotaron. Sin anotar se queda en null a propósito: v2 nunca
      // las guardó y rellenarlas con el objetivo sería inventar datos (por eso existe
      // volumenEstimadoLegado). `targetRepsSnapshot` guarda aparte lo que tocaba.
      reps: reps.has(celda) ? reps.get(celda) : null,
      repsSource: reps.has(celda) ? "manual" : null,
      targetRepsSnapshot,
      rir: rires.has(celda) ? rires.get(celda) : null,
      type: !isOrphan && setNumber < (mapa[ejId]?.calentamiento || 0) ? "warmup" : "working",
      completed,
      completedAt: null,
      orphaned: isOrphan,
      legacy: true,
    };
    if (idsConflicto.has(ejId)) set.conflicto = true;
    series.push(set);
  }

  // Notas -> sesión de su día (crea la sesión aunque no tenga series).
  for (const [k, texto] of notas) {
    const [weekKey, dia] = k.split("|");
    const sessionId = `ses_legacy_${weekKey}_${dia}`;
    const prevSes = previoSes.get(sessionId);
    registrarSesion(
      sessionId,
      weekKey,
      prevSes ? (prevSes.routineDayId ?? dia) : dia,
      prevSes ? (prevSes.routineDayLabel ?? "") : (rutina?.[dia]?.label ?? "")
    );
    notasPorSesion.set(sessionId, texto);
  }

  // Construir sesiones.
  const sesiones = [];
  for (const [sessionId, m] of sesionMeta) {
    sesiones.push({
      id: sessionId,
      routineDayId: m.routineDayId,
      routineDayLabel: m.routineDayLabel,
      weekKey: m.weekKey,
      startedAt: marcaISO(tiempos, m, "inicio"),
      finishedAt: marcaISO(tiempos, m, "fin"),
      status: "completed",
      notes: notasPorSesion.get(sessionId) ?? "",
      legacy: true,
    });
  }

  // Orden determinista.
  sesiones.sort((a, b) => {
    if (a.weekKey !== b.weekKey) return cmpStr(a.weekKey, b.weekKey);
    const r = rangoDia(a.routineDayId) - rangoDia(b.routineDayId);
    if (r !== 0) return r;
    return cmpStr(a.id, b.id);
  });
  series.sort((a, b) => {
    if (a.sessionId !== b.sessionId) return cmpStr(a.sessionId, b.sessionId);
    if (a.routineExerciseId !== b.routineExerciseId) return cmpStr(a.routineExerciseId, b.routineExerciseId);
    return a.setNumber - b.setNumber;
  });
  clavesNoReconocidas.sort((a, b) => cmpStr(a.clave, b.clave));
  conflictos.sort((a, b) => cmpStr(a.ejId, b.ejId));

  return {
    sesiones,
    series,
    diagnostico: { clavesNoReconocidas, conflictos, orfanadas, incompletas },
  };
}

// Las marcas de tiempo se guardan en epoch ms y se emiten en ISO, que es más
// legible si alguien abre el documento a mano.
function marcaISO(tiempos, meta, extremo) {
  if (!meta.routineDayId) return null;
  const ms = tiempos.get(`${meta.weekKey}|${meta.routineDayId}`)?.[extremo];
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

// Volumen ESTIMADO de datos legados: usa targetRepsSnapshot (repeticiones OBJETIVO),
// no reps reales (v2 nunca las registró). Marcado como estimado a propósito; no
// mezclar con métricas de datos reales.
export function volumenEstimadoLegado(series) {
  let vol = 0;
  for (const s of series || []) {
    if (s.type === "warmup") continue; // el calentamiento no es volumen de trabajo
    if (s.completed && s.weightKg != null && s.targetRepsSnapshot != null) {
      vol += s.weightKg * s.targetRepsSnapshot;
    }
  }
  return vol;
}

// --- Selectores sobre el documento gym_data_v3 = { sesiones, series, diagnostico } ---
export function sesionesDeSemana(data, weekKey) {
  return (data?.sesiones || []).filter((s) => s.weekKey === weekKey);
}

export function setsDeSesion(data, sessionId) {
  return (data?.series || []).filter((st) => st.sessionId === sessionId);
}
