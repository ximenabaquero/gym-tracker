// Importar / exportar la rutina desde CSV o Excel (.xlsx).
// Modelo destino: { [DÍA]: { label, color, ejercicios: [{ nombre, series, reps }] } }
//
// Columnas esperadas (encabezado en la 1ª fila, tolerante a acentos/mayúsculas/orden):
//   requeridas: dia, ejercicio, series, reps
//   opcionales: etiqueta (nombre del día), color (#RRGGBB)

import { DIAS, COLORES_PRESET } from "../constants/rutina.js";
import { nuevoId } from "./id.js";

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

// --- Filas -> rutina ---
function filasARutina(filas) {
  const rutina = {};
  DIAS.forEach((d) => { rutina[d] = { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] }; });

  const labelDado = {}, colorDado = {};
  let total = 0, saltadas = 0;

  for (const fila of filas) {
    const diaRaw = pick(fila, "dia");
    const ejercicio = pick(fila, "ejercicio");
    const canonDia = DIA_ALIASES[norm(diaRaw)];
    const nombre = String(ejercicio ?? "").trim();
    if (!canonDia || !nombre) { if (diaRaw || ejercicio) saltadas++; continue; }

    const series = clampInt(pick(fila, "series"), 3, 1, 10);
    const reps = clampInt(pick(fila, "reps"), 12, 1, 100);
    const cal = clampInt(pick(fila, "calentamiento"), 0, 0, Math.max(0, series - 1));
    const dc = rutina[canonDia];
    const ej = { id: nuevoId(), nombre, series, reps };
    if (cal > 0) ej.calentamiento = cal; // solo si aporta algo, para no ensuciar la rutina
    dc.ejercicios.push(ej);
    total++;

    const etiqueta = pick(fila, "etiqueta");
    if (etiqueta && String(etiqueta).trim()) { dc.label = String(etiqueta).trim(); labelDado[canonDia] = true; }
    const color = pick(fila, "color");
    if (color && esHex(color)) { dc.color = String(color).trim(); colorDado[canonDia] = true; }
  }

  if (!total) {
    throw new Error("No encontré ejercicios válidos. Revisa que el archivo tenga columnas: dia, ejercicio, series, reps.");
  }

  // Días con ejercicios pero sin etiqueta/color explícitos -> valores por defecto
  DIAS.forEach((d, i) => {
    if (rutina[d].ejercicios.length > 0) {
      if (!labelDado[d]) rutina[d].label = "Entreno 💪";
      if (!colorDado[d]) rutina[d].color = COLORES_PRESET[i % COLORES_PRESET.length];
    }
  });

  return { rutina, total, saltadas };
}

// --- API pública ---
export async function parseArchivoRutina(file) {
  const nombre = (file.name || "").toLowerCase();
  if (nombre.endsWith(".xlsx") || nombre.endsWith(".xls")) {
    const buf = await file.arrayBuffer();
    const XLSX = await import("xlsx"); // carga bajo demanda: no engorda el bundle inicial
    const wb = XLSX.read(buf, { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const filas = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    return filasARutina(filas);
  }
  const text = await file.text();
  return filasARutina(parseCSV(text));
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

export function exportarRutinaCSV(rutina) {
  const encabezado = ["dia", "etiqueta", "color", "ejercicio", "series", "reps", "calentamiento"];
  const lineas = [encabezado.join(",")];
  DIAS.forEach((d) => {
    const info = rutina[d];
    (info?.ejercicios || []).forEach((e) => {
      lineas.push([d, info.label, info.color, e.nombre, e.series, e.reps, e.calentamiento || 0].map(csvCell).join(","));
    });
  });
  descargar(lineas.join("\r\n"), "rutina.csv");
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
