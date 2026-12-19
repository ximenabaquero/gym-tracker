// Lógica pura de las fotos de progreso (sin React ni Supabase): nombres de archivo,
// qué URLs firmadas hay que pedir y traducción de errores. La usa hooks/useProgreso.js.

// Cuánto valen las URLs firmadas (segundos) y a partir de qué edad se renuevan (a la
// mitad de su vida, en ms): así nunca se pinta una URL a punto de caducar.
export const VIGENCIA_URLS = 60 * 60;
export const EDAD_RENOVACION_MS = (VIGENCIA_URLS / 2) * 1000;

export const POSES = [
  { id: "frente", label: "Frente" },
  { id: "perfil", label: "Perfil" },
  { id: "espalda", label: "Espalda" },
];

// `{weekKey}_{pose}.jpg` → { semana, pose }. Las fotos de antes de haber poses
// (`{weekKey}.jpg`) se leen como "frente". Cualquier otro archivo del bucket se ignora.
export function leerNombreFoto(nombre) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:_(\w+))?\.jpg$/.exec(nombre || "");
  return m && { semana: m[1], pose: m[2] || "frente" };
}

// Versión de un archivo de Storage. Al reemplazar una foto (upsert) cambia `updated_at`:
// su URL vieja mostraría la foto anterior desde la caché del navegador.
export function versionArchivo(a) {
  return a.updated_at || a.created_at || "";
}

// Decide qué fotos necesitan URL firmada nueva.
//
// Una URL nueva es una URL distinta, y el navegador vuelve a descargar la imagen aunque
// ya la tuviera. Antes se firmaba TODO en cada carga: subir una foto re-descargaba la
// línea de tiempo entera. Ahora se reutiliza la URL de cada archivo mientras sea de la
// misma versión y no haya pasado la mitad de su vida.
//
// - `archivos`: lo que devuelve `storage.list()` ([{ name, updated_at }]).
// - `cache`: Map ruta → { url, version, firmadaEn }. La clave es la RUTA completa
//   (`{user_id}/{archivo}`): con solo el nombre, otra cuenta en el mismo navegador
//   heredaría las URLs de la anterior.
// - `prefijo`: `{user_id}/`.
//
// Devuelve las fotos (sin URL todavía) y las rutas que hay que firmar.
export function planificarFirmas(archivos, cache, prefijo, ahora) {
  const fotos = [];
  const porFirmar = [];
  for (const a of archivos || []) {
    const info = leerNombreFoto(a.name);
    if (!info) continue;
    const ruta = prefijo + a.name;
    const version = versionArchivo(a);
    const previa = cache.get(ruta);
    const vigente = previa && previa.version === version && ahora - previa.firmadaEn < EDAD_RENOVACION_MS;
    if (!vigente) porFirmar.push(ruta);
    fotos.push({ ...info, archivo: a.name, ruta, version });
  }
  return { fotos, porFirmar };
}

// ¿Alguna URL en caché ya pasó la mitad de su vida?
export function hayFirmasPorRenovar(cache, ahora) {
  for (const { firmadaEn } of cache.values()) {
    if (ahora - firmadaEn >= EDAD_RENOVACION_MS) return true;
  }
  return false;
}

// Mensajes de error de Supabase (y de red) más comunes, en español.
export function traducirError(msg = "") {
  const m = String(msg).toLowerCase();
  if (m.includes("failed to fetch") || m.includes("networkerror") || m.includes("load failed") || m.includes("network request failed")) {
    return "Sin conexión con la nube de fotos";
  }
  if (m.includes("rate limit")) return "Demasiados intentos, espera un minuto e inténtalo de nuevo";
  if (m.includes("expired") || (m.includes("invalid") && m.includes("otp"))) return "Código incorrecto o vencido, pide uno nuevo";
  if (m.includes("invalid email")) return "Ese correo no parece válido";
  if (m.includes("not found") && m.includes("bucket")) return "Falta crear el bucket 'progreso' en Supabase";
  if (m.includes("row-level security") || m.includes("policy")) return "Faltan las políticas de acceso del bucket (RLS)";
  return msg || "Algo salió mal, inténtalo de nuevo";
}
