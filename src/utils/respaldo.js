// Copia de seguridad en un archivo JSON: todo el estado v2 más las preferencias.
//
// Se leen también las copias de las versiones anteriores (`{ rutina, registros }`), que pasan
// por migrateV1ToV2. Las dos se distinguen por su contenido y no por `schemaVersion`: las
// antiguas van numeradas del 1 al 4, así que un 2 puede ser cualquiera de las dos.

import { SCHEMA_VERSION, esEstadoV2 } from "./esquemaV2.js";
import { SCHEMA_VERSION as VERSION_ANTIGUA } from "./migraciones.js";
import { migrateV1ToV2 } from "./migrateV1ToV2.js";
import { expandirEstado } from "./compactoV2.js";
import { CLAVE_ESTADO } from "./persistenciaV2.js";

const APP_ID = "xime-gym-tracker";

export function generarRespaldo({ estado, prefs }, ahora = new Date()) {
  return {
    app: APP_ID,
    ...estado,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: ahora.toISOString(),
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
  if (v > (esEstadoV2(obj) ? SCHEMA_VERSION : VERSION_ANTIGUA)) {
    throw new Error("El respaldo es de una versión más nueva — actualiza la app");
  }
  if (obj.prefs != null && !esObjetoPlano(obj.prefs)) throw new Error("El respaldo contiene preferencias inválidas");
  if (esEstadoV2(obj)) return true;
  if (!esObjetoPlano(obj.rutina)) throw new Error("El respaldo no contiene una rutina válida");
  if (!esObjetoPlano(obj.registros)) throw new Error("El respaldo no contiene registros válidos");
  for (const val of Object.values(obj.registros)) {
    if (typeof val !== "string" && typeof val !== "boolean") {
      throw new Error("El respaldo contiene registros con formato inválido");
    }
  }
  return true;
}

// Archivo (de cualquier versión) -> `{ estado, prefs }` listo para usar. Rellena los huecos de
// un archivo editado a mano: 7 días, listas que son listas, series y reps usables.
export function normalizarRespaldo(obj) {
  if (!esEstadoV2(obj)) return { estado: migrateV1ToV2(obj), prefs: obj.prefs || {} };
  const { userSettings, routines, sessions } = obj;
  return { estado: migrateV1ToV2({ userSettings, routines, sessions }), prefs: obj.prefs || {} };
}

// Copia hecha directamente desde localStorage, para la pantalla de error: ahí el estado de
// React puede ser justo lo que se rompió.
export function respaldoDeEmergencia(storage = localStorage) {
  const crudo = (k) => { try { return storage.getItem(k); } catch { return null; } };
  const json = (k, porDefecto) => { try { return JSON.parse(crudo(k)) ?? porDefecto; } catch { return porDefecto; } };
  const prefs = {
    tema: crudo("gym_theme") ?? "dark",
    timerAuto: json("gym_timer_auto", true),
    sonido: json("gym_sonido", true),
    nombre: crudo("gym_nombre") ?? "XIME",
    rir: json("gym_rir", false),
  };
  const texto = crudo(CLAVE_ESTADO);
  if (texto !== null) {
    try {
      return generarRespaldo({ estado: expandirEstado(texto), prefs });
    } catch {
      // Ilegible: al menos sale el texto original, para poder recuperarlo a mano.
      return { app: APP_ID, exportedAt: new Date().toISOString(), ilegible: texto, prefs };
    }
  }
  return {
    app: APP_ID,
    schemaVersion: json("gym_schema_version", 1),
    exportedAt: new Date().toISOString(),
    rutina: json("gym_rutina", {}),
    registros: json("gym_registros", {}),
    gym_data_v3: json("gym_data_v3", undefined),
    prefs,
  };
}
