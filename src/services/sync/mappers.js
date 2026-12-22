// Conversión entre el modelo v2 del cliente (anidado, camelCase) y las filas de Supabase
// (planas, snake_case). Funciones puras. El esquema está en supabase/migrations/.
//
// Tres significados que no se pueden perder por el camino:
//   reps: null  → "hizo las que tocaban" (targetReps). No es 0.
//   rir: 0      → llegó al fallo. No es null.
//   weight      → kg y numérico. Postgres puede devolver `numeric` como texto ("62.50").

export const SCHEMA_VERSION = 2;

// Fecha de los datos migrados cuya edición real se desconoce: pierde contra cualquier otra.
export const EPOCH = "1970-01-01T00:00:00.000Z";

// En orden de claves foráneas: el padre siempre se sube antes que el hijo. `key` identifica
// la fila dentro de una cuenta; en el servidor la clave es (user_id, id).
export const TABLES = [
  { entity: "userSettings", table: "gym_user_settings", key: "user_id" },
  { entity: "routine", table: "gym_routines", key: "id" },
  { entity: "session", table: "gym_workout_sessions", key: "id", parent: { table: "gym_routines", column: "routine_id" } },
  { entity: "exercise", table: "gym_session_exercises", key: "id", parent: { table: "gym_workout_sessions", column: "session_id" } },
  { entity: "set", table: "gym_workout_sets", key: "id", parent: { table: "gym_session_exercises", column: "session_exercise_id" } },
];

// --- Valores ---

const vacio = (v) => v === null || v === undefined || v === "";

