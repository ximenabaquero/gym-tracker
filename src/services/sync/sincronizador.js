// Dirige la sincronización de un teléfono: qué se encola, cuándo se baja y se sube, y con qué
// cuenta. No sabe nada de React (lo conecta hooks/useSincronizacion.js) para poder probarlo entero.
//
// `app` es lo que necesita de quien guarda el estado:
//   getEstado()   → el estado v2 actual
//   aplicar(fn)   → estado = fn(estado), de forma SÍNCRONA y ya escrito en el teléfono al volver
//   guardado()    → ¿se pudo escribir?
import { guardarPreSync } from "../../utils/persistenciaV2.js";
import { cambiosEntre } from "./cambios.js";
import { unirMismoDia } from "./mismoDia.js";
import { defaultStorage, enqueueChange, peekOutbox } from "./outbox.js";
import { mergeWithReport, pullRemoteChanges, pushPendingChanges } from "./syncEngine.js";
import { pushWeekSummaries } from "./weekSummary.js";

// Con qué cuenta se sincronizó este teléfono, y hasta dónde se ha descargado de cada una.
export const CLAVE_CUENTA = "gym_sync_cuenta";
export const claveCursor = (userId) => `gym_sync_cursor_${userId}`;

// A partir de aquí una lista de cambios ocupa más que decir "súbelo todo".
const MAX_CAMBIOS = 500;

export function crearSincronizador(app, { storage = defaultStorage(), estadoGuardado = null, ...opciones } = {}) {
  let visto = estadoGuardado; // último estado cuyos cambios ya están en la cola
  let mezcla = null; // { antes, delta, estado } de la última mezcla
  let enCurso = null;
  let siguiente = null;
  let pausado = false;
  // Va en memoria y se escribe junto con el estado. Con dos pestañas abiertas, cada una tiene el
  // suyo: compartiéndolo, lo que descargara una quedaría por detrás del cursor de la otra, que
  // no lo vería nunca.
  let cursor = null;

  const leer = (k) => { try { return storage.getItem(k); } catch { return null; } };
  const escribirCursor = (cuenta) => {
    if (cursor && leer(claveCursor(cuenta)) !== cursor) storage.setItem(claveCursor(cuenta), cursor);
  };
  const encolar = (cambios) =>
    enqueueChange(cambios.length > MAX_CAMBIOS ? { entity: "all" } : cambios, storage).ok;

  // A la cola lo que haya cambiado desde la última vez. Devuelve si había algo. Sin cuenta no
  // hace falta: al entrar por primera vez se sube todo.
  function observar(estado) {
    if (estado === visto) return false;
    // Lo que trajo la mezcla ya está en el servidor; lo que se editó justo antes, no.
    const hasta = mezcla && estado === mezcla.estado ? mezcla.antes : estado;
    const cuenta = leer(CLAVE_CUENTA);
    const cambios = visto && cuenta ? cambiosEntre(visto, hasta) : [];
    visto = estado;
    if (cambios.length) encolar(cambios);
    if (cuenta) {
      try { escribirCursor(cuenta); } catch {}
    }
    return cambios.length > 0;
  }

  function mezclar(delta) {
    let porSubir = [];
    app.aplicar((antes) => {
      // React puede llamar dos veces a esta función: la segunda tiene que dar lo mismo.
      if (mezcla?.antes === antes && mezcla.delta === delta) return mezcla.estado;
      const r = mergeWithReport(antes, delta);
      const estado = r.state === antes ? antes : unirMismoDia(r.state);
      porSubir = [...r.toPush, ...(estado === r.state ? [] : cambiosEntre(r.state, estado))];
      mezcla = { antes, delta, estado };
      return estado;
    });
    return porSubir;
  }

  async function ciclo(client, userId) {
    const cuenta = leer(CLAVE_CUENTA);
    // Cada cuenta es de una persona: no se mezcla el historial de una en la de otra sin permiso.
    if (cuenta && cuenta !== userId) return { ok: false, reason: "other-account", error: null };

    if (cuenta) cursor ??= leer(claveCursor(userId));
    const bajada = await pullRemoteChanges(client, userId, cursor, { ...opciones, storage });
    if (!bajada.ok) return bajada;
    if (pausado) return { ok: false, reason: "busy", error: null };

    // Si no cabe se sigue igual: la mezcla añade y actualiza, no quita entrenamientos.
    if (!cuenta && app.getEstado().sessions.length) guardarPreSync(storage);
    const porSubir = mezclar(bajada.delta);
    if (!cuenta) porSubir.push({ entity: "all" });
    // Sin escribir en el teléfono, el cursor no avanza: la próxima vez se vuelve a bajar.
    if (!app.guardado()) return { ok: false, reason: "storage", error: null };
    try {
      if (porSubir.length && !encolar(porSubir)) throw new Error("la cola no cabe");
      storage.setItem(CLAVE_CUENTA, userId);
      cursor = bajada.cursor;
      escribirCursor(userId);
    } catch (error) {
      return { ok: false, reason: "storage", error };
    }

    const subida = await pushPendingChanges(client, userId, { ...opciones, storage, getState: app.getEstado });
    // Con el estado ya mezclado y subido: antes, el resumen saldría sin lo de otro teléfono.
    if (subida.reason) return subida;
    const resumen = await pushWeekSummaries(client, userId, { ...opciones, getState: app.getEstado });
    return resumen.ok ? subida : resumen;
  }

  function lanzar(client, userId) {
    enCurso = ciclo(client, userId).finally(() => { enCurso = null; });
    return enCurso;
  }

  return {
    observar,
    pendientes: () => peekOutbox(storage).length,
    // Una sola a la vez. Quien llega durante una espera a la siguiente: la que está en marcha
    // puede haber pasado ya de lo que acaba de editar.
    sincronizar(client, userId) {
      if (!enCurso) return lanzar(client, userId);
      siguiente ??= enCurso.catch(() => {}).then(() => {
        siguiente = null;
        return lanzar(client, userId);
      });
      return siguiente;
    },
    // La usuaria acepta llevar lo de este teléfono a otra cuenta: empieza de cero con ella.
    cambiarDeCuenta(userId) {
      storage.removeItem(CLAVE_CUENTA);
      storage.removeItem(claveCursor(userId));
      cursor = null;
    },
    conCuenta: () => leer(CLAVE_CUENTA) !== null,
    // Mientras se edita la rutina no se mezcla nada: lo que llegara se perdería al guardar el
    // borrador. Lo descargado se tira y se vuelve a pedir después.
    pausar(si) { pausado = si; },
  };
}
