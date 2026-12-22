// Importar / exportar la rutina desde CSV o Excel (.xlsx).
// Modelo destino: `Routine` (esquemaV2.js).
//
// Columnas esperadas (encabezado en la 1ª fila, tolerante a acentos/mayúsculas/orden):
//   requeridas: dia, ejercicio, series, reps
//   opcionales: etiqueta (nombre del día), color (#RRGGBB), calentamiento
//   id, catalogoId: los pone la exportación. `id` es la `exerciseKey` del ejercicio, a la que
//   va unido el historial: es lo que permite exportar, editar en Excel y volver a importar
//   sin perderlo. Los nombres de columna no cambian, para que valgan los archivos de antes.

import { DIAS, COLORES_PRESET } from "../constants/rutina.js";
import { nuevoId } from "./id.js";
import { LABEL_DESCANSO, COLOR_DESCANSO, crearRutina, diaDeRutina } from "./esquemaV2.js";

// --- Normalización ---
function norm(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

// Alias de encabezado -> nombre canónico
const HEADER_ALIASES = {
  dia: "dia", day: "dia",
  ejercicio: "ejercicio", exercise: "ejercicio", nombre: "ejercicio", name: "ejercicio", movimiento: "ejercicio",
  series: "series", sets: "series", serie: "series",
  reps: "reps", repeticiones: "reps", repes: "reps", rep: "reps", repetitions: "reps",
  calentamiento: "calentamiento", cal: "calentamiento", warmup: "calentamiento",
  etiqueta: "etiqueta", label: "etiqueta", grupo: "etiqueta", nombredia: "etiqueta",
  color: "color", colour: "color",
  id: "id",
  catalogoid: "catalogoId",
};

// Alias de día -> canónico (norm quita acentos: miércoles->miercoles, sábado->sabado)
const DIA_ALIASES = {
  lunes: "LUNES", lun: "LUNES", monday: "LUNES", mon: "LUNES",
  martes: "MARTES", mar: "MARTES", tuesday: "MARTES", tue: "MARTES",
  miercoles: "MIÉRCOLES", mie: "MIÉRCOLES", wednesday: "MIÉRCOLES", wed: "MIÉRCOLES",
  jueves: "JUEVES", jue: "JUEVES", thursday: "JUEVES", thu: "JUEVES",
  viernes: "VIERNES", vie: "VIERNES", friday: "VIERNES", fri: "VIERNES",
  sabado: "SÁBADO", sab: "SÁBADO", saturday: "SÁBADO", sat: "SÁBADO",
  domingo: "DOMINGO", dom: "DOMINGO", sunday: "DOMINGO", sun: "DOMINGO",
};

const esHex = (c) => /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.test(String(c).trim());

function clampInt(v, def, min, max) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return def;
  return Math.max(min, Math.min(max, n));
}

// Toma un valor de la fila buscando cualquier encabezado que mapee a `canon`.
function pick(fila, canon) {
  for (const k of Object.keys(fila)) {
    if (HEADER_ALIASES[norm(k)] === canon) return fila[k];
  }
  return undefined;
}

// --- Parser CSV propio (comillas, comas dentro de campo, ; o , como separador) ---
function detectarDelim(text) {
  const linea = text.split(/\r?\n/, 1)[0] || "";
  const cuenta = (ch) => linea.split(ch).length - 1;
  const punto = cuenta(";"), tab = cuenta("\t"), coma = cuenta(",");
  if (punto > coma && punto >= tab) return ";";
  if (tab > coma && tab >= punto) return "\t";
  return ",";
}

