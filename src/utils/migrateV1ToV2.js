// Migración al esquema de sesiones (`schemaVersion: 2`, ver esquemaV2.js).
//
// "V1" es TODO lo anterior: la rutina por día (`gym_rutina`), las series como claves sueltas
// (`gym_registros`) y el documento de sesiones derivado (`gym_data_v3`), en cualquiera de las
// versiones que han existido (1 a 4). Leer esos formatos se apoya en los módulos de siempre
// (migraciones, sesiones, compacto, registros), que ya no se usan para nada más.
//
// Es PURA, DETERMINISTA e IDEMPOTENTE: no mira el reloj ni el azar. Los UUID y las
// fechas de cada fila salen de los datos; `capturedAt` (cuándo se leyeron) solo decide si un
// entreno sigue en curso y desde qué semana vale la meta. Por eso el mismo historial migrado en
// dos sitios da las mismas filas en vez de duplicados.

import { DIAS } from "../constants/rutina.js";
import { uuidDe } from "./id.js";
import { formatoFechaLocal, fechaDeDia, parseWeekKey, addDiasKey, semanaDeFecha } from "./fecha.js";
import { migrarV1aV2 } from "./migraciones.js";
import { materializarSesiones } from "./sesiones.js";
import { leerDoc } from "./compacto.js";
import { claveRegistro, claveNota, claveTiempo, diaCompletado } from "./registros.js";
import { conMetaSemanal } from "./racha.js";
import { sigueAbierta } from "./sesionActiva.js";
import {
  SIN_FECHA, SCHEMA_VERSION, esEstadoV2, normalizarEstado, rutinaDesdeMapa, diaDeRutina, diasActivos,
  crearAjustes, crearSesion, crearEjercicioSesion, crearSerie,
} from "./esquemaV2.js";

// La racha pedía 3 días por semana, fijo. Las semanas ya entrenadas se siguen juzgando así.
const META_ANTIGUA = 3;

// Acepta un estado v2 (lo devuelve normalizado) o cualquier forma de los datos antiguos:
//   - `{ capturedAt, claves: { gym_rutina, gym_registros, gym_data_v3 } }` (el crudo guardado),
//   - una copia de seguridad `{ exportedAt, rutina, registros }`.
// Cada parte puede venir como objeto o como el string JSON sin leer.
export function migrateV1ToV2(rawState) {
  if (esEstadoV2(rawState)) return normalizarEstado(rawState);

  const { rutina, registros, nombres, previo, capturedAt } = leerCrudo(rawState);
  const semilla = semillaDe(rutina, registros);
  const uuid = (texto) => uuidDe(`${semilla}|${texto}`);

  // La rutina y los ajustes van SIN_FECHA: migrar no es editar. Con la fecha de hoy, el teléfono
  // que se actualizara el último pisaría al sincronizar lo que se cambió después en otro.
  const rutinaV2 = rutinaDesdeMapa(rutina, { uuid });
  const doc = materializarSesiones({ rutina, registros, previo });
  const sessions = convertirSesiones({ doc, rutina, registros, nombres, rutinaV2, uuid, capturedAt });

  const estado = {
    schemaVersion: SCHEMA_VERSION,
    userSettings: crearAjustes({}, diasActivos(rutinaV2)),
    routines: [rutinaV2],
    sessions,
  };
  if (!sessions.length) return estado;

  // Las semanas pasadas conservan la meta con la que se entrenaron; la nueva (los días de la
  // rutina) cuenta desde la semana en curso.
  const meta = estado.userSettings.weeklyGoalDays;
  estado.userSettings.weeklyGoalDays = META_ANTIGUA;
  estado.userSettings.weeklyGoalHistory = [{ fromWeek: null, days: META_ANTIGUA }];
  const semana = semanaDeFecha(capturedAt ? fechaLocal(capturedAt) : ultimaFecha(sessions));
  return conMetaSemanal(estado, meta, semana, SIN_FECHA);
}

