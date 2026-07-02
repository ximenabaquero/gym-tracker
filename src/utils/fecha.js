// Utilidades de fechas y claves de semana (la semana empieza el lunes).

export function getHoy() {
  const d = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];
  return d[new Date().getDay()];
}

export function getCurrentWeekKey() {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const lunes = new Date(now.getFullYear(), now.getMonth(), diff);
  return lunes.toISOString().split("T")[0];
}

export function getWeeksBefore(baseWeekKey, n) {
  const weeks = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(baseWeekKey + "T12:00:00");
    d.setDate(d.getDate() - i * 7);
    weeks.push(d.toISOString().split("T")[0]);
  }
  return weeks;
}
