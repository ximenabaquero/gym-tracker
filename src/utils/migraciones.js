// SOLO PARA LEER DATOS ANTIGUOS. Estas migraciones son las de los formatos 1 a 4, que
// migrateV1ToV2.js reutiliza por dentro. `correrMigraciones` ya no se ejecuta al arrancar: de
// eso se encarga persistenciaV2.js.

// Versionado y migraciones del esquema de localStorage.
//
// Regla: cualquier cambio futuro al formato de datos persistidos se implementa
// aquí como una migración nueva y sube SCHEMA_VERSION. La migración corre UNA
// vez, síncrona, en main.jsx ANTES de renderizar (los initializers de
// useLocalStorage leen en el primer render).
//
// v1 → v2:
//   - claves de registros por NOMBRE (`${semana}_${dia}_${nombre}_${serie}_${tipo}`)
//     pasan a ser por ID (`${semana}_${ejId}_${serie}_${tipo}`). Las notas
//     (`${semana}_${dia}_nota`) no cambian.
//   - prefijos de semana en DOMINGO (bug de toISOString en zonas UTC+) se
//     corren +1 día al lunes local.
//   - se hace backfill de `id` a los ejercicios de la rutina que no lo tengan.
// Estrategia conservadora: los datos v1 crudos quedan en `gym_backup_v1`.
//
// v2 → v3:
//   - se materializa el modelo de sesiones (gym_data_v3 = { sesiones, series }) a
//     partir del historial plano (utils/sesiones.js). Paso NO destructivo: solo LEE
//     gym_rutina/gym_registros y ESCRIBE gym_data_v3, así que un fallo no pierde nada
//     (la app sigue funcionando con v2). En la Fase 1 gym_data_v3 es una vista
//     derivada; GymContext la re-materializa en cada carga.
//   - respaldo previo de los crudos v2 en `gym_backup_v2`.
//
// v3 -> v4:
//   - `gym_data_v3` pasa a guardarse en FORMATO COMPACTO (utils/compacto.js): ~80% menos
//     bytes. El modelo en memoria no cambia; solo cambia como se serializa. La CLAVE
//     sigue llamandose gym_data_v3 (es "el documento de sesiones"); su formato se versiona
//     dentro, en el campo `v`, y el lector acepta los dos.
//   - No hace falta respaldo: la transformacion es reversible y `gym_registros` (la fuente
//     de verdad) ni se toca. En su lugar la migracion COMPRUEBA la ida y vuelta antes de
//     escribir, que es una garantia mas fuerte que una copia.

import { DIAS } from "../constants/rutina.js";
import { nuevoId } from "./id.js";
import { parseWeekKey, addDiasKey } from "./fecha.js";
import { materializarSesiones, docV3Vacio } from "./sesiones.js";
import { comprimirDoc, expandirDoc, esCompacto } from "./compacto.js";

export const SCHEMA_VERSION = 4;
export const CLAVE_VERSION = "gym_schema_version";
export const CLAVE_BACKUP_V1 = "gym_backup_v1";
export const CLAVE_BACKUP_V2 = "gym_backup_v2";
export const CLAVE_DATOS_V3 = "gym_data_v3";
export const CLAVE_ERROR_MIGRACION = "gym_migracion_error";

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Si el prefijo de semana cae en domingo, correrlo al lunes siguiente.
function normalizarSemana(prefijo) {
  if (!RE_FECHA.test(prefijo)) return prefijo;
  return parseWeekKey(prefijo).getDay() === 0 ? addDiasKey(prefijo, 1) : prefijo;
}

