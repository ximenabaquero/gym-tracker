// Cómo se ESCRIBE el estado v2 en localStorage. En memoria y en las copias descargadas va el
// contrato completo (esquemaV2.js); aquí solo cambian los bytes.
//
// POR QUÉ: escrito tal cual, dos años de entrenos ocupan unos 3 MB de los 5 que da el
// navegador. Casi todo son nombres de campo, UUID y fechas repetidas. Cada fila se guarda como
// una lista de valores en orden fijo, los UUID en 22 caracteres y las fechas como distancia al
// día del entreno. `expandirEstado(comprimirEstado(e))` devuelve el mismo estado.
//
// Cada sesión se escribe por separado y su texto se recuerda (`cache`): como las sesiones no
// se mutan, guardar tras marcar una serie solo vuelve a escribir la de ese día.

import { DIAS } from "../constants/rutina.js";
import { SCHEMA_VERSION, esEstadoV2 } from "./esquemaV2.js";
import { semanaDeFecha } from "./fecha.js";

export const FORMATO = 1;

// ---------------------------------------------------------------- valores

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// 36 caracteres -> 22. Lo que no sea un UUID viaja tal cual, marcado con "=".
function cortarId(id) {
  if (id === null) return null;
  if (!RE_UUID.test(id)) return "=" + id;
  const hex = id.replace(/-/g, "");
  let bytes = "";
  for (let i = 0; i < 32; i += 2) bytes += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return btoa(bytes).slice(0, 22);
}

