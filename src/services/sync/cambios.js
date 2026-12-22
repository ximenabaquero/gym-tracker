// Qué cambió entre dos estados v2, y con qué fecha. Lógica pura.
//
// La app no avisa a la sincronización de cada edición: se compara el estado de antes con el de
// después. Las ediciones comparten todo lo que no tocan, así que basta con entrar donde cambia
// la referencia, y ninguna acción nueva puede olvidarse de avisar.
import { rutinaActiva } from "../../utils/esquemaV2.js";
import { EPOCH, stateToRows, toMillis } from "./mappers.js";
import { mergeState, nextUpdatedAt } from "./syncEngine.js";

const HIJOS = { session: ["exercises", "exercise"], exercise: ["sets", "set"] };
const porId = (lista) => new Map((lista ?? []).map((x) => [x.id, x]));

// ¿Difieren en algo propio, sin mirar la fecha de edición ni los hijos?
function distintos(a, b, propiaDe) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === "updatedAt" || k === propiaDe || a[k] === b[k]) continue;
    if (typeof a[k] !== "object" || JSON.stringify(a[k]) !== JSON.stringify(b[k])) return true;
  }
  return false;
}

// Referencias para la cola de lo que cambió: [{ entity, id }]. De una serie sale solo la serie:
// su ejercicio, su sesión y su rutina suben con ella.
export function cambiosEntre(antes, despues) {
  const cambios = [];
  const recorrer = (nivel, previos, lista) => {
    if (previos === lista) return;
    const mapa = porId(previos);
    const [hijos, nivelHijo] = HIJOS[nivel] ?? [];
    for (const x of lista) {
      const previo = mapa.get(x.id);
      if (previo === x) continue;
      const n = cambios.length;
      if (hijos) recorrer(nivelHijo, previo?.[hijos], x[hijos]);
      if (cambios.length === n) cambios.push({ entity: nivel, id: x.id });
    }
  };
  if (antes.userSettings !== despues.userSettings) cambios.push({ entity: "userSettings" });
  recorrer("routine", antes.routines, despues.routines);
  recorrer("session", antes.sessions, despues.sessions);
  return cambios;
}

// `despues` con la fecha de cada fila editada siempre POSTERIOR a la que sustituye. Con el reloj
// del teléfono atrasado, la edición llevaría una fecha menor que la versión anterior: el servidor
// la descartaría y este teléfono se quedaría distinto de los demás.
export function conFechasCrecientes(antes, despues) {
  if (antes === despues) return despues;
  const fila = (previo, x, propiaDe) => {
    if ((toMillis(x.updatedAt) ?? 0) > (toMillis(previo.updatedAt) ?? 0)) return x;
    const updatedAt = distintos(previo, x, propiaDe) ? nextUpdatedAt(previo.updatedAt, 0) : previo.updatedAt;
    return updatedAt === x.updatedAt ? x : { ...x, updatedAt };
  };
  const recorrer = (nivel, previos, lista) => {
    if (previos === lista) return lista;
    const mapa = porId(previos);
    const [hijos, nivelHijo] = HIJOS[nivel] ?? [];
    let cambio = false;
    const nueva = lista.map((x) => {
      const previo = mapa.get(x.id);
      if (!previo || previo === x) return x;
      let y = fila(previo, x, hijos);
      if (hijos) {
        const h = recorrer(nivelHijo, previo[hijos], x[hijos]);
        if (h !== x[hijos]) y = { ...y, [hijos]: h };
      }
      if (y !== x) cambio = true;
      return y;
    });
    return cambio ? nueva : lista;
  };
  const userSettings = antes.userSettings && despues.userSettings !== antes.userSettings
    ? fila(antes.userSettings, despues.userSettings) : despues.userSettings;
  const routines = recorrer("routine", antes.routines, despues.routines);
  const sessions = recorrer("session", antes.sessions, despues.sessions);
  return userSettings === despues.userSettings && routines === despues.routines && sessions === despues.sessions
    ? despues : { ...despues, userSettings, routines, sessions };
}

// Restaurar una copia en un teléfono con cuenta. Manda la copia en todo lo que trae, y lo que no
// trae se queda: sigue en la nube, así que quitarlo solo de aquí lo haría reaparecer a medias.
export function conCopiaEncima(actual, copia) {
  const nueva = conFechasCrecientes(actual, copia);
  const activa = rutinaActiva(nueva)?.id;
  const base = conFechasCrecientes(actual, {
    ...actual,
    routines: actual.routines.map((r) => (r.isActive && r.id !== activa ? { ...r, isActive: false, updatedAt: EPOCH } : r)),
  });
  return mergeState(base, stateToRows(nueva, null));
}
