// EL CONTRATO DE DATOS (`schemaVersion: 2`). Un solo estado con todo el entrenamiento:
//
//   { schemaVersion, userSettings, routines: [Routine], sessions: [WorkoutSession] }
//
// - `Routine` es la plantilla VIVA: lo que toca hacer. Se edita cuando se quiera.
// - `WorkoutSession` es la FOTO de un entrenamiento. Lleva copiados los nombres, las series
//   y las repeticiones que tocaban ese día, así que editar la rutina no la cambia.
// - Lo que une a las dos es `exerciseKey` (`ej_…`), nunca el nombre ni la posición.
//
// Está pensado para sincronizar más adelante: UUID generados en el cliente, `updatedAt` en
// cada fila y borrado lógico con `deletedAt`. Nada se borra de verdad, se marca.
//
// Lógica pura: ni React ni localStorage.

import { DIAS } from "../constants/rutina.js";
import { nuevoId, nuevoUUID, uuidDe } from "./id.js";
import { leerPeso } from "./peso.js";
import { esFecha, semanaDeFecha } from "./fecha.js";

export const SCHEMA_VERSION = 2;
export const LABEL_DESCANSO = "Descanso 🛌";
export const COLOR_DESCANSO = "#A0A0B0";
// Fecha de lo que no se sabe cuándo se cambió: cualquier edición real es posterior y le gana.
export const SIN_FECHA = "1970-01-01T00:00:00.000Z";

const ESTADOS = ["in_progress", "completed", "abandoned"];
const TIPOS_SERIE = ["working", "warmup", "dropset"];

// Se reconoce por la FORMA, no por el número: las copias antiguas llevan `schemaVersion` 1 a
// 4 con otro contenido, así que un 2 a secas no distingue este esquema del viejo.
export function esEstadoV2(obj) {
  return !!obj && typeof obj === "object" && Array.isArray(obj.routines) && Array.isArray(obj.sessions);
}

// ---------------------------------------------------------------- valores sueltos

const texto = (v, porDefecto = "") => (typeof v === "string" ? v : porDefecto);
const textoONull = (v) => (typeof v === "string" && v ? v : null);
const lista = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

export function numeroONull(v) {
  const n = typeof v === "number" ? v : leerPeso(v); // "62,5" -> 62.5
  return Number.isFinite(n) ? n : null;
}

