// Une las sesiones del MISMO día creadas en dos teléfonos. Lógica pura.
//
// La app enseña una sesión por día. Si se anota el martes en el teléfono sin conexión y también
// en el ordenador, cada uno crea la suya; al sincronizar, una taparía a la otra y parecería que
// se perdieron series.
//
// Es determinista: con los mismos datos, dos teléfonos llegan a las mismas filas con las mismas
// fechas, sin ponerse de acuerdo.
import { vivos } from "../../utils/esquemaV2.js";
import { uuidDe } from "../../utils/id.js";
import { todasHechas } from "../../utils/sesionActiva.js";
import { toMillis } from "./mappers.js";

const conDatos = (x) => x.completed || x.weight !== null || x.reps !== null || x.rir !== null;
const ms = (x) => toMillis(x.updatedAt) ?? 0;
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function ultimaFecha(sesiones) {
  let max = 0;
  for (const s of sesiones) {
    max = Math.max(max, ms(s));
    for (const e of s.exercises) max = Math.max(max, ms(e), ...e.sets.map(ms));
  }
  return max;
}

// `lista` con `x` puesto en el lugar del que tenga su mismo id, o al final.
const poner = (lista, x) => [...lista.filter((y) => y.id !== x.id), x];

function unir(principal, otra, fecha) {
  // Lo copiado estrena fila: una fila no puede cambiar de sesión. El id sale de los datos para
  // que los dos teléfonos creen la misma.
  const copia = (x) => ({ ...x, id: uuidDe(`${principal.id}|${x.id}`), updatedAt: fecha });
  let exercises = principal.exercises;
  for (const e of vivos(otra.exercises)) {
    const hechas = vivos(e.sets).filter(conDatos);
    if (!hechas.length) continue;
    const propio = vivos(exercises).find((x) => x.exerciseKey === e.exerciseKey);
    if (!propio) {
      exercises = poner(exercises, { ...copia(e), order: exercises.length, sets: vivos(e.sets).map(copia) });
      continue;
    }
    let sets = propio.sets;
    for (const x of hechas) {
      const y = vivos(sets).find((s) => s.setIndex === x.setIndex);
      if (!y) sets = poner(sets, copia(x));
      else if (!conDatos(y) || ms(x) > ms(y)) {
        const { weight, reps, rir, completed, completedAt } = x;
        sets = sets.map((s) => (s === y ? { ...y, weight, reps, rir, completed, completedAt, updatedAt: fecha } : s));
      }
    }
    if (sets !== propio.sets) exercises = exercises.map((s) => (s === propio ? { ...propio, sets, updatedAt: fecha } : s));
  }
  const horas = (campo) => [principal[campo], otra[campo]].filter(Boolean).sort();
  const unida = {
    ...principal,
    exercises,
    notes: [...new Set([principal.notes, otra.notes].filter(Boolean))].join("\n"),
    startedAt: horas("startedAt")[0] ?? null,
    lastSetAt: horas("lastSetAt").at(-1) ?? null,
    updatedAt: fecha,
  };
  const completa = principal.status === "completed" || otra.status === "completed" || todasHechas(unida);
  const enCurso = principal.status === "in_progress" || otra.status === "in_progress";
  return {
    ...unida,
    status: completa ? "completed" : enCurso ? "in_progress" : "abandoned",
    completedAt: completa ? horas("completedAt").at(-1) ?? null : null,
  };
}

export function unirMismoDia(estado) {
  const porDia = new Map();
  for (const s of estado.sessions) {
    if (s.deletedAt || !s.weekday) continue;
    const clave = `${s.weekKey}|${s.weekday}`;
    if (!porDia.has(clave)) porDia.set(clave, []);
    porDia.get(clave).push(s);
  }
  const nuevas = new Map();
  for (const sesiones of porDia.values()) {
    if (sesiones.length < 2) continue;
    // Se queda la que se empezó antes; las que se rellenaron después no tienen hora.
    const [principal, ...resto] = [...sesiones].sort((a, b) =>
      comparar(a.startedAt ?? "9", b.startedAt ?? "9") || comparar(a.id, b.id));
    const fecha = new Date(ultimaFecha(sesiones) + 1).toISOString();
    nuevas.set(principal.id, resto.reduce((s, otra) => unir(s, otra, fecha), principal));
    for (const otra of resto) nuevas.set(otra.id, { ...otra, deletedAt: fecha, updatedAt: fecha });
  }
  return nuevas.size ? { ...estado, sessions: estado.sessions.map((s) => nuevas.get(s.id) ?? s) } : estado;
}