// ---------------------------------------------------------------- leer lo antiguo

function leerCrudo(raw) {
  const claves = raw?.claves ?? raw ?? {};
  const rutinaCruda = objeto(claves.gym_rutina ?? claves.rutina);
  const planos = objeto(claves.gym_registros ?? claves.registros);
  const previo = leerV3(claves.gym_data_v3);
  const capturedAt = [raw?.capturedAt, raw?.exportedAt, raw?.fecha].find((f) => !isNaN(Date.parse(f)));

  const rutina = conIds(rutinaCruda ?? {});
  // Si el historial plano falta o está corrupto, el documento de sesiones es lo único que
  // queda. Si existe manda él, aunque esté vacío: el documento podía ir unos ms atrasado.
  const registros = planos ?? registrosDesdeV3(previo);
  const { registros: porId, nombres } = registrosPorId(conLunes(registros), rutina);
  return {
    rutina,
    registros: porId,
    nombres, // los que solo se conocen por las claves de la primera versión
    previo,
    capturedAt: capturedAt ? new Date(capturedAt).toISOString() : null,
  };
}

function objeto(v) {
  let o = v;
  if (typeof v === "string") {
    try { o = JSON.parse(v); } catch { return null; }
  }
  return o && typeof o === "object" && !Array.isArray(o) ? o : null;
}

function leerV3(v) {
  try {
    const doc = leerDoc(objeto(v));
    const filas = (x) => (Array.isArray(x) ? x.filter((f) => f && typeof f === "object") : []);
    return { sesiones: filas(doc?.sesiones), series: filas(doc?.series) };
  } catch {
    return { sesiones: [], series: [] };
  }
}

const idDerivado = (dia, nombre, n = 0) => `ej_${uuidDe(`ej|${dia}|${nombre}|${n}`).slice(0, 8)}`;

// Los 7 días, con id en todos los ejercicios. El que no lo tenga recibe uno que sale de su
// día y su nombre, no del azar.
function conIds(rutina) {
  const limpia = {};
  for (const dia of DIAS) {
    const d = objeto(rutina[dia]) ?? {};
    const vistos = {};
    limpia[dia] = {
      ...d,
      ejercicios: (Array.isArray(d.ejercicios) ? d.ejercicios : [])
        .filter((e) => e && typeof e === "object" && typeof e.nombre === "string")
        .map((e) => {
          const n = (vistos[e.nombre] = (vistos[e.nombre] ?? -1) + 1);
          const series = Number.isFinite(+e.series) && +e.series >= 1 ? Math.floor(+e.series) : 3;
          const reps = Number.isFinite(+e.reps) && +e.reps >= 1 ? Math.floor(+e.reps) : 12;
          return { ...e, id: typeof e.id === "string" && e.id ? e.id : idDerivado(dia, e.nombre, n), series, reps };
        }),
    };
  }
  return limpia;
}

// Toda semana empieza en lunes. Un prefijo en domingo es el error de zona horaria de la
// primera versión (guardaba el día anterior al lunes): va al lunes SIGUIENTE.
function conLunes(registros) {
  const salida = {};
  const movidas = [];
  for (const [clave, valor] of Object.entries(registros)) {
    const semana = clave.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}_/.test(clave)) { salida[clave] = valor; continue; }
    const lunes = parseWeekKey(semana).getDay() === 0 ? addDiasKey(semana, 1) : semanaDeFecha(semana);
    if (lunes === semana) salida[clave] = valor;
    else movidas.push([lunes + clave.slice(10), valor]);
  }
  for (const [clave, valor] of movidas) if (!(clave in salida)) salida[clave] = valor;
  return salida;
}

// Claves de la primera versión, por día y nombre en vez de por id.
const RE_POR_NOMBRE = new RegExp(`^\\d{4}-\\d{2}-\\d{2}_(${DIAS.join("|")})_(.+)_\\d+_(?:check|peso)$`);