function parseCSV(text) {
  text = String(text).replace(/^\uFEFF/, ""); // BOM de Excel
  const delim = detectarDelim(text);
  const filas = [];
  let campo = "", fila = [], enComillas = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (enComillas) {
      if (c === '"') {
        if (text[i + 1] === '"') { campo += '"'; i++; }
        else enComillas = false;
      } else campo += c;
    } else if (c === '"') {
      enComillas = true;
    } else if (c === delim) {
      fila.push(campo); campo = "";
    } else if (c === "\n") {
      fila.push(campo); filas.push(fila); fila = []; campo = "";
    } else if (c !== "\r") {
      campo += c;
    }
  }
  if (campo.length > 0 || fila.length > 0) { fila.push(campo); filas.push(fila); }
  if (!filas.length) return [];
  const headers = filas[0];
  return filas.slice(1).map((cols) => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i] ?? ""; });
    return obj;
  });
}

// Solo se aceptan ids con la forma de los nuestros: una columna "id" ajena (1, 2, 3…) no
// debe acabar en las claves del historial.
const idValido = (v) => {
  const s = String(v ?? "").trim();
  return /^ej_[A-Za-z0-9-]{1,40}$/.test(s) ? s : null;
};

// Excel convierte "0025" en 25: se le devuelven los ceros.
const catalogoIdValido = (v) => {
  const s = String(v ?? "").trim();
  return /^\d{1,4}$/.test(s) ? s.padStart(4, "0") : null;
};

// Da su clave a cada ejercicio importado, reutilizando la del que ya existía siempre que se
// pueda: con una nueva, su historial seguiría guardado pero dejaría de verse.
//   1. la del archivo (una fila duplicada en Excel la repite: solo vale la primera vez);
//   2. mismo nombre y mismo día que en la rutina actual;
//   3. mismo nombre en otro día (se movió).
// Van en pasadas separadas para que una fila movida no se quede con la clave de otra que
// sigue en su sitio.
function reconciliarClaves(entradas, rutinaActual) {
  const usadas = new Set();
  const actuales = (rutinaActual?.days ?? []).flatMap((d) =>
    d.exercises.map((e) => ({ dia: d.weekday, ej: e, nombre: norm(e.name) })));
  const asignar = (x, clave) => { x.clave = clave; usadas.add(clave); };

  for (const x of entradas) if (x.claveArchivo && !usadas.has(x.claveArchivo)) asignar(x, x.claveArchivo);
  for (const mismoDia of [true, false]) {
    for (const x of entradas) {
      if (x.clave) continue;
      const previo = actuales.find((a) =>
        !usadas.has(a.ej.exerciseKey) && a.nombre === norm(x.datos.name) && (!mismoDia || a.dia === x.dia));
      if (previo) asignar(x, previo.ej.exerciseKey);
    }
  }
  for (const x of entradas) {
    if (!x.clave) asignar(x, nuevoId());
    // Lo que el archivo no trae (descanso, incremento…) se conserva de la rutina actual, y
    // también el vínculo al catálogo si no hay columna para él.
    const previo = actuales.find((a) => a.ej.exerciseKey === x.clave)?.ej;
    x.ejercicio = {
      ...previo, ...x.datos, exerciseKey: x.clave,
      libraryId: x.sinColumnaCatalogo ? previo?.libraryId : x.datos.libraryId,
    };
  }
}