// Migración pura v1 → v2. No toca localStorage; devuelve los datos nuevos
// más contadores para el invariante y el log.
export function migrarV1aV2({ rutina, registros }) {
  // 1. Backfill de ids (clonando)
  const rutinaV2 = JSON.parse(JSON.stringify(rutina || {}));
  Object.values(rutinaV2).forEach((dia) => {
    (dia?.ejercicios || []).forEach((e) => {
      if (!e.id) e.id = nuevoId();
    });
  });

  // Mapa `dia|nombre` → id (primer match gana: los duplicados ya colisionaban en v1)
  const idPorNombre = {};
  DIAS.forEach((dia) => {
    (rutinaV2[dia]?.ejercicios || []).forEach((e) => {
      const k = `${dia}|${e.nombre}`;
      if (!(k in idPorNombre)) idPorNombre[k] = e.id;
    });
  });

  // 2-3. Reescribir claves de registros
  const registrosV2 = {};
  let migradas = 0;
  const huerfanas = [];
  let colisiones = 0;
  const entradas = Object.entries(registros || {});

  for (const [key, val] of entradas) {
    const parts = key.split("_");
    const semana = normalizarSemana(parts[0]);

    // Nota: `${semana}_${dia}_nota` (3 segmentos, día conocido)
    if (parts.length === 3 && parts[2] === "nota" && DIAS.includes(parts[1])) {
      const nk = `${semana}_${parts[1]}_nota`;
      if (nk in registrosV2) { colisiones++; continue; }
      registrosV2[nk] = val;
      migradas++;
      continue;
    }

    // Check/peso: `${semana}_${dia}_${nombre...}_${serie}_${tipo}` — el nombre
    // puede contener `_`, así que se parsea desde los extremos.
    const tipo = parts[parts.length - 1];
    const serie = parts[parts.length - 2];
    const dia = parts[1];
    const esRegistro =
      parts.length >= 5 &&
      RE_FECHA.test(parts[0]) &&
      DIAS.includes(dia) &&
      /^\d+$/.test(serie) &&
      (tipo === "check" || tipo === "peso");

    if (!esRegistro) {
      huerfanas.push(key); // clave irreconocible: queda solo en el backup
      continue;
    }

    const nombre = parts.slice(2, parts.length - 2).join("_");
    const ejId = idPorNombre[`${dia}|${nombre}`];
    if (!ejId) {
      huerfanas.push(key); // ejercicio borrado de la rutina
      continue;
    }

    const nk = `${semana}_${ejId}_${serie}_${tipo}`;
    if (nk in registrosV2) { colisiones++; continue; }
    registrosV2[nk] = val;
    migradas++;
  }

  // 4. Invariante: nada se pierde sin contarse
  if (migradas + huerfanas.length + colisiones !== entradas.length) {
    throw new Error(
      `migración v1→v2 inconsistente: ${migradas}+${huerfanas.length}+${colisiones} ≠ ${entradas.length}`
    );
  }

  return { rutina: rutinaV2, registros: registrosV2, huerfanas, colisiones };
}

// Migración pura v2 → v3. No toca localStorage; envuelve materializarSesiones.
//   { datos: { sesiones, series, diagnostico } }
// `previo` (documento v3 anterior) solo se usa para conservar snapshots históricos.
export function migrarV2aV3({ rutina, registros, previo }) {
  return { datos: materializarSesiones({ rutina, registros, previo }) };
}

function parseSeguro(raw) {
  if (raw == null) return {};
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {}; // el crudo ya quedó a salvo en el backup
  }
}

// Paso v1 → v2: reescribe gym_rutina/gym_registros. Estampa la versión 2.
// Devuelve true si migró, false si falló (originales restaurados, sin versionar).
function pasoV1aV2(storage, rawRutina, rawRegistros) {
  try {
    // PRIMERO el respaldo, con los strings crudos (preserva incluso JSON corrupto).
    storage.setItem(
      CLAVE_BACKUP_V1,
      JSON.stringify({ v: 1, fecha: new Date().toISOString(), rutina: rawRutina, registros: rawRegistros })
    );

    const resultado = migrarV1aV2({
      rutina: parseSeguro(rawRutina),
      registros: parseSeguro(rawRegistros),
    });

    storage.setItem("gym_rutina", JSON.stringify(resultado.rutina));
    storage.setItem("gym_registros", JSON.stringify(resultado.registros));
    storage.setItem(CLAVE_VERSION, "2");
    storage.removeItem(CLAVE_ERROR_MIGRACION);

    if (resultado.huerfanas.length || resultado.colisiones) {
      console.warn(
        `migración v1→v2: ${resultado.huerfanas.length} claves huérfanas (solo en ${CLAVE_BACKUP_V1}), ${resultado.colisiones} colisiones no sobrescritas`
      );
    }
    return true;
  } catch (err) {
    // Restaurar los originales tal cual y NO marcar la versión (reintenta en la próxima carga).
    try {
      if (rawRutina != null) storage.setItem("gym_rutina", rawRutina);
      if (rawRegistros != null) storage.setItem("gym_registros", rawRegistros);
      storage.setItem(CLAVE_ERROR_MIGRACION, String(err?.message || err));
    } catch {}
    console.error("migración v1→v2 falló; datos originales restaurados", err);
    return false;
  }
}

