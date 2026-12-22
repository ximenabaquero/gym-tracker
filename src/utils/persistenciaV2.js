// Leer y guardar el estado v2 en localStorage, y pasar a él lo que hubiera de antes.
//
// ORDEN AL MIGRAR, para que ningún fallo a mitad pierda nada:
//   1. copia intacta de las claves antiguas en `gym_tracker_backup_v1_<timestamp>`;
//   2. migrar;  3. escribir;  4. volver a leer y comparar;  5. solo entonces, borrar las antiguas.
// Si algo falla o no cabe, las claves antiguas se quedan como estaban: la app funciona con lo
// migrado en memoria, avisa (AvisoGuardado) y lo vuelve a intentar en cada guardado.
//
// `storage` se recibe como parámetro para poder probarlo sin navegador.

import { migrateV1ToV2 } from "./migrateV1ToV2.js";
import { normalizarEstado } from "./esquemaV2.js";
import { comprimirEstado, expandirEstado } from "./compactoV2.js";

export const CLAVE_ESTADO = "gym_tracker_state";
export const PREFIJO_BACKUP_V1 = "gym_tracker_backup_v1_";
export const CLAVE_PRE_IMPORT = "gym_backup_pre_import";
export const CLAVE_PRE_SYNC = "gym_backup_pre_sync";
const CLAVE_CORRUPTO = CLAVE_ESTADO + "_corrupto";
const CLAVE_ERROR = "gym_migracion_error";

// Las claves que sustituye el estado v2.
export const CLAVES_ANTIGUAS = ["gym_rutina", "gym_registros", "gym_data_v3", "gym_schema_version"];

function leerAntiguas(storage) {
  const claves = {};
  for (const k of CLAVES_ANTIGUAS) {
    const v = storage.getItem(k);
    if (v !== null) claves[k] = v;
  }
  return claves.gym_rutina || claves.gym_registros || claves.gym_data_v3 ? claves : null;
}

// Clave de una copia que ya contenga exactamente estos datos, para no repetirla al reintentar.
function backupDe(storage, claves) {
  const buscado = JSON.stringify(claves);
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k?.startsWith(PREFIJO_BACKUP_V1)) continue;
    try { if (JSON.stringify(JSON.parse(storage.getItem(k)).claves) === buscado) return k; } catch {}
  }
  return null;
}

function borrarAntiguas(storage) {
  for (const k of CLAVES_ANTIGUAS) storage.removeItem(k);
}

// Mueve el estado ilegible a otra clave. Primero se quita y luego se escribe: con las dos
// copias a la vez podría no caber, y entonces el siguiente guardado pisaría el original.
function apartarDanado(storage, texto) {
  try {
    storage.removeItem(CLAVE_CORRUPTO);
    storage.removeItem(CLAVE_ESTADO);
    storage.setItem(CLAVE_CORRUPTO, texto);
  } catch (err) {
    console.error("no se pudo apartar el estado dañado", err);
  }
}

export function iguales(a, b) {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const ka = Object.keys(a);
  return Array.isArray(a) === Array.isArray(b) && ka.length === Object.keys(b).length
    && ka.every((k) => k in b && iguales(a[k], b[k]));
}

// `{ estado, sinGuardar }`. `estado` es null si no hay nada guardado (instalación nueva).
// `sinGuardar`: lo que se devuelve no está escrito en el formato nuevo.
export function cargarEstado(storage = localStorage, ahora = new Date()) {
  let texto;
  try { texto = storage.getItem(CLAVE_ESTADO); } catch { return { estado: null, sinGuardar: true }; }

  if (texto !== null) {
    try {
      const estado = normalizarEstado(expandirEstado(texto));
      // Restos de una migración que se cortó antes de borrar: solo si ya hay copia de ellos.
      const antiguas = leerAntiguas(storage);
      if (antiguas && backupDe(storage, antiguas)) borrarAntiguas(storage);
      return { estado, sinGuardar: false };
    } catch (err) {
      // Dañado: se aparta el original antes de que nada lo pise, y se prueba con lo antiguo.
      console.error("no se pudo leer el estado guardado", err);
      apartarDanado(storage, texto);
    }
  }

  const claves = leerAntiguas(storage);
  if (!claves) return { estado: null, sinGuardar: false };
  const estado = migrateV1ToV2({ capturedAt: ahora.toISOString(), claves });
  return { estado, sinGuardar: !guardarEstado(estado, storage, ahora) };
}

// Escribe el estado y dice si pudo. Si aún quedan claves antiguas sin migrar, hace el paso
// completo (copia, escribir, comprobar, borrar).
export function guardarEstado(estado, storage = localStorage, ahora = new Date()) {
  try {
    const texto = comprimirEstado(estado);
    const antiguas = storage.getItem(CLAVE_ESTADO) === null ? leerAntiguas(storage) : null;
    if (!antiguas) {
      storage.setItem(CLAVE_ESTADO, texto);
      return true;
    }
    if (!backupDe(storage, antiguas)) {
      storage.setItem(
        PREFIJO_BACKUP_V1 + ahora.toISOString().replace(/[:.]/g, "-"),
        JSON.stringify({ capturedAt: ahora.toISOString(), claves: antiguas })
      );
    }
    storage.setItem(CLAVE_ESTADO, texto);
    if (!iguales(normalizarEstado(expandirEstado(storage.getItem(CLAVE_ESTADO))), estado)) {
      storage.removeItem(CLAVE_ESTADO);
      throw new Error("lo guardado no coincide con lo migrado");
    }
    borrarAntiguas(storage);
    storage.removeItem(CLAVE_ERROR);
    return true;
  } catch (err) {
    console.error("no se pudo guardar el estado", err);
    try { storage.setItem(CLAVE_ERROR, String(err?.message || err)); } catch {}
    return false;
  }
}

function copiarEstado(clave, storage, ahora) {
  try {
    const estado = storage.getItem(CLAVE_ESTADO);
    if (estado === null) return false;
    storage.setItem(clave, JSON.stringify({ fecha: ahora.toISOString(), estado }));
    return true;
  } catch {
    return false;
  }
}

// Copia de lo que hay ahora, antes de que restaurar un archivo lo sustituya.
export const guardarPreImport = (storage = localStorage, ahora = new Date()) =>
  copiarEstado(CLAVE_PRE_IMPORT, storage, ahora);

// Y antes de juntarlo por primera vez con lo de una cuenta.
export const guardarPreSync = (storage = localStorage, ahora = new Date()) =>
  copiarEstado(CLAVE_PRE_SYNC, storage, ahora);
