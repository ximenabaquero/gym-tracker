// Respaldo completo de la app (rutina + registros + preferencias) en JSON.
// Lógica pura: generar, validar y normalizar (migrar respaldos de esquemas viejos).

import { SCHEMA_VERSION, migrarV1aV2 } from "./migraciones.js";
import { DIAS } from "../constants/rutina.js";
import { nuevoId } from "./id.js";

const APP_ID = "xime-gym-tracker";

export function generarRespaldo({ rutina, registros, prefs }) {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    rutina: rutina || {},
    registros: registros || {},
    prefs: prefs || {},
  };
}

function esObjetoPlano(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

// Lanza Error (mensaje en español) si el archivo no es un respaldo válido.
export function validarRespaldo(obj) {
  if (!esObjetoPlano(obj)) throw new Error("El archivo no es un respaldo válido");
  if (obj.app !== APP_ID) throw new Error("El archivo no es un respaldo de XIME Gym Tracker");
  const v = obj.schemaVersion;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("El respaldo no tiene versión de esquema");
  if (v > SCHEMA_VERSION) throw new Error("El respaldo es de una versión más nueva — actualiza la app");
  if (!esObjetoPlano(obj.rutina)) throw new Error("El respaldo no contiene una rutina válida");
  if (!esObjetoPlano(obj.registros)) throw new Error("El respaldo no contiene registros válidos");
  for (const val of Object.values(obj.registros)) {
    if (typeof val !== "string" && typeof val !== "boolean") {
      throw new Error("El respaldo contiene registros con formato inválido");
    }
  }
  if (obj.prefs != null && !esObjetoPlano(obj.prefs)) throw new Error("El respaldo contiene preferencias inválidas");
  return true;
}

// Deja la rutina con la forma que la app da por hecha: los 7 días presentes, con
// `ejercicios` SIEMPRE array y cada ejercicio con id estable, series y reps usables.
// `validarRespaldo` solo comprueba que sea un objeto plano, así que un respaldo
// editado a mano (o de otra versión) podía entrar con días faltantes y tumbar el
// tracker al renderizar. Nada de esto descarta datos buenos: solo rellena huecos.
export function sanearRutina(rutina) {
  const limpia = {};
  for (const dia of DIAS) {
    const orig = rutina && typeof rutina[dia] === "object" && rutina[dia] !== null ? rutina[dia] : {};
    const ejercicios = Array.isArray(orig.ejercicios) ? orig.ejercicios : [];
    // Un día que falta (o que se queda sin ejercicios) es un descanso — los mismos
    // valores que usa el importador de CSV en utils/rutinaIO.js.
    limpia[dia] = {
      label: typeof orig.label === "string" ? orig.label : "Descanso 🛌",
      color: typeof orig.color === "string" ? orig.color : "#A0A0B0",
      ejercicios: ejercicios
        .filter((e) => e && typeof e === "object" && typeof e.nombre === "string")
        .map((e) => ({
          ...e,
          id: typeof e.id === "string" && e.id ? e.id : nuevoId(),
          series: Number.isFinite(+e.series) && +e.series > 0 ? Math.floor(+e.series) : 3,
          reps: Number.isFinite(+e.reps) && +e.reps > 0 ? Math.floor(+e.reps) : 12,
        })),
    };
  }
  return limpia;
}

// Devuelve { rutina, registros, prefs } en el esquema actual (migra si es v1).
export function normalizarRespaldo(obj) {
  if (obj.schemaVersion < 2) {
    const r = migrarV1aV2({ rutina: obj.rutina, registros: obj.registros });
    return { rutina: sanearRutina(r.rutina), registros: r.registros, prefs: obj.prefs || {} };
  }
  return { rutina: sanearRutina(obj.rutina), registros: obj.registros, prefs: obj.prefs || {} };
}