// Repeticiones: entero positivo, o null ("las que tocaban").
export function repsONull(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// RIR: 0 a 10. El 0 es válido y significativo (llegaste al fallo).
export function rirONull(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
}

const enteroPositivo = (v, porDefecto) => (Number.isFinite(+v) && +v >= 1 ? Math.floor(+v) : porDefecto);
const enteroNoNegativo = (v) => (Number.isFinite(parseInt(v, 10)) ? Math.max(0, parseInt(v, 10)) : 0);

// ---------------------------------------------------------------- rutina

export function crearEjercicioRutina(d = {}) {
  return {
    ...d,
    id: textoONull(d.id) ?? nuevoUUID(),
    exerciseKey: textoONull(d.exerciseKey) ?? nuevoId(),
    libraryId: textoONull(d.libraryId),
    name: texto(d.name),
    order: Number.isInteger(d.order) ? d.order : 0,
    targetSets: enteroPositivo(d.targetSets, 3),
    targetReps: enteroPositivo(d.targetReps, 12),
    warmupSets: enteroNoNegativo(d.warmupSets), // las PRIMERAS n series son calentamiento
    restSeconds: numeroONull(d.restSeconds), // null = el de los ajustes
    weightStep: numeroONull(d.weightStep), // null = el de los ajustes
    supersetGroupId: textoONull(d.supersetGroupId),
  };
}

// Los 7 días siempre presentes y en orden. `uuid(texto)` da el id de lo que no lo traiga.
function crearDias(dias, uuid) {
  const porDia = new Map();
  for (const d of lista(dias)) if (DIAS.includes(d.weekday) && !porDia.has(d.weekday)) porDia.set(d.weekday, d);
  return DIAS.map((weekday) => {
    const d = porDia.get(weekday) ?? {};
    const usadas = new Set();
    const ejercicios = lista(d.exercises).filter((e) => typeof e.name === "string");
    return {
      ...d,
      id: textoONull(d.id) ?? uuid(`dia|${weekday}`),
      weekday,
      label: texto(d.label, LABEL_DESCANSO),
      color: texto(d.color, COLOR_DESCANSO),
      exercises: ejercicios.map((e, order) => {
        // Dos ejercicios del mismo día con la misma clave marcarían las mismas series.
        let exerciseKey = textoONull(e.exerciseKey) ?? `ej_${uuid(`ej|${weekday}|${e.name}|${order}`).slice(0, 8)}`;
        while (usadas.has(exerciseKey)) exerciseKey += "_2";
        usadas.add(exerciseKey);
        return crearEjercicioRutina({
          ...e, exerciseKey, order, id: textoONull(e.id) ?? uuid(`ejr|${weekday}|${exerciseKey}`),
        });
      }),
    };
  });
}

export function crearRutina(d = {}, uuid = () => nuevoUUID()) {
  return {
    ...d,
    id: textoONull(d.id) ?? uuid("rutina"),
    name: texto(d.name, "Mi rutina"),
    isActive: d.isActive !== false,
    days: crearDias(d.days, uuid),
    updatedAt: texto(d.updatedAt, SIN_FECHA),
    deletedAt: textoONull(d.deletedAt),
  };
}

// Desde el mapa por día en el que están escritas las plantillas, y en el que se guardaba la
// rutina antes: `{ LUNES: { label, color, ejercicios: [{ id?, nombre, series, reps… }] } }`.
export function rutinaDesdeMapa(mapa, { uuid, ...resto } = {}) {
  const days = DIAS.map((weekday) => {
    const d = mapa?.[weekday];
    return {
      weekday,
      label: d?.label,
      color: d?.color,
      exercises: lista(d?.ejercicios).map((e) => ({
        exerciseKey: e.id, libraryId: e.catalogoId, name: e.nombre,
        targetSets: e.series, targetReps: e.reps, warmupSets: e.calentamiento,
      })),
    };
  });
  return crearRutina({ ...resto, days }, uuid);
}

export function rutinaActiva(estado) {
  return estado.routines.find((r) => r.isActive && !r.deletedAt) ?? null;
}

export function diaDeRutina(rutina, weekday) {
  return rutina?.days.find((d) => d.weekday === weekday) ?? null;
}

// Copia de la rutina con un día cambiado. `cambiar` recibe el día y devuelve el nuevo.
export function conDia(rutina, weekday, cambiar) {
  return { ...rutina, days: rutina.days.map((d) => (d.weekday === weekday ? cambiar(d) : d)) };
}

export function diasActivos(rutina) {
  return (rutina?.days ?? []).filter((d) => d.exercises.length > 0).length;
}

// Cuántas series iniciales son de calentamiento. Vale para la rutina y para la vista de Hoy.
export function seriesCalentamiento(ej) {
  const n = parseInt(ej?.warmupSets, 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, ej?.targetSets ?? 0);
}

// ---------------------------------------------------------------- sesiones

export function crearSerie(d = {}) {
  return {
    ...d,
    id: textoONull(d.id) ?? nuevoUUID(),
    setIndex: Number.isInteger(d.setIndex) ? d.setIndex : 0,
    setType: TIPOS_SERIE.includes(d.setType) ? d.setType : "working",
    weight: numeroONull(d.weight),
    reps: repsONull(d.reps), // null = hizo las que tocaban (`targetReps`)
    targetReps: repsONull(d.targetReps),
    rir: d.rir === null || d.rir === undefined ? null : rirONull(d.rir),
    completed: d.completed === true,
    completedAt: textoONull(d.completedAt), // null = no se sabe cuándo
    updatedAt: texto(d.updatedAt, SIN_FECHA),
    deletedAt: textoONull(d.deletedAt),
  };
}

export function crearEjercicioSesion(d = {}) {
  return {
    ...d,
    id: textoONull(d.id) ?? nuevoUUID(),
    exerciseKey: texto(d.exerciseKey),
    libraryId: textoONull(d.libraryId),
    nameSnapshot: texto(d.nameSnapshot),
    order: Number.isInteger(d.order) ? d.order : 0,
    supersetGroupId: textoONull(d.supersetGroupId),
    notes: texto(d.notes),
    sets: lista(d.sets).map(crearSerie),
    updatedAt: texto(d.updatedAt, SIN_FECHA),
    deletedAt: textoONull(d.deletedAt),
  };
}

export function crearSesion(d = {}) {
  const workoutDate = esFecha(d.workoutDate) ? d.workoutDate : esFecha(d.weekKey) ? d.weekKey : SIN_FECHA.slice(0, 10);
  return {
    ...d,
    id: textoONull(d.id) ?? nuevoUUID(),
    routineId: textoONull(d.routineId),
    routineDayId: textoONull(d.routineDayId),
    weekday: DIAS.includes(d.weekday) ? d.weekday : null, // null = ejercicios que ya no tienen día
    color: textoONull(d.color),
    dayNameSnapshot: texto(d.dayNameSnapshot),
    workoutDate, // se fija al empezar: cruzar la medianoche no la cambia
    weekKey: semanaDeFecha(workoutDate), // siempre derivado
    startedAt: textoONull(d.startedAt), // null = se rellenó después, no se sabe
    completedAt: textoONull(d.completedAt),
    lastSetAt: textoONull(d.lastSetAt), // última serie marcada entrenando
    status: ESTADOS.includes(d.status) ? d.status : "abandoned",
    notes: texto(d.notes),
    exercises: lista(d.exercises).map(crearEjercicioSesion),
    updatedAt: texto(d.updatedAt, SIN_FECHA),
    deletedAt: textoONull(d.deletedAt),
  };
}

export const vivos = (filas) => filas.filter((f) => !f.deletedAt);

// ---------------------------------------------------------------- ajustes

export function crearAjustes(d = {}, metaPorDefecto = 1) {
  const weeklyGoalDays = Math.min(7, enteroPositivo(d.weeklyGoalDays, Math.max(1, metaPorDefecto)));
  // Con qué meta se juzga cada semana. Sin esto, subirla rompería rachas ya conseguidas.
  const historial = lista(d.weeklyGoalHistory)
    .filter((h) => (h.fromWeek === null || esFecha(h.fromWeek)) && Number.isFinite(+h.days))
    .map((h) => ({ fromWeek: h.fromWeek, days: Math.min(7, enteroPositivo(h.days, 1)) }));
  return {
    ...d,
    schemaVersion: SCHEMA_VERSION,
    weeklyGoalDays,
    weeklyGoalHistory: historial.length ? historial : [{ fromWeek: null, days: weeklyGoalDays }],
    defaultRestSeconds: enteroPositivo(d.defaultRestSeconds, 90),
    defaultWeightStep: numeroONull(d.defaultWeightStep) > 0 ? numeroONull(d.defaultWeightStep) : 2.5,
    unit: d.unit === "lb" ? "lb" : "kg",
    updatedAt: texto(d.updatedAt, SIN_FECHA),
  };
}

// ---------------------------------------------------------------- estado completo

// Deja un estado v2 con la forma que la app da por hecha: todos los campos, con su tipo, y
// una rutina activa con sus 7 días. No descarta datos, rellena huecos. Es idempotente.
export function normalizarEstado(obj) {
  const routines = lista(obj.routines).map((r, i) => crearRutina(r, (t) => uuidDe(`${r.id ?? i}|${t}`)));
  if (!routines.some((r) => r.isActive && !r.deletedAt)) {
    routines.push(crearRutina({}, (t) => uuidDe(`rutina vacía|${t}`)));
  }
  const estado = {
    schemaVersion: SCHEMA_VERSION,
    routines,
    sessions: lista(obj.sessions).map(crearSesion),
  };
  return { ...estado, userSettings: crearAjustes(obj.userSettings ?? {}, diasActivos(rutinaActiva(estado))) };
}

// Instalación nueva a partir de un mapa de plantilla. Va SIN_FECHA: nadie la ha elegido aún, y
// al sincronizar un teléfono nuevo no debe ganarle a los datos de verdad.
export function estadoInicial(mapa) {
  const rutina = rutinaDesdeMapa(mapa);
  return {
    schemaVersion: SCHEMA_VERSION,
    userSettings: crearAjustes({}, diasActivos(rutina)),
    routines: [rutina],
    sessions: [],
  };
}