// Paso v2 → v3: materializa gym_data_v3. NO modifica gym_rutina/gym_registros, así
// que ante un fallo el historial queda intacto (la app sigue en v2).
function pasoV2aV3(storage) {
  const rawRutina = storage.getItem("gym_rutina");
  const rawRegistros = storage.getItem("gym_registros");
  const rawV3 = storage.getItem(CLAVE_DATOS_V3);
  try {
    storage.setItem(
      CLAVE_BACKUP_V2,
      JSON.stringify({ v: 2, fecha: new Date().toISOString(), rutina: rawRutina, registros: rawRegistros })
    );

    const { datos } = migrarV2aV3({
      rutina: parseSeguro(rawRutina),
      registros: parseSeguro(rawRegistros),
      previo: rawV3 ? parseSeguro(rawV3) : undefined,
    });

    storage.setItem(CLAVE_DATOS_V3, JSON.stringify(datos));
    storage.setItem(CLAVE_VERSION, "3");
    storage.removeItem(CLAVE_ERROR_MIGRACION);

    const dg = datos.diagnostico || {};
    if (dg.clavesNoReconocidas?.length || dg.conflictos?.length || dg.orfanadas || dg.incompletas) {
      console.warn(
        `migración v2→v3: ${datos.sesiones.length} sesiones, ${datos.series.length} series; ` +
        `${dg.clavesNoReconocidas?.length || 0} claves ilegibles, ${dg.conflictos?.length || 0} conflictos, ` +
        `${dg.orfanadas || 0} series huérfanas, ${dg.incompletas || 0} incompletas — el historial plano queda intacto`
      );
    }
    return true;
  } catch (err) {
    // Rollback no destructivo: gym_rutina/gym_registros no se tocaron; quitar el v3 a medias.
    try {
      storage.removeItem(CLAVE_DATOS_V3);
      storage.setItem(CLAVE_ERROR_MIGRACION, String(err?.message || err));
    } catch {}
    console.error("migración v2→v3 falló; historial intacto (v2)", err);
    return false;
  }
}

// Paso v3 -> v4: reescribe gym_data_v3 en formato compacto. NO toca gym_rutina ni
// gym_registros. Solo escribe si la ida y vuelta reproduce el documento EXACTO; si no,
// deja el formato anterior (que se sigue leyendo igual) y reintenta en la proxima carga.
function pasoV3aV4(storage) {
  const raw = storage.getItem(CLAVE_DATOS_V3);
  try {
    if (raw == null) {
      storage.setItem(CLAVE_VERSION, "4");
      return true;
    }
    const doc = parseSeguro(raw);
    if (esCompacto(doc)) {
      storage.setItem(CLAVE_VERSION, "4"); // ya estaba compacto (idempotente)
      return true;
    }
    const ser = JSON.stringify(comprimirDoc(doc));
    if (JSON.stringify(expandirDoc(JSON.parse(ser))) !== JSON.stringify(doc)) {
      throw new Error("la ida y vuelta del formato compacto no reproduce el documento");
    }
    storage.setItem(CLAVE_DATOS_V3, ser);
    storage.setItem(CLAVE_VERSION, "4");
    storage.removeItem(CLAVE_ERROR_MIGRACION);
    const antes = raw.length, despues = ser.length;
    if (antes > 0) {
      console.info(
        `migracion v3->v4: documento de sesiones compactado ${(antes / 1024).toFixed(0)} KB -> ` +
        `${(despues / 1024).toFixed(0)} KB (${(100 - (despues / antes) * 100).toFixed(0)}% menos)`
      );
    }
    return true;
  } catch (err) {
    try { storage.setItem(CLAVE_ERROR_MIGRACION, String(err?.message || err)); } catch {}
    console.error("migracion v3->v4 fallo; el documento de sesiones sigue en el formato anterior", err);
    return false;
  }
}

// Runner: corre en cadena las migraciones pendientes sobre `storage` (inyectable para tests).
export function correrMigraciones(storage = localStorage) {
  let version = parseInt(storage.getItem(CLAVE_VERSION) || "1", 10);
  if (version >= SCHEMA_VERSION) return;

  const rawRutina = storage.getItem("gym_rutina");
  const rawRegistros = storage.getItem("gym_registros");

  // Instalación fresca: nada que migrar. Crear el documento v3 vacío y estampar la versión.
  if (rawRutina == null && rawRegistros == null) {
    try { storage.setItem(CLAVE_DATOS_V3, JSON.stringify(comprimirDoc(docV3Vacio()))); } catch {}
    storage.setItem(CLAVE_VERSION, String(SCHEMA_VERSION));
    return;
  }

  if (version < 2) {
    if (!pasoV1aV2(storage, rawRutina, rawRegistros)) return; // falló: reintenta próxima carga
    version = 2;
  }
  if (version < 3) {
    if (!pasoV2aV3(storage)) return; // fallo: reintenta en la proxima carga
    version = 3;
  }
  if (version < 4) {
    pasoV3aV4(storage);
  }
}
