// Racha y meta semanal: cuántas semanas seguidas se cumplió la meta de días.
//
// Cada semana se juzga con la meta que tenía ENTONCES (`weeklyGoalHistory`), y un día cuenta
// si su sesión se completó. Ninguna de las dos cosas depende de la rutina actual, así que
// editarla no puede romper una racha.

import { addDiasKey, getCurrentWeekKey } from "./fecha.js";

// `[{ fromWeek, days }]`, de más antigua a más reciente; `fromWeek: null` es "desde siempre".
export function metaDeSemana(ajustes, semana) {
  let meta = ajustes.weeklyGoalHistory[0].days;
  for (const h of ajustes.weeklyGoalHistory) {
    if (h.fromWeek === null || h.fromWeek <= semana) meta = h.days;
  }
  return meta;
}

// Días completados por semana: `Map(weekKey -> número de fechas distintas)`.
function diasCompletados(sessions) {
  const fechas = new Map();
  for (const s of sessions) {
    if (s.deletedAt || s.status !== "completed" || !s.weekday) continue;
    if (!fechas.has(s.weekKey)) fechas.set(s.weekKey, new Set());
    fechas.get(s.weekKey).add(s.workoutDate);
  }
  return new Map([...fechas].map(([semana, dias]) => [semana, dias.size]));
}

const cumplida = (dias, ajustes, semana) => (dias.get(semana) ?? 0) >= metaDeSemana(ajustes, semana);

// La semana actual suma si ya se cumplió, pero no rompe la racha si va a medias.
export function rachaSemanal({ sessions, userSettings }, semanaActual = getCurrentWeekKey()) {
  const dias = diasCompletados(sessions);
  let racha = cumplida(dias, userSettings, semanaActual) ? 1 : 0;
  let semana = addDiasKey(semanaActual, -7);
  while (cumplida(dias, userSettings, semana)) { // la meta es >= 1: acaba en la primera sin datos
    racha++;
    semana = addDiasKey(semana, -7);
  }
  return racha;
}

// Cambia la meta desde esta semana, sin tocar las anteriores. Si esta ya se cumplió con la
// meta de ahora y la nueva es más alta, empieza el lunes que viene: lo ganado no se quita.
export function conMetaSemanal(estado, dias, semanaActual, ahora) {
  const ajustes = estado.userSettings;
  const meta = Math.min(7, Math.max(1, Math.floor(dias) || 1));
  const vigente = metaDeSemana(ajustes, semanaActual);
  if (meta === ajustes.weeklyGoalDays && metaDeSemana(ajustes, addDiasKey(semanaActual, 7)) === meta) return estado;
  const yaGanada = meta > vigente && cumplida(diasCompletados(estado.sessions), ajustes, semanaActual);
  const desde = yaGanada ? addDiasKey(semanaActual, 7) : semanaActual;
  const previas = ajustes.weeklyGoalHistory.filter((h) => h.fromWeek === null || h.fromWeek < desde);
  return {
    ...estado,
    userSettings: {
      ...ajustes,
      weeklyGoalDays: meta,
      weeklyGoalHistory: [...previas, { fromWeek: desde, days: meta }],
      updatedAt: ahora,
    },
  };
}
