// Respaldo completo de la app (rutina + registros + preferencias) en JSON.
// Lógica pura: generar, validar y normalizar (migrar respaldos de esquemas viejos).

import { SCHEMA_VERSION, migrarV1aV2 } from "./migraciones.js";

const APP_ID = "xime-gym-tracker";

export function generarRespaldo({ rutina, registros, prefs }) {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    rutina: rutina || {},
    registros: registros || {},
    prefs: prefs || {},
  };
}

function esObjetoPlano(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

// Lanza Error (mensaje en español) si el archivo no es un respaldo válido.
export function validarRespaldo(obj) {
  if (!esObjetoPlano(obj)) throw new Error("El archivo no es un respaldo válido");
  if (obj.app !== APP_ID) throw new Error("El archivo no es un respaldo de XIME Gym Tracker");
  const v = obj.schemaVersion;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("El respaldo no tiene versión de esquema");
  if (v > SCHEMA_VERSION) throw new Error("El respaldo es de una versión más nueva — actualiza la app");
  if (!esObjetoPlano(obj.rutina)) throw new Error("El respaldo no contiene una rutina válida");
  if (!esObjetoPlano(obj.registros)) throw new Error("El respaldo no contiene registros válidos");
  for (const val of Object.values(obj.registros)) {
    if (typeof val !== "string" && typeof val !== "boolean") {
      throw new Error("El respaldo contiene registros con formato inválido");
    }
  }
  if (obj.prefs != null && !esObjetoPlano(obj.prefs)) throw new Error("El respaldo contiene preferencias inválidas");
  return true;
}

// Devuelve { rutina, registros, prefs } en el esquema actual (migra si es v1).
export function normalizarRespaldo(obj) {
  if (obj.schemaVersion < 2) {
    const r = migrarV1aV2({ rutina: obj.rutina, registros: obj.registros });
    return { rutina: r.rutina, registros: r.registros, prefs: obj.prefs || {} };
  }
  return { rutina: obj.rutina, registros: obj.registros, prefs: obj.prefs || {} };
}
