import { createContext, useContext, useRef, useState } from "react";
import { RUTINA_DEFAULT, DIAS } from "../constants/rutina.js";
import { getHoy, getCurrentWeekKey, getWeeksBefore } from "../utils/fecha.js";
import {
  claveRegistro, fmtPeso, progresoDia as _progresoDia, diaCompletado as _diaCompletado,
  calcular1RM as _calcular1RM, volumenDia as _volumenDia, calcularStreak,
} from "../utils/registros.js";
import { compartirResumen } from "../utils/resumen.js";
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
  const [rutina, setRutina] = useLocalStorage("gym_rutina", RUTINA_DEFAULT);
  const [registros, setRegistros] = useLocalStorage("gym_registros", {});
  const [tema, setTema] = useLocalStorage("gym_theme", "dark", { raw: true });
  const [timerEnabled, setTimerEnabled] = useLocalStorage("gym_timer_enabled", true);

  // La semana siempre es la actual, nunca la del localStorage.
  const semana = getCurrentWeekKey();
  const hoy = getHoy();

  const [diaActivo, setDiaActivo] = useState(getHoy);
  const [vista, setVista] = useState("tracker");
  const [rutinaEdit, setRutinaEdit] = useState(null);
  const [confirmarLimpiar, setConfirmarLimpiar] = useState(false);

  const { timer, duracion: timerDuracion, iniciar: iniciarTimer, cerrar: cerrarTimer } = useTimer(90);
  const [toast, setToast] = useToast();

  // Refs de auto-scroll (los consume TrackerView).
  const hoyBtnRef = useRef(null);
  const ejercicioRefs = useRef([]);
  const finRef = useRef(null);

  const mostrarToast = (msg) => setToast(msg);

  // --- Claves y pesos ---
  const clave = (dia, ejercicio, serie, tipo = "check") =>
    claveRegistro(semana, dia, ejercicio, serie, tipo);

  const getPeso = (dia, ej, s) => registros[clave(dia, ej, s, "peso")] || "";

  const getPesoAnterior = (dia, ejNombre, s) => {
    const semAnt = getWeeksBefore(semana, 2)[0];
    return registros[`${semAnt}_${dia}_${ejNombre}_${s}_peso`] || null;
  };

  function setPeso(dia, ej, s, val) {
    setRegistros((prev) => {
      const next = { ...prev };
      const k = clave(dia, ej, s, "peso");
      if (val) next[k] = val; else delete next[k];
      return next;
    });
  }

  function ajustarPeso(dia, ej, s, delta) {
    const actual = getPeso(dia, ej, s);
    const ant = getPesoAnterior(dia, ej, s);
    const base = parseFloat(actual);
    const start = !isNaN(base) ? base : (ant ? parseFloat(ant) : 0);
    const nuevo = Math.max(0, (isNaN(start) ? 0 : start) + delta);
    setPeso(dia, ej, s, nuevo === 0 ? "" : fmtPeso(nuevo));
  }

  function propagarPeso(dia, ejNombre, desde, totalSeries, valor) {
    setRegistros((prev) => {
      const next = { ...prev };
      for (let s = desde + 1; s < totalSeries; s++) {
        const k = clave(dia, ejNombre, s, "peso");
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

  function serieHecha(ejercicio, serie) {
    return !!registros[clave(diaActivo, ejercicio, serie, "check")];
  }

  function toggleSerie(ejercicio, totalSeries, clickedIdx, ejIdx) {
    const allDoneUpTo = Array.from({ length: clickedIdx + 1 }, (_, s) => s)
      .every((s) => registros[clave(diaActivo, ejercicio, s, "check")]);
    setRegistros((prev) => {
      const next = { ...prev };
      if (allDoneUpTo) {
        for (let s = clickedIdx; s < totalSeries; s++) {
          delete next[clave(diaActivo, ejercicio, s, "check")];
        }
      } else {
        for (let s = 0; s <= clickedIdx; s++) {
          next[clave(diaActivo, ejercicio, s, "check")] = true;
        }
        for (let s = clickedIdx + 1; s < totalSeries; s++) {
          delete next[clave(diaActivo, ejercicio, s, "check")];
        }
        if (timerEnabled) iniciarTimer(timerDuracion);
      }
      return next;
    });
    if (!allDoneUpTo && clickedIdx === totalSeries - 1) {
      try { navigator.vibrate?.(30); } catch {}
      scrollAlSiguiente(ejIdx);
    }
  }

  function completarTodoEjercicio(ejercicio, totalSeries, estaCompleto, ejIdx) {
    setRegistros((prev) => {
      const next = { ...prev };
      if (estaCompleto) {
        for (let s = 0; s < totalSeries; s++) {
          delete next[clave(diaActivo, ejercicio, s, "check")];
        }
      } else {
        for (let s = 0; s < totalSeries; s++) {
          next[clave(diaActivo, ejercicio, s, "check")] = true;
        }
        if (timerEnabled) iniciarTimer(timerDuracion);
      }
      return next;
    });
    if (!estaCompleto) scrollAlSiguiente(ejIdx);
  }

  // --- Notas ---
  const getNota = (dia) => registros[`${semana}_${dia}_nota`] || "";
  function setNota(dia, val) {
    setRegistros((prev) => {
      const next = { ...prev };
      const k = `${semana}_${dia}_nota`;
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
  const calcular1RM = (ej, totalSeries, reps) => _calcular1RM(registros, semana, diaActivo, ej, totalSeries, reps);
  const streak = calcularStreak(registros, rutina);

  const compartir = () => compartirResumen(registros, rutina, semana, mostrarToast);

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
    rutina, registros, semana, hoy, diaActivo, setDiaActivo, vista, tema, setTema,
    timerEnabled, setTimerEnabled, rutinaEdit, setRutinaEdit,
    confirmarLimpiar, setConfirmarLimpiar, toast,
    // timer
    timer, timerDuracion, iniciarTimer, cerrarTimer,
    // refs
    hoyBtnRef, ejercicioRefs, finRef,
    // pesos / series / notas
    getPeso, getPesoAnterior, setPeso, ajustarPeso, propagarPeso,
    serieHecha, toggleSerie, completarTodoEjercicio, getNota, setNota, limpiarSemana,
    // derivados
    progresoDia, diaCompletado, volumenDia, calcular1RM, streak,
    // acciones
    mostrarToast, compartir, irAVista, guardarRutina, cancelarEdicion,
  };

  return <GymContext.Provider value={value}>{children}</GymContext.Provider>;
}