// --- Filas -> rutina ---
function filasARutina(filas, rutinaActual) {
  const etiquetas = {}, colores = {};
  const entradas = [];
  let saltadas = 0;

  for (const fila of filas) {
    const diaRaw = pick(fila, "dia");
    const ejercicio = pick(fila, "ejercicio");
    const dia = DIA_ALIASES[norm(diaRaw)];
    const name = String(ejercicio ?? "").trim();
    if (!dia || !name) { if (diaRaw || ejercicio) saltadas++; continue; }

    const targetSets = clampInt(pick(fila, "series"), 3, 1, 10);
    const targetReps = clampInt(pick(fila, "reps"), 12, 1, 100);
    const warmupSets = clampInt(pick(fila, "calentamiento"), 0, 0, Math.max(0, targetSets - 1));
    const catalogo = pick(fila, "catalogoId");
    entradas.push({
      dia,
      datos: { name, targetSets, targetReps, warmupSets, libraryId: catalogoIdValido(catalogo) },
      claveArchivo: idValido(pick(fila, "id")),
      sinColumnaCatalogo: catalogo === undefined,
    });

    const etiqueta = String(pick(fila, "etiqueta") ?? "").trim();
    if (etiqueta) etiquetas[dia] = etiqueta;
    const color = String(pick(fila, "color") ?? "").trim();
    if (color && esHex(color)) colores[dia] = color;
  }

  if (!entradas.length) {
    throw new Error("No encontré ejercicios válidos. Revisa que el archivo tenga columnas: dia, ejercicio, series, reps.");
  }

  reconciliarClaves(entradas, rutinaActual);

  const days = DIAS.map((weekday, i) => {
    const exercises = entradas.filter((x) => x.dia === weekday).map((x) => x.ejercicio);
    // Un día con ejercicios pero sin etiqueta o color en el archivo recibe unos por defecto.
    const entreno = exercises.length > 0;
    return {
      id: diaDeRutina(rutinaActual, weekday)?.id,
      weekday,
      label: etiquetas[weekday] ?? (entreno ? "Entreno 💪" : LABEL_DESCANSO),
      color: colores[weekday] ?? (entreno ? COLORES_PRESET[i % COLORES_PRESET.length] : COLOR_DESCANSO),
      exercises,
    };
  });
  // Sigue siendo la misma rutina, con otro contenido.
  return { rutina: crearRutina({ ...rutinaActual, days }), total: entradas.length, saltadas };
}

// --- API pública ---
// `rutinaActual`: la rutina guardada, para que los ejercicios que ya existían conserven su
// clave (y con ella su historial). En el onboarding todavía no hay.
export async function parseArchivoRutina(file, { rutinaActual } = {}) {
  const nombre = (file.name || "").toLowerCase();
  if (nombre.endsWith(".xlsx") || nombre.endsWith(".xls")) {
    const buf = await file.arrayBuffer();
    const XLSX = await import("xlsx"); // carga bajo demanda: no engorda el bundle inicial
    const wb = XLSX.read(buf, { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const filas = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    return filasARutina(filas, rutinaActual);
  }
  const text = await file.text();
  return filasARutina(parseCSV(text), rutinaActual);
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function descargar(texto, filename, mime = "text/csv;charset=utf-8") {
  // El BOM ayuda a Excel a leer UTF-8 en CSV; para JSON no se añade.
  const contenido = mime.startsWith("text/csv") ? "\uFEFF" + texto : texto;
  const blob = new Blob([contenido], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function rutinaACSV(rutina) {
  const encabezado = ["dia", "etiqueta", "color", "ejercicio", "series", "reps", "calentamiento", "id", "catalogoId"];
  const lineas = [encabezado.join(",")];
  for (const d of rutina.days) {
    for (const e of d.exercises) {
      lineas.push([
        d.weekday, d.label, d.color, e.name, e.targetSets, e.targetReps, e.warmupSets, e.exerciseKey, e.libraryId,
      ].map(csvCell).join(","));
    }
  }
  return lineas.join("\r\n");
}

export function exportarRutinaCSV(rutina) {
  descargar(rutinaACSV(rutina), "rutina.csv");
}

export function descargarPlantilla() {
  const ejemplo = [
    "dia,etiqueta,color,ejercicio,series,reps",
    "Martes,Lower A 🍑,#FF6B9D,Hip Thrust con barra,4,8",
    "Martes,Lower A 🍑,#FF6B9D,Sentadilla profunda,4,8",
    "Jueves,Upper 🟡,#FFD93D,Press inclinado con mancuernas,3,12",
    "Jueves,Upper 🟡,#FFD93D,Remo en máquina,3,12",
  ].join("\r\n");
  descargar(ejemplo, "plantilla-rutina.csv");
}
