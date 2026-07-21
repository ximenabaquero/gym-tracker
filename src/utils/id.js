// Id estable y corto. Por defecto para ejercicios ("ej_"), pero acepta un prefijo
// para otras entidades (sesiones "ses_", series "set_"). El id del ejercicio no
// pierde el historial cuando se renombra o se mueve de día (ver utils/migraciones.js).
export function nuevoId(prefijo = "ej_") {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return prefijo + crypto.randomUUID().slice(0, 8);
  } catch {}
  return prefijo + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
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