function registrosPorId(registros, rutina) {
  const porId = {}, porNombre = {}, nombres = {};
  for (const [clave, valor] of Object.entries(registros)) {
    (RE_POR_NOMBRE.test(clave) ? porNombre : porId)[clave] = valor;
  }
  if (!Object.keys(porNombre).length) return { registros: porId, nombres };

  // Un ejercicio ya borrado de la rutina también conserva su historial, con id derivado.
  const ampliada = Object.fromEntries(DIAS.map((d) => [d, { ...rutina[d], ejercicios: [...rutina[d].ejercicios] }]));
  for (const clave of Object.keys(porNombre)) {
    const [, dia, nombre] = RE_POR_NOMBRE.exec(clave);
    if (ampliada[dia].ejercicios.some((e) => e.nombre === nombre)) continue;
    const id = idDerivado(dia, nombre);
    nombres[id] = nombre;
    ampliada[dia].ejercicios.push({ id, nombre });
  }
  return { registros: { ...migrarV1aV2({ rutina: ampliada, registros: porNombre }).registros, ...porId }, nombres };
}

function registrosDesdeV3({ sesiones, series }) {
  const registros = {};
  const semanaDe = new Map();
  for (const s of sesiones) {
    semanaDe.set(s.id, s.weekKey);
    if (!DIAS.includes(s.routineDayId)) continue;
    if (s.notes) registros[claveNota(s.weekKey, s.routineDayId)] = s.notes;
    for (const [campo, extremo] of [["startedAt", "inicio"], ["finishedAt", "fin"]]) {
      if (s[campo]) registros[claveTiempo(s.weekKey, s.routineDayId, extremo)] = String(Date.parse(s[campo]));
    }
  }
  for (const st of series) {
    const clave = (tipo) => claveRegistro(semanaDe.get(st.sessionId), st.routineExerciseId, st.setNumber, tipo);
    if (st.completed) registros[clave("check")] = true;
    for (const [campo, tipo] of [["weightKg", "peso"], ["reps", "reps"], ["rir", "rir"]]) {
      if (st[campo] !== null && st[campo] !== undefined) registros[clave(tipo)] = String(st[campo]);
    }
  }
  return registros;
}

// Distingue el historial de una persona del de otra: sin esto, "la sesión del martes de tal
// semana" tendría el mismo UUID para todo el mundo y chocarían al sincronizar. Sale de lo
// primero que se registró, que ya no cambia, para que siga igual cuando el historial crece.
function semillaDe(rutina, registros) {
  const minimo = (xs) => xs.reduce((a, b) => (a === null || b < a ? b : a), null);
  const primera = minimo(Object.keys(registros).filter((k) => /_ej_.+_\d+_(check|peso|reps|rir)$/.test(k)));
  return primera?.replace(/_\d+_[a-z]+$/, "") ?? minimo(DIAS.flatMap((d) => rutina[d].ejercicios.map((e) => e.id))) ?? "";
}

// ---------------------------------------------------------------- convertir

const fechaLocal = (iso) => formatoFechaLocal(new Date(iso));
const ultimaFecha = (sesiones) => sesiones.reduce((max, s) => (s.workoutDate > max ? s.workoutDate : max), "");

