import { createContext, useContext, useRef, useState, useEffect } from "react";
import { RUTINA_DEFAULT, DIAS } from "../constants/rutina.js";
import { getHoy, getCurrentWeekKey, getWeeksBefore, addDiasKey } from "../utils/fecha.js";
import {
  claveRegistro, claveNota, fmtPeso, progresoDia as _progresoDia, diaCompletado as _diaCompletado,
  calcular1RM as _calcular1RM, volumenDia as _volumenDia, calcularStreak,
} from "../utils/registros.js";
import { compartirResumen } from "../utils/resumen.js";
import { primeAudio, chime } from "../utils/sonido.js";
import { nuevoId, asignarIds } from "../utils/id.js";
import { materializarSesiones, docV3Vacio } from "../utils/sesiones.js";
import { generarRespaldo, validarRespaldo, normalizarRespaldo } from "../utils/respaldo.js";
import { useLocalStorage } from "../hooks/useLocalStorage.js";
import { useTimer } from "../hooks/useTimer.js";
import { useToast } from "../hooks/useToast.js";

const GymContext = createContext(null);

export function useGym() {
  const ctx = useContext(GymContext);
  if (!ctx) throw new Error("useGym debe usarse dentro de <GymProvider>");
  return ctx;
}

export function GymProvider({ children }) {
  const [rutina, setRutina] = useLocalStorage("gym_rutina", () => asignarIds(RUTINA_DEFAULT));
  const [registros, setRegistros] = useLocalStorage("gym_registros", {});
  const [tema, setTema] = useLocalStorage("gym_theme", "dark", { raw: true });
  // Dos preferencias separadas (antes iban juntas en gym_timer_enabled).
  // Migración: si existe el flag viejo, ambas lo heredan la primera vez.
  const legacyTimer = (() => {
    try { const v = localStorage.getItem("gym_timer_enabled"); return v == null ? true : JSON.parse(v); }
    catch { return true; }
  })();
  const [timerAuto, setTimerAuto] = useLocalStorage("gym_timer_auto", legacyTimer);
  const [sonido, setSonido] = useLocalStorage("gym_sonido", legacyTimer);

  // Onboarding: los usuarios que ya tienen datos NO ven la bienvenida.
  const yaUsaba = (() => {
    try { return localStorage.getItem("gym_rutina") != null || localStorage.getItem("gym_registros") != null; }
    catch { return false; }
  })();
  const [onboarded, setOnboarded] = useLocalStorage("gym_onboarded", yaUsaba);
  const [nombre, setNombre] = useLocalStorage("gym_nombre", "XIME", { raw: true });

  // Semana seleccionada (permite registrar/editar semanas pasadas — backfill).
  // Nunca se persiste: al recargar siempre arranca en la semana actual.
  const semanaActualKey = getCurrentWeekKey();
  const [semana, setSemana] = useState(semanaActualKey);
  const esSemanaActual = semana === semanaActualKey;
  const hoy = getHoy();

  function irSemana(delta) {
    const key = addDiasKey(semana, delta * 7);
    if (key > semanaActualKey) return; // no se navega al futuro
    setSemana(key);
  }
  const irASemana = (key) => { if (key <= semanaActualKey) setSemana(key); };
  const volverASemanaActual = () => setSemana(semanaActualKey);

  const [diaActivo, setDiaActivo] = useState(getHoy);
  const [vista, setVista] = useState("tracker");
  const [rutinaEdit, setRutinaEdit] = useState(null);
  const [confirmarLimpiar, setConfirmarLimpiar] = useState(false);

  // Aviso al terminar el descanso: sonido + vibración, solo si el usuario lo tiene activado (🔔).
  const onTimerFin = () => {
    if (!sonido) return;
    chime();
    try { navigator.vibrate?.([200, 100, 200]); } catch {}
  };
  const {
    timer, duracion: timerDuracion,
    iniciar: _iniciarTimer, cerrar: cerrarTimer,
    pausar: pausarTimer, reanudar: reanudarTimer, extender: extenderTimer,
  } = useTimer(90, onTimerFin);
  // Al iniciar (siempre tras un gesto del usuario) preparamos el audio para que el chime
  // pueda sonar luego aunque el navegador restrinja el autoplay.
  const iniciarTimer = (s) => { primeAudio(); _iniciarTimer(s); };
  const [toast, setToast] = useToast();

  // Refs de auto-scroll (los consume TrackerView).
  const hoyBtnRef = useRef(null);
  const ejercicioRefs = useRef([]);
  const finRef = useRef(null);

  const mostrarToast = (msg) => setToast(msg);

  // Backfill: asegura un id estable en cada ejercicio (una vez, al cargar).
  useEffect(() => {
    let cambiado = false;
    const next = JSON.parse(JSON.stringify(rutina));
    DIAS.forEach((d) => (next[d]?.ejercicios || []).forEach((e) => {
      if (!e.id) { e.id = nuevoId(); cambiado = true; }
    }));
    if (cambiado) setRutina(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Modelo de sesiones (esquema v3). En la Fase 1 es una VISTA DERIVADA de
  // (rutina, registros): gym_registros sigue siendo la fuente de verdad. Se
  // re-materializa (con debounce) y se persiste en gym_data_v3 solo si cambió.
  // `previo` conserva los snapshots históricos (renombrar/mover no reescribe el
  // pasado). La migración siembra el documento en el arranque (utils/migraciones.js).
  // En la Fase 2 el tracker pasará a escribir sesiones directamente.
  const leerV3 = () => {
    try { const raw = localStorage.getItem("gym_data_v3"); if (raw) return JSON.parse(raw); } catch {}
    return docV3Vacio();
  };
  const [datosSesiones, setDatosSesiones] = useState(leerV3);
  const prevDocRef = useRef(datosSesiones);
  const ultimoSerRef = useRef(null);
  if (ultimoSerRef.current === null) ultimoSerRef.current = JSON.stringify(prevDocRef.current);

  // Refs con los últimos datos, para el flush al desmontar (closures frescos).
  const rutinaRef = useRef(rutina); rutinaRef.current = rutina;
  const registrosRef = useRef(registros); registrosRef.current = registros;

  // Persiste `doc` en gym_data_v3 solo si cambió. Devuelve true si escribió.
  const persistirV3 = (doc) => {
    const ser = JSON.stringify(doc);
    if (ser === ultimoSerRef.current) return false; // sin cambios: no reescribir
    ultimoSerRef.current = ser;
    prevDocRef.current = doc;
    try { localStorage.setItem("gym_data_v3", ser); }
    catch { /* QuotaExceededError u otros: gym_registros (fuente de verdad) ya está a salvo */ }
    return true;
  };

  useEffect(() => {
    const t = setTimeout(() => {
      const doc = materializarSesiones({ rutina, registros, previo: prevDocRef.current });
      if (persistirV3(doc)) setDatosSesiones(doc);
    }, 400);
    return () => clearTimeout(t);
  }, [rutina, registros]);

  // Flush al desmontar (best-effort): escribe el último estado pendiente SIN setState
  // (evita updates post-unmount). No es crítico: v3 se rederiva de gym_registros.
  useEffect(() => () => {
    persistirV3(materializarSesiones({ rutina: rutinaRef.current, registros: registrosRef.current, previo: prevDocRef.current }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Claves y pesos (por id inmutable del ejercicio; ver utils/migraciones.js) ---
  const clave = (ejId, serie, tipo = "check") => claveRegistro(semana, ejId, serie, tipo);

  const getPeso = (ejId, s) => registros[clave(ejId, s, "peso")] || "";

  const getPesoAnterior = (ejId, s) => {
    const semAnt = getWeeksBefore(semana, 2)[0];
    return registros[claveRegistro(semAnt, ejId, s, "peso")] || null;
  };

  function setPeso(ejId, s, val) {
    setRegistros((prev) => {
      const next = { ...prev };
      const k = clave(ejId, s, "peso");
      if (val) next[k] = val; else delete next[k];
      return next;
    });
  }

  function ajustarPeso(ejId, s, delta) {
    const actual = getPeso(ejId, s);
    const ant = getPesoAnterior(ejId, s);
    const base = parseFloat(actual);
    const start = !isNaN(base) ? base : (ant ? parseFloat(ant) : 0);
    const nuevo = Math.max(0, (isNaN(start) ? 0 : start) + delta);
    setPeso(ejId, s, nuevo === 0 ? "" : fmtPeso(nuevo));
  }

  function propagarPeso(ejId, desde, totalSeries, valor) {
    setRegistros((prev) => {
      const next = { ...prev };
      for (let s = desde + 1; s < totalSeries; s++) {
        const k = clave(ejId, s, "peso");
        if (valor) next[k] = valor; else delete next[k];
      }
      return next;
    });
  }

  // --- Series / checks ---
  function scrollAlSiguiente(ejIdx) {
    setTimeout(() => {
      const ejs = rutina[diaActivo]?.ejercicios || [];
      const target = ejIdx + 1 < ejs.length ? ejercicioRefs.current[ejIdx + 1] : finRef.current;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 140);
  }

  function serieHecha(ejId, serie) {
    return !!registros[clave(ejId, serie, "check")];
  }

  function toggleSerie(ejId, totalSeries, clickedIdx, ejIdx) {
    const allDoneUpTo = Array.from({ length: clickedIdx + 1 }, (_, s) => s)
      .every((s) => registros[clave(ejId, s, "check")]);
    setRegistros((prev) => {
      const next = { ...prev };
      if (allDoneUpTo) {
        for (let s = clickedIdx; s < totalSeries; s++) {
          delete next[clave(ejId, s, "check")];
        }
      } else {
        for (let s = 0; s <= clickedIdx; s++) {
          next[clave(ejId, s, "check")] = true;
        }
        for (let s = clickedIdx + 1; s < totalSeries; s++) {
          delete next[clave(ejId, s, "check")];
        }
        if (timerAuto) iniciarTimer(timerDuracion);
      }
      return next;
    });
    if (!allDoneUpTo && clickedIdx === totalSeries - 1) {
      try { navigator.vibrate?.(30); } catch {}
      scrollAlSiguiente(ejIdx);
    }
  }

  function completarTodoEjercicio(ejId, totalSeries, estaCompleto, ejIdx) {
    setRegistros((prev) => {
      const next = { ...prev };
      if (estaCompleto) {
        for (let s = 0; s < totalSeries; s++) {
          delete next[clave(ejId, s, "check")];
        }
      } else {
        for (let s = 0; s < totalSeries; s++) {
          next[clave(ejId, s, "check")] = true;
        }
        if (timerAuto) iniciarTimer(timerDuracion);
      }
      return next;
    });
    if (!estaCompleto) scrollAlSiguiente(ejIdx);
  }

  // --- Notas (siguen siendo por día) ---
  const getNota = (dia) => registros[claveNota(semana, dia)] || "";
  function setNota(dia, val) {
    setRegistros((prev) => {
      const next = { ...prev };
      const k = claveNota(semana, dia);
      if (val) next[k] = val; else delete next[k];
      return next;
    });
  }

  function limpiarSemana() {
    setRegistros((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (k.startsWith(semana + "_")) delete next[k];
      });
      return next;
    });
    setConfirmarLimpiar(false);
    mostrarToast("Semana limpiada");
  }

  // --- Derivados (envuelven las utilidades puras con el estado actual) ---
  const progresoDia = (dia) => _progresoDia(registros, semana, dia, rutina);
  const diaCompletado = (dia) => _diaCompletado(registros, semana, dia, rutina);
  const volumenDia = (dia) => _volumenDia(registros, semana, dia, rutina);
  const calcular1RM = (ejId, totalSeries, reps) => _calcular1RM(registros, semana, ejId, totalSeries, reps);
  const streak = calcularStreak(registros, rutina);

  const compartir = () => compartirResumen(registros, rutina, semana, mostrarToast, nombre);

  // --- Respaldo completo (rutina + historial + preferencias) ---
  async function exportarRespaldo() {
    const { descargar } = await import("../utils/rutinaIO.js");
    const respaldo = generarRespaldo({
      rutina, // la guardada, no el draft del editor
      registros,
      prefs: { tema, timerAuto, sonido, nombre },
    });
    descargar(JSON.stringify(respaldo, null, 2), `xime-respaldo-${semanaActualKey}.json`, "application/json");
    mostrarToast("Copia de seguridad descargada ✓");
  }

  async function restaurarRespaldo(file) {
    try {
      const texto = await file.text();
      const obj = JSON.parse(texto);
      validarRespaldo(obj);
      const datos = normalizarRespaldo(obj); // respaldos v1 se migran al vuelo
      // Rollback: guardar los crudos actuales antes de pisar nada.
      try {
        localStorage.setItem(
          "gym_backup_pre_import",
          JSON.stringify({
            fecha: new Date().toISOString(),
            rutina: localStorage.getItem("gym_rutina"),
            registros: localStorage.getItem("gym_registros"),
          })
        );
      } catch {}
      setRutina(datos.rutina);
      setRegistros(datos.registros);
      if (datos.prefs) {
        if (datos.prefs.tema) setTema(datos.prefs.tema);
        if (typeof datos.prefs.timerAuto === "boolean") setTimerAuto(datos.prefs.timerAuto);
        if (typeof datos.prefs.sonido === "boolean") setSonido(datos.prefs.sonido);
        if (datos.prefs.nombre) setNombre(datos.prefs.nombre);
      }
      setOnboarded(true);
      setVista("tracker");
      setRutinaEdit(null);
      // Las sesiones v3 se reconstruyen desde los datos restaurados (los snapshots
      // salen de la rutina restaurada, no del gym_data_v3 del navegador).
      prevDocRef.current = docV3Vacio();
      ultimoSerRef.current = null;
      mostrarToast("Respaldo restaurado ✓");
    } catch (err) {
      mostrarToast(err?.message || "No se pudo leer el respaldo");
    }
  }

  // --- Onboarding: aplicar una rutina de inicio (plantilla / vacía / ejemplo / import) ---
  function iniciarConRutina(rutinaBase, { editar = false } = {}) {
    const r = asignarIds(rutinaBase);
    setRutina(r);
    const primer = DIAS.find((d) => r[d]?.ejercicios?.length > 0) || getHoy();
    setDiaActivo(primer);
    if (editar) {
      setRutinaEdit(JSON.parse(JSON.stringify(r)));
      setVista("editor");
    } else {
      setVista("tracker");
    }
  }

  // --- Navegación / edición de rutina ---
  function irAVista(v) {
    if (v === "editor") {
      setRutinaEdit(JSON.parse(JSON.stringify(rutina)));
      setVista("editor");
    } else {
      if (vista === "editor") setRutinaEdit(null);
      setVista(v);
    }
  }

  function guardarRutina() {
    const clean = JSON.parse(JSON.stringify(rutinaEdit));
    DIAS.forEach((d) => { if (clean[d]) delete clean[d]._saved; });
    // Las claves de registros van por id inmutable: renombrar o mover de día
    // no requiere migrar nada (el historial sigue al ejercicio solo).
    setRutina(clean);
    setVista("tracker");
    setRutinaEdit(null);
    mostrarToast("Rutina guardada ✓");
  }

  function cancelarEdicion() {
    setVista("tracker");
    setRutinaEdit(null);
  }

  const value = {
    // estado
    rutina, registros, semana, semanaActualKey, esSemanaActual,
    irSemana, irASemana, volverASemanaActual,
    hoy, diaActivo, setDiaActivo, vista, tema, setTema,
    timerAuto, setTimerAuto, sonido, setSonido, rutinaEdit, setRutinaEdit,
    confirmarLimpiar, setConfirmarLimpiar, toast,
    // onboarding
    onboarded, setOnboarded, nombre, setNombre, iniciarConRutina,
    // timer
    timer, timerDuracion, iniciarTimer, cerrarTimer, pausarTimer, reanudarTimer, extenderTimer,
    // refs
    hoyBtnRef, ejercicioRefs, finRef,
    // pesos / series / notas
    getPeso, getPesoAnterior, setPeso, ajustarPeso, propagarPeso,
    serieHecha, toggleSerie, completarTodoEjercicio, getNota, setNota, limpiarSemana,
    // derivados
    progresoDia, diaCompletado, volumenDia, calcular1RM, streak,
    // modelo de sesiones (v3, vista derivada — consumo futuro)
    datosSesiones,
    // acciones
    mostrarToast, compartir, irAVista, guardarRutina, cancelarEdicion,
    exportarRespaldo, restaurarRespaldo,
  };

  return <GymContext.Provider value={value}>{children}</GymContext.Provider>;
}