function alargarId(corto) {
  if (corto === null || corto === undefined) return null;
  if (corto[0] === "=") return corto.slice(1);
  const bytes = atob(corto + "==");
  let h = "";
  for (let i = 0; i < 16; i++) h += bytes.charCodeAt(i).toString(16).padStart(2, "0");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Fecha ISO -> ms desde `base`. Si no es un ISO exacto, se deja el texto.
function cortarFecha(iso, base) {
  if (iso === null) return null;
  const ms = Date.parse(iso);
  return !isNaN(ms) && new Date(ms).toISOString() === iso ? ms - base : iso;
}
const alargarFecha = (v, base) =>
  v === null || v === undefined ? null : typeof v === "number" ? new Date(v + base).toISOString() : v;

const TIPOS = ["working", "warmup", "dropset"];
const ESTADOS = ["completed", "abandoned", "in_progress"];

// ---------------------------------------------------------------- filas

// Los campos que no conoce esta versión van al final, en un objeto: que otra futura añada
// alguno no debe hacer que esta lo pierda.
function conExtras(fila, obj, conocidos) {
  let extras = null;
  for (const k in obj) if (!conocidos.has(k)) (extras ??= {})[k] = obj[k];
  fila.push(extras);
  while (fila.length && fila[fila.length - 1] === null) fila.pop(); // los null del final sobran
  return fila;
}

const DE_SERIE = new Set(["id", "weight", "completed", "targetReps", "updatedAt", "completedAt", "reps", "rir", "setType", "setIndex", "deletedAt"]);
const DE_EJERCICIO = new Set(["id", "exerciseKey", "nameSnapshot", "sets", "libraryId", "updatedAt", "order", "supersetGroupId", "notes", "deletedAt"]);
const DE_SESION = new Set(["id", "workoutDate", "weekKey", "weekday", "status", "dayNameSnapshot", "color", "routineId", "routineDayId", "exercises", "updatedAt", "startedAt", "completedAt", "lastSetAt", "notes", "deletedAt"]);

const filaSerie = (s, i, base, deEjercicio) => conExtras([
  cortarId(s.id),
  s.weight,
  s.completed ? 1 : 0,
  s.targetReps,
  s.updatedAt === deEjercicio ? null : cortarFecha(s.updatedAt, base),
  s.completedAt !== null && s.completedAt === s.updatedAt ? true : cortarFecha(s.completedAt, base),
  s.reps,
  s.rir,
  s.setType === "working" ? null : TIPOS.indexOf(s.setType),
  s.setIndex === i ? null : s.setIndex,
  cortarFecha(s.deletedAt, base),
], s, DE_SERIE);

function serieDeFila(f, i, base, deEjercicio) {
  const updatedAt = alargarFecha(f[4], base) ?? deEjercicio;
  return {
    id: alargarId(f[0]), setIndex: f[9] ?? i, setType: TIPOS[f[8] ?? 0],
    weight: f[1] ?? null, reps: f[6] ?? null, targetReps: f[3] ?? null, rir: f[7] ?? null,
    completed: f[2] === 1,
    completedAt: f[5] === true ? updatedAt : alargarFecha(f[5], base),
    updatedAt, deletedAt: alargarFecha(f[10], base), ...f[11],
  };
}

const filaEjercicio = (e, i, base, deSesion) => conExtras([
  cortarId(e.id),
  e.exerciseKey,
  e.nameSnapshot,
  e.sets.map((s, j) => filaSerie(s, j, base, e.updatedAt)),
  e.libraryId,
  e.updatedAt === deSesion ? null : cortarFecha(e.updatedAt, base),
  e.order === i ? null : e.order,
  cortarId(e.supersetGroupId),
  e.notes || null,
  cortarFecha(e.deletedAt, base),
], e, DE_EJERCICIO);

function ejercicioDeFila(f, i, base, deSesion) {
  const updatedAt = alargarFecha(f[5], base) ?? deSesion;
  return {
    id: alargarId(f[0]), exerciseKey: f[1], libraryId: f[4] ?? null, nameSnapshot: f[2], order: f[6] ?? i,
    supersetGroupId: alargarId(f[7]), notes: f[8] ?? "",
    sets: (f[3] ?? []).map((s, j) => serieDeFila(s, j, base, updatedAt)),
    updatedAt, deletedAt: alargarFecha(f[9], base), ...f[10],
  };
}

const baseDe = (workoutDate) => Date.parse(workoutDate + "T00:00:00.000Z");

function filaSesion(s) {
  const base = baseDe(s.workoutDate);
  return conExtras([
    cortarId(s.id),
    s.workoutDate, // de aquí sale weekKey
    s.weekday === null ? null : DIAS.indexOf(s.weekday),
    ESTADOS.indexOf(s.status),
    s.dayNameSnapshot,
    s.color,
    cortarId(s.routineId),
    cortarId(s.routineDayId),
    s.exercises.map((e, i) => filaEjercicio(e, i, base, s.updatedAt)),
    cortarFecha(s.updatedAt, base),
    cortarFecha(s.startedAt, base),
    cortarFecha(s.completedAt, base),
    cortarFecha(s.lastSetAt, base),
    s.notes || null,
    cortarFecha(s.deletedAt, base),
  ], s, DE_SESION);
}

function sesionDeFila(f) {
  const base = baseDe(f[1]);
  const updatedAt = alargarFecha(f[9], base);
  return {
    id: alargarId(f[0]), routineId: alargarId(f[6]), routineDayId: alargarId(f[7]),
    weekday: DIAS[f[2]] ?? null, color: f[5] ?? null, dayNameSnapshot: f[4] ?? "",
    workoutDate: f[1], weekKey: semanaDeFecha(f[1]),
    startedAt: alargarFecha(f[10], base), completedAt: alargarFecha(f[11], base), lastSetAt: alargarFecha(f[12], base),
    status: ESTADOS[f[3]], notes: f[13] ?? "",
    exercises: (f[8] ?? []).map((e, i) => ejercicioDeFila(e, i, base, updatedAt)),
    updatedAt, deletedAt: alargarFecha(f[14], base), ...f[15],
  };
}

// ---------------------------------------------------------------- estado

const cache = new WeakMap(); // sesión -> su texto
function textoSesion(s) {
  let t = cache.get(s);
  if (t === undefined) {
    t = JSON.stringify(filaSesion(s));
    cache.set(s, t);
  }
  return t;
}

// Estado -> el texto que va a localStorage.
export function comprimirEstado({ sessions, ...resto }) {
  const cabecera = JSON.stringify({ ...resto, schemaVersion: SCHEMA_VERSION, compacto: FORMATO });
  return `${cabecera.slice(0, -1)},"filas":[${sessions.map(textoSesion).join(",")}]}`;
}

// Texto -> estado. También lee un estado v2 sin comprimir. Lanza si no es ninguno de los dos.
export function expandirEstado(texto) {
  const obj = JSON.parse(texto);
  if (esEstadoV2(obj)) return obj;
  if (obj?.compacto !== FORMATO || !Array.isArray(obj.filas) || !Array.isArray(obj.routines)) {
    throw new Error("Los datos guardados no tienen un formato reconocido");
  }
  const { compacto: _c, filas, ...resto } = obj;
  return { ...resto, sessions: filas.map(sesionDeFila) };
}