function convertirSesiones({ doc, rutina, registros, nombres, rutinaV2, uuid, capturedAt }) {
  // En qué sesión de la semana está cada ejercicio, para no añadirlo como pendiente en otra.
  const semanaDe = new Map(doc.sesiones.map((s) => [s.id, s.weekKey]));
  const conDatos = new Set(doc.series.map((s) => `${semanaDe.get(s.sessionId)}|${s.routineExerciseId}`));
  const porSesion = new Map();
  for (const s of doc.series) {
    if (!porSesion.has(s.sessionId)) porSesion.set(s.sessionId, new Map());
    const ejs = porSesion.get(s.sessionId);
    if (!ejs.has(s.routineExerciseId)) ejs.set(s.routineExerciseId, []);
    ejs.get(s.routineExerciseId).push(s);
  }
  const catalogo = new Map(rutinaV2.days.flatMap((d) => d.exercises.map((e) => [e.exerciseKey, e])));

  const sesiones = doc.sesiones.map((s) => {
    const dia = DIAS.includes(s.routineDayId) ? s.routineDayId : null;
    const diaV2 = dia && diaDeRutina(rutinaV2, dia);
    const plan = diaV2?.exercises ?? [];
    const hechos = porSesion.get(s.id) ?? new Map();
    const workoutDate = dia ? fechaDeDia(s.weekKey, dia) : s.weekKey;
    const updatedAt = s.finishedAt ?? `${workoutDate}T00:00:00.000Z`;

    // Primero lo que marca la rutina, en su orden, con las series que faltaron como
    // pendientes; después lo que se hizo y ya no está en ella.
    const orden = [
      ...plan.filter((p) => hechos.has(p.exerciseKey) || !conDatos.has(`${s.weekKey}|${p.exerciseKey}`)).map((p) => p.exerciseKey),
      ...[...hechos.keys()].filter((id) => !plan.some((p) => p.exerciseKey === id)),
    ];
    const exercises = orden.map((exerciseKey, order) => {
      const series = hechos.get(exerciseKey) ?? [];
      const enPlan = plan.find((p) => p.exerciseKey === exerciseKey);
      const numeros = new Set(series.map((x) => x.setNumber));
      for (let n = 0; n < (enPlan?.targetSets ?? 0); n++) numeros.add(n);
      return crearEjercicioSesion({
        id: uuid(`sex|${s.id}|${exerciseKey}`),
        exerciseKey,
        libraryId: catalogo.get(exerciseKey)?.libraryId,
        nameSnapshot: series.find((x) => x.exerciseNameSnapshot)?.exerciseNameSnapshot
          || nombres[exerciseKey] || catalogo.get(exerciseKey)?.name || "Ejercicio eliminado",
        order,
        updatedAt,
        sets: [...numeros].sort((a, b) => a - b).map((setIndex) => {
          const x = series.find((y) => y.setNumber === setIndex);
          return crearSerie({
            id: uuid(`set|${s.weekKey}|${exerciseKey}|${setIndex}`),
            setIndex,
            setType: x?.type ?? (setIndex < enPlan.warmupSets ? "warmup" : "working"),
            weight: x?.weightKg, reps: x?.reps, rir: x?.rir, completed: x?.completed,
            targetReps: x?.targetRepsSnapshot ?? enPlan?.targetReps,
            updatedAt,
          });
        }),
      });
    });

    // Completada si lo decía la regla de antes (toda la rutina de ese día marcada) o si no
    // quedó nada pendiente en ella.
    const series = exercises.flatMap((e) => e.sets);
    const completa = !!dia && (!!diaCompletado(registros, s.weekKey, dia, rutina)
      || (series.length > 0 && series.every((x) => x.completed)));
    return crearSesion({
      id: uuid(s.id),
      routineId: dia && rutinaV2.id,
      routineDayId: diaV2?.id,
      weekday: dia,
      color: diaV2?.color,
      dayNameSnapshot: s.routineDayLabel,
      workoutDate,
      startedAt: s.startedAt,
      completedAt: completa ? s.finishedAt : null,
      lastSetAt: s.finishedAt,
      status: completa ? "completed" : "abandoned",
      notes: s.notes,
      exercises,
      updatedAt,
    });
  });

  sesiones.sort((a, b) => (a.workoutDate < b.workoutDate ? -1 : a.workoutDate > b.workoutDate ? 1 : 0));
  // Un entrenamiento a medias de hoy sigue en curso.
  const hoy = capturedAt ? fechaLocal(capturedAt) : ultimaFecha(sesiones);
  const ahora = capturedAt ? Date.parse(capturedAt) : null;
  return sesiones.map((s) =>
    s.status === "abandoned" && sigueAbierta(s, hoy, ahora) ? { ...s, status: "in_progress" } : s);
}
