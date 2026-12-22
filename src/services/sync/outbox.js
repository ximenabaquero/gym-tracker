// Cola persistente de cambios por subir.
//
// Guarda REFERENCIAS ({ entity, id }), no los datos: localStorage tiene unos 5 MB y ahí
// mismo vive el historial. El contenido se lee del estado en el momento de subir, así que
// siempre sube la versión más reciente. Por eso hay que encolar DESPUÉS de que el cambio
// esté en el estado.
//
// Cada referencia lleva un número de orden (`seq`). Volver a editar algo le da uno nuevo, y
// markSynced solo quita la referencia si el número sigue siendo el que se subió: un cambio
// hecho durante la subida se queda en la cola.
//
// Entidades: "userSettings", "routine", "session", "exercise", "set" y "all" (el estado
// entero: primera sincronización, o cuando la cola no cabe).

export const OUTBOX_KEY = "gym_sync_outbox";

const CON_ID = ["routine", "session", "exercise", "set"];
const SIN_ID = ["userSettings", "all"];

// Cola en memoria de los almacenes donde no se pudo escribir.
const enMemoria = new WeakMap();

const SIN_STORAGE = {
  getItem: () => null,
  setItem() { throw new Error("localStorage no disponible"); },
};

export function defaultStorage() {
  try {
    return globalThis.localStorage ?? SIN_STORAGE;
  } catch {
    return SIN_STORAGE; // el navegador lo bloquea (cookies desactivadas)
  }
}

const clave = (e) => `${e.entity}:${e.id ?? ""}`;

function leer(storage) {
  if (enMemoria.has(storage)) return enMemoria.get(storage);
  let texto = null;
  try { texto = storage.getItem(OUTBOX_KEY); } catch {}
  if (!texto) return { siguiente: 1, entradas: [] };
  try {
    const { n, q } = JSON.parse(texto);
    return { siguiente: n, entradas: q.map(([seq, entity, id]) => ({ seq, entity, id })) };
  } catch {
    // Cola ilegible: no se sabe qué faltaba por subir, así que se sube todo.
    return { siguiente: 2, entradas: [{ seq: 1, entity: "all", id: null }] };
  }
}

function escribir(storage, { siguiente, entradas }) {
  storage.setItem(OUTBOX_KEY, JSON.stringify({ n: siguiente, q: entradas.map((e) => [e.seq, e.entity, e.id]) }));
  enMemoria.delete(storage);
}

// Si la cola no cabe se cambia por un único "súbelo todo", que ocupa menos que casi
// cualquier cola y no pierde nada. Si ni eso cabe, sigue en memoria y se avisa.
function guardar(storage, cola) {
  try {
    escribir(storage, cola);
    return { ok: true, pending: cola.entradas.length, error: null };
  } catch (error) {
    if (cola.entradas.length) {
      try {
        escribir(storage, {
          siguiente: cola.siguiente + 1,
          entradas: [{ seq: cola.siguiente, entity: "all", id: null }],
        });
        return { ok: true, pending: 1, error: null };
      } catch {}
    }
    enMemoria.set(storage, cola);
    return { ok: false, pending: cola.entradas.length, error };
  }
}

// Una referencia por elemento, la más reciente; y nada anterior a un "all", que ya lo incluye.
function compactar(entradas) {
  const ultimas = new Map();
  for (const e of entradas) {
    const previa = ultimas.get(clave(e));
    if (!previa || previa.seq < e.seq) ultimas.set(clave(e), e);
  }
  const desde = ultimas.get("all:")?.seq ?? 0;
  return [...ultimas.values()].filter((e) => e.seq >= desde).sort((a, b) => a.seq - b.seq);
}

// Encola uno o varios cambios: { entity, id }. Al editar una serie basta con encolar la
// serie: su ejercicio, su sesión y la rutina se suben con ella.
//
// Devuelve { ok, pending, error }. `ok: false` significa que la cola NO quedó guardada en
// el teléfono (sigue en memoria y se puede subir, pero se perdería al cerrar la app): hay
// que avisar a la usuaria.
export function enqueueChange(cambios, storage = defaultStorage()) {
  const cola = leer(storage);
  let { siguiente } = cola;
  const nuevas = [cambios].flat().map(({ entity, id = null }) => {
    if (!(CON_ID.includes(entity) && id) && !SIN_ID.includes(entity)) {
      throw new TypeError(`Cambio no válido para la cola: ${entity} ${id}`);
    }
    return { seq: siguiente++, entity, id: SIN_ID.includes(entity) ? null : id };
  });
  return guardar(storage, { siguiente, entradas: compactar([...cola.entradas, ...nuevas]) });
}

// Los cambios pendientes, del más antiguo al más reciente: [{ seq, entity, id }].
export function peekOutbox(storage = defaultStorage()) {
  return leer(storage).entradas;
}

// Quita de la cola lo que ya se subió. `subidas` son entradas de peekOutbox.
export function markSynced(subidas, storage = defaultStorage()) {
  const hasta = new Map(subidas.map((e) => [clave(e), e.seq]));
  const cola = leer(storage);
  const entradas = cola.entradas.filter((e) => !(e.seq <= hasta.get(clave(e))));
  return guardar(storage, { ...cola, entradas });
}

// Reduce la cola guardada a una referencia por elemento y la devuelve. enqueueChange ya la
// deja compacta; esto cubre las que otra pestaña o versión dejara con repetidos.
export function compactOutbox(storage = defaultStorage()) {
  const cola = leer(storage);
  const entradas = compactar(cola.entradas);
  if (entradas.length !== cola.entradas.length) guardar(storage, { ...cola, entradas });
  return entradas;
}
