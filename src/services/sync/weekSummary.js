// Resumen de cada semana para GridMind, que lo LEE de la tabla gym_week_summaries.
//
// Aquí no se calcula nada nuevo: son las mismas funciones que pintan la app, para que las dos
// nunca enseñen números distintos. El contrato con GridMind está en
// supabase/migrations/20261222000100_gym_week_summaries.sql.
import { indiceMaxPesos, volumenDeDia } from "../../utils/almacen.js";
import { vivos } from "../../utils/esquemaV2.js";
import { getCurrentWeekKey } from "../../utils/fecha.js";
import { sumarVolumenes } from "../../utils/formato.js";
import { metaDeSemana, rachaSemanal } from "../../utils/racha.js";
import { recordsDeLaSemana } from "../../utils/records.js";
import { SCHEMA_VERSION } from "./mappers.js";
import { POR_DEFECTO, conReintentos, impedimento } from "./peticiones.js";

const TABLA = "gym_week_summaries";

const seriesDe = (sesion) => vivos(sesion.exercises).flatMap((e) => vivos(e.sets));
const fechasDe = (sesiones) => [...new Set(sesiones.map((s) => s.workoutDate))].sort();

function resumenDeSemana(state, indice, semana, sesiones) {
  // Sin `weekday` son ejercicios antiguos que ya no tienen día: la app tampoco los cuenta.
  const conDia = sesiones.filter((s) => s.weekday);
  const completadas = conDia.filter((s) => s.status === "completed");
  const completed_dates = fechasDe(completadas);
  // Empezada = con alguna serie hecha. Anotar un peso o una nota ya crea la sesión.
  const started_dates = fechasDe(conDia.filter((s) => seriesDe(s).some((x) => x.completed)))
    .filter((f) => !completed_dates.includes(f));
  const volumen = sumarVolumenes(conDia.map((s) => volumenDeDia({ exercises: [{ sets: seriesDe(s) }] })));
  const nombres = new Map(sesiones.flatMap((s) => vivos(s.exercises)).map((e) => [e.exerciseKey, e.nameSnapshot]));

  return {
    week_key: semana,
    goal_days: metaDeSemana(state.userSettings, semana),
    completed_dates,
    started_dates,
    volume_kg: Math.round((volumen?.kg ?? 0) * 10) / 10,
    volume_estimated: volumen?.estimado ?? false,
    streak_weeks: rachaSemanal(state, semana),
    records: recordsDeLaSemana(indice, semana)
      .filter((r) => nombres.get(r.ejId))
      .sort((a, b) => b.peso - a.peso)
      .map((r) => ({ name: nombres.get(r.ejId), weightKg: r.peso, previousKg: r.anterior })),
    last_completed_at: completadas.map((s) => s.completedAt).filter(Boolean).sort().at(-1) ?? null,
  };
}

// Una fila por semana con sesiones, más la actual. Una semana con todo borrado también sale,
// a cero: si no, su fila antigua se quedaría en el servidor.
export function buildWeekSummaries(state, currentWeek = getCurrentWeekKey()) {
  const semanas = new Map([[currentWeek, []]]);
  for (const s of state.sessions) {
    if (!semanas.has(s.weekKey)) semanas.set(s.weekKey, []);
    if (!s.deletedAt) semanas.get(s.weekKey).push(s);
  }
  const indice = indiceMaxPesos(state);
  return [...semanas.keys()].sort().map((semana) => resumenDeSemana(state, indice, semana, semanas.get(semana)));
}

const enviados = new WeakMap(); // cliente → Map("usuaria/semana" → lo último que se subió)

// Sube los resúmenes que cambiaron desde la última vez; al abrir la app, todos. No basta con
// el de la semana editada: corregir una semana pasada cambia la racha y los récords de las
// siguientes.
//
// Llamar SOLO después de una descarga y una subida correctas: con el estado sin mezclar, el
// resumen saldría sin lo que se entrenó desde otro teléfono y pisaría al bueno.
export async function pushWeekSummaries(client, userId, options = {}) {
  const opts = { ...POR_DEFECTO, ...options };
  const state = opts.getState();
  const motivo = impedimento(client, userId, opts) ?? (state?.schemaVersion === SCHEMA_VERSION ? null : "no-state");
  if (motivo) return { ok: false, reason: motivo, error: null, pushed: 0 };

  if (!enviados.has(client)) enviados.set(client, new Map());
  const previos = enviados.get(client);
  const nuevos = buildWeekSummaries(state, opts.currentWeek)
    .map((fila) => ({ fila, clave: `${userId}/${fila.week_key}`, texto: JSON.stringify(fila) }))
    .filter(({ clave, texto }) => previos.get(clave) !== texto);

  for (let i = 0; i < nuevos.length; i += opts.batchSize) {
    const lote = nuevos.slice(i, i + opts.batchSize);
    const updated_at = new Date().toISOString();
    const filas = lote.map(({ fila }) => ({ user_id: userId, ...fila, updated_at }));
    const { error, reason } = await conReintentos(
      () => client.from(TABLA).upsert(filas, { onConflict: "user_id,week_key" }), opts);
    if (error) return { ok: false, reason, error, pushed: i };
    for (const { clave, texto } of lote) previos.set(clave, texto);
  }
  return { ok: true, reason: null, error: null, pushed: nuevos.length };
}