// Redondea a los decimales de la columna igual que Postgres (medio hacia arriba, en
// decimal). `Math.round(x * 100) / 100` falla con valores como 1.005.
function numero(v, decimales) {
  if (vacio(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  if (decimales === undefined) return n;
  const redondeado = Number(`${Math.round(Number(`${n}e${decimales}`))}e-${decimales}`);
  return Number.isFinite(redondeado) ? redondeado : Number(n.toFixed(decimales));
}

// Instante en milisegundos, o null si falta o no se entiende.
export function toMillis(v) {
  if (vacio(v)) return null;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : t;
}

// Postgres devuelve "2026-12-22T10:00:00+00:00"; el cliente usa "2026-12-22T10:00:00.000Z".
function iso(v) {
  const t = toMillis(v);
  return t === null ? null : new Date(t).toISOString();
}

const texto = (v) => v ?? null;

// --- Cliente → fila ---
// Cada fila lleva SIEMPRE todas sus columnas: en un upsert por lotes, PostgREST exige que
// todas tengan las mismas claves.

export function settingsToRow(s, userId) {
  return {
    user_id: userId,
    weekly_goal_days: numero(s.weeklyGoalDays) ?? 3,
    weekly_goal_history: s.weeklyGoalHistory ?? [],
    default_rest_seconds: numero(s.defaultRestSeconds) ?? 90,
    default_weight_step: numero(s.defaultWeightStep, 2) ?? 2.5,
    unit: s.unit ?? "kg",
    updated_at: iso(s.updatedAt) ?? EPOCH,
  };
}

export function routineToRow(r, userId) {
  return {
    id: r.id,
    user_id: userId,
    name: texto(r.name),
    is_active: !!r.isActive,
    days: r.days ?? [],
    updated_at: iso(r.updatedAt) ?? EPOCH,
    deleted_at: iso(r.deletedAt),
  };
}

export function sessionToRow(s, userId) {
  return {
    id: s.id,
    user_id: userId,
    routine_id: texto(s.routineId),
    routine_day_id: texto(s.routineDayId),
    weekday: texto(s.weekday),
    color: texto(s.color),
    day_name_snapshot: texto(s.dayNameSnapshot),
    workout_date: texto(s.workoutDate),
    week_key: texto(s.weekKey),
    started_at: iso(s.startedAt),
    completed_at: iso(s.completedAt),
    last_set_at: iso(s.lastSetAt),
    status: s.status ?? "in_progress",
    notes: texto(s.notes),
    updated_at: iso(s.updatedAt) ?? EPOCH,
    deleted_at: iso(s.deletedAt),
  };
}

export function exerciseToRow(e, userId, sessionId) {
  return {
    id: e.id,
    user_id: userId,
    session_id: sessionId,
    exercise_key: texto(e.exerciseKey),
    library_id: texto(e.libraryId),
    name_snapshot: texto(e.nameSnapshot),
    sort_order: numero(e.order) ?? 0,
    superset_group_id: texto(e.supersetGroupId),
    notes: texto(e.notes),
    updated_at: iso(e.updatedAt) ?? EPOCH,
    deleted_at: iso(e.deletedAt),
  };
}

export function setToRow(s, userId, sessionExerciseId) {
  return {
    id: s.id,
    user_id: userId,
    session_exercise_id: sessionExerciseId,
    set_index: numero(s.setIndex) ?? 0,
    set_type: s.setType ?? "working",
    weight: numero(s.weight, 2),
    reps: numero(s.reps),
    target_reps: numero(s.targetReps),
    rir: numero(s.rir, 1),
    completed: !!s.completed,
    completed_at: iso(s.completedAt),
    updated_at: iso(s.updatedAt) ?? EPOCH,
    deleted_at: iso(s.deletedAt),
  };
}

// --- Fila → cliente ---
// Sesiones y ejercicios salen SIN sus hijos (`exercises`, `sets`): quien los anida es
// rowsToState o mergeState.

export function rowToSettings(f) {
  return {
    schemaVersion: SCHEMA_VERSION,
    weeklyGoalDays: numero(f.weekly_goal_days),
    weeklyGoalHistory: f.weekly_goal_history ?? [],
    defaultRestSeconds: numero(f.default_rest_seconds),
    defaultWeightStep: numero(f.default_weight_step),
    unit: f.unit,
    updatedAt: iso(f.updated_at) ?? EPOCH,
  };
}

export function rowToRoutine(f) {
  return {
    id: f.id,
    name: texto(f.name),
    isActive: !!f.is_active,
    days: f.days ?? [],
    updatedAt: iso(f.updated_at) ?? EPOCH,
    deletedAt: iso(f.deleted_at),
  };
}

export function rowToSession(f) {
  return {
    id: f.id,
    routineId: texto(f.routine_id),
    routineDayId: texto(f.routine_day_id),
    weekday: texto(f.weekday),
    color: texto(f.color),
    dayNameSnapshot: texto(f.day_name_snapshot),
    workoutDate: texto(f.workout_date),
    weekKey: texto(f.week_key),
    startedAt: iso(f.started_at),
    completedAt: iso(f.completed_at),
    lastSetAt: iso(f.last_set_at),
    status: f.status,
    notes: texto(f.notes),
    updatedAt: iso(f.updated_at) ?? EPOCH,
    deletedAt: iso(f.deleted_at),
  };
}

export function rowToExercise(f) {
  return {
    id: f.id,
    exerciseKey: f.exercise_key,
    libraryId: texto(f.library_id),
    nameSnapshot: texto(f.name_snapshot),
    order: numero(f.sort_order) ?? 0,
    supersetGroupId: texto(f.superset_group_id),
    notes: texto(f.notes),
    updatedAt: iso(f.updated_at) ?? EPOCH,
    deletedAt: iso(f.deleted_at),
  };
}

export function rowToSet(f) {
  return {
    id: f.id,
    setIndex: numero(f.set_index) ?? 0,
    setType: f.set_type,
    weight: numero(f.weight),
    reps: numero(f.reps),
    targetReps: numero(f.target_reps),
    rir: numero(f.rir),
    completed: !!f.completed,
    completedAt: iso(f.completed_at),
    updatedAt: iso(f.updated_at) ?? EPOCH,
    deletedAt: iso(f.deleted_at),
  };
}

// --- Estado completo ---

export const emptyRows = () => Object.fromEntries(TABLES.map(({ table }) => [table, []]));

export function stateToRows(state, userId) {
  const filas = emptyRows();
  if (state.userSettings) filas.gym_user_settings.push(settingsToRow(state.userSettings, userId));
  for (const r of state.routines ?? []) filas.gym_routines.push(routineToRow(r, userId));
  for (const s of state.sessions ?? []) {
    filas.gym_workout_sessions.push(sessionToRow(s, userId));
    for (const e of s.exercises ?? []) {
      filas.gym_session_exercises.push(exerciseToRow(e, userId, s.id));
      for (const x of e.sets ?? []) filas.gym_workout_sets.push(setToRow(x, userId, e.id));
    }
  }
  return filas;
}

// Reconstruye el estado anidado a partir de las filas de las cinco tablas. Una fila cuyo
// padre no está se omite: solo pasa con descargas parciales, y esas van por mergeState.
export function rowsToState(filas) {
  const ejercicios = new Map();
  const sesiones = new Map();
  for (const f of filas.gym_workout_sessions ?? []) sesiones.set(f.id, { ...rowToSession(f), exercises: [] });
  for (const f of filas.gym_session_exercises ?? []) {
    const ej = { ...rowToExercise(f), sets: [] };
    ejercicios.set(f.id, ej);
    sesiones.get(f.session_id)?.exercises.push(ej);
  }
  for (const f of filas.gym_workout_sets ?? []) ejercicios.get(f.session_exercise_id)?.sets.push(rowToSet(f));
  const ajustes = filas.gym_user_settings?.[0];
  return {
    schemaVersion: SCHEMA_VERSION,
    userSettings: ajustes ? rowToSettings(ajustes) : null,
    routines: (filas.gym_routines ?? []).map(rowToRoutine),
    sessions: [...sesiones.values()],
  };
}
