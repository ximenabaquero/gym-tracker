// Id estable y corto para cada ejercicio. Se usa internamente para no perder el
// historial cuando el ejercicio se renombra o se mueve de día (ver utils/migracion.js).
export function nuevoId() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return "ej_" + crypto.randomUUID().slice(0, 8);
  } catch {}
  return "ej_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// Clona una rutina y asigna un id a cada ejercicio que no lo tenga. Se usa al aplicar
// plantillas / rutina vacía (el backfill de ids solo corre al montar el provider).
export function asignarIds(rutina) {
  const next = JSON.parse(JSON.stringify(rutina));
  Object.values(next).forEach((dia) => {
    (dia?.ejercicios || []).forEach((e) => { if (!e.id) e.id = nuevoId(); });
  });
  return next;
}
