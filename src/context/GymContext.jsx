import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { getHoy, addDiasKey, fechaDeDia } from "../utils/fecha.js";
import { fmtPeso } from "../utils/formato.js";
import { rutinaActiva } from "../utils/esquemaV2.js";
import { cerrarSesionesPasadas } from "../utils/sesionActiva.js";
import { prepararParaGuardar, hayCambiosSinGuardar, conVinculo, conRutinaActiva } from "../utils/rutinaEdicion.js";
// Todas las lecturas y escrituras de entrenamiento pasan por el almacén: el contexto no
// recorre las sesiones por su cuenta.
import * as almacen from "../utils/almacen.js";
import { recordsHistoricos, recordsAntesDe, recordDeLaSemana } from "../utils/records.js";
import { compartirResumen } from "../utils/resumen.js";
import { primeAudio, chime } from "../utils/sonido.js";
import { generarRespaldo, validarRespaldo, normalizarRespaldo } from "../utils/respaldo.js";
import { guardarPreImport } from "../utils/persistenciaV2.js";
import { conCopiaEncima } from "../services/sync/cambios.js";
import { useEstado } from "../hooks/useEstado.js";
import { useSincronizacion } from "../hooks/useSincronizacion.js";
import { useLocalStorage } from "../hooks/useLocalStorage.js";
import { useTimer } from "../hooks/useTimer.js";
import { useJornada } from "../hooks/useJornada.js";
import { useToast } from "../hooks/useToast.js";

// Tres contextos, un solo provider:
//
//   GymContext      — rutina, sesiones, semana, acciones… Cambia cuando cambian los datos.
//   DescansoContext — el objeto `timer`, que TICKEA 4 veces por segundo mientras corre.
//   NubeContext     — la cuenta y la sincronización, que cambia con cada subida.
//
// Están separados a propósito: si el timer viviera en GymContext, cada tick cambiaría
// el valor del contexto y re-renderizaría el árbol entero (todas las tarjetas de
// ejercicio, el resumen semanal…) 4 veces por segundo durante cada descanso. Quien
// solo necesita saber SI hay un descanso abierto usa `hayDescanso` (booleano, en
// GymContext); solo el panel del timer se suscribe a la cuenta atrás.
const GymContext = createContext(null);
const DescansoContext = createContext(null);
const NubeContext = createContext(null);

export function useGym() {
  const ctx = useContext(GymContext);
  if (!ctx) throw new Error("useGym debe usarse dentro de <GymProvider>");
  return ctx;
}

// Cuenta atrás del descanso. Solo para quien la muestra (TimerPanel): re-renderiza
// con cada tick.
export function useDescanso() {
  const ctx = useContext(DescansoContext);
  if (!ctx) throw new Error("useDescanso debe usarse dentro de <GymProvider>");
  return ctx;
}

// Cuenta y sincronización de los entrenamientos (hooks/useSincronizacion.js).
export function useNube() {
  const ctx = useContext(NubeContext);
  if (!ctx) throw new Error("useNube debe usarse dentro de <GymProvider>");
  return ctx;
}

export function GymProvider({ children }) {
  // `estado` es TODO el entrenamiento (esquemaV2.js): la rutina, las sesiones y los ajustes.
  const {
    estado, setEstado, fallo: falloGuardado, existia, jornadaInicial,
    aplicarRemoto, getEstado, estaGuardado, estadoGuardado,
  } = useEstado();
  const rutina = rutinaActiva(estado);
  const ajustes = estado.userSettings;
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
  const [onboarded, setOnboarded] = useLocalStorage("gym_onboarded", existia);
  const [nombre, setNombre] = useLocalStorage("gym_nombre", "XIME", { raw: true });
  // RIR (repeticiones en reserva): apagado por defecto. Es un concepto avanzado y la
  // fila de serie ya va justa en el móvil; quien no lo use no lo ve nunca.
  const [rirActivo, setRirActivo] = useLocalStorage("gym_rir", false);

  // Semana seleccionada (permite registrar/editar semanas pasadas — backfill).
  // Nunca se persiste: al recargar siempre arranca en la semana actual.
  const [semana, setSemana] = useState(jornadaInicial.semana);
  const [diaActivo, setDiaActivo] = useState(jornadaInicial.dia);
  // "Hoy" y "esta semana" salen de la jornada, que se mantiene al día con la app abierta
  // (la PWA se retoma días después sin recargar). Al cambiar, la vista salta a hoy como si
  // se acabara de abrir, salvo que se esté rellenando una semana pasada a propósito.
  const { semana: semanaActualKey, dia: hoy } = useJornada(
    (j) => almacen.ultimaSerieDeDia(estado, j.semana, j.dia),
    (nueva, anterior) => {
      // Lo que quedó a medias ayer deja de estar en curso.
      const ahora = new Date().toISOString();
      setEstado((e) => cerrarSesionesPasadas(e, fechaDeDia(nueva.semana, nueva.dia), ahora));
      if (semana !== anterior.semana) return;
      setSemana(nueva.semana);
      setDiaActivo(nueva.dia);
    },
    jornadaInicial
  );
  const fechaHoy = fechaDeDia(semanaActualKey, hoy);
  const esSemanaActual = semana === semanaActualKey;

  const irSemana = useCallback((delta) => {
    const key = addDiasKey(semana, delta * 7);
    if (key > semanaActualKey) return; // no se navega al futuro
    setSemana(key);
  }, [semana, semanaActualKey]);
  const irASemana = useCallback((key) => { if (key <= semanaActualKey) setSemana(key); }, [semanaActualKey]);
  const volverASemanaActual = useCallback(() => setSemana(semanaActualKey), [semanaActualKey]);

  const [vista, setVista] = useState("tracker");
  const [rutinaEdit, setRutinaEdit] = useState(null);
  // Pestaña a la que se quería ir con cambios de rutina sin guardar, o null.
  const [salidaPendiente, setSalidaPendiente] = useState(null);
  const [confirmarLimpiar, setConfirmarLimpiar] = useState(false);

  const nube = useSincronizacion({
    estado, estadoGuardado, getEstado, aplicarRemoto, estaGuardado,
    // Con el editor abierto no se mezcla nada: guardar el borrador pisaría la rutina que llegara.
    pausada: vista === "editor",
    // Teléfono nuevo que entra en su cuenta: con el historial ya aquí, sobra la bienvenida.
    // Aunque algo no se haya podido subir: lo que importa aquí es lo que ha llegado.
    alSincronizar: () => { if (getEstado().sessions.length) setOnboarded(true); },
  });
  const { conCuenta } = nube;

  // Aviso al terminar el descanso: sonido + vibración, solo si el usuario lo tiene activado (🔔).
  // No hace falta memoizarlo: useTimer lo guarda en una ref.
  const onTimerFin = () => {
    if (!sonido) return;
    chime();
    try { navigator.vibrate?.([200, 100, 200]); } catch {}
  };
  const {
    timer, duracion: timerDuracion,
    iniciar: _iniciarTimer, cerrar: cerrarTimer,
    pausar: pausarTimer, reanudar: reanudarTimer, extender: extenderTimer,
  } = useTimer(ajustes.defaultRestSeconds, onTimerFin);
  // Al iniciar (siempre tras un gesto del usuario) preparamos el audio para que el chime
  // pueda sonar luego aunque el navegador restrinja el autoplay.
  const iniciarTimer = useCallback((s) => { primeAudio(); _iniciarTimer(s); }, [_iniciarTimer]);
  // Booleano estable para el layout (el hueco inferior de la TabBar): cambia al abrir
  // y cerrar el descanso, no en cada tick.
  const hayDescanso = !!timer;
  const [toast, setToast] = useToast();

  // Refs de auto-scroll (los consume TrackerView).
  const hoyBtnRef = useRef(null);
  const ejercicioRefs = useRef([]);
  const finRef = useRef(null);

  const mostrarToast = useCallback((msg) => setToast(msg), [setToast]);

  // --- Lo que se ve de la semana elegida ---
  // Cada día como se pinta: la sesión si la hay, o lo que toca según la rutina.
  const dias = useMemo(() => almacen.vistaDeSemana(estado, semana), [estado, semana]);
  const progresoDia = useCallback((dia) => almacen.progresoDeDia(dias[dia]), [dias]);
  const diaCompletado = useCallback((dia) => almacen.diaCompletado(dias[dia]), [dias]);
  const volumenDia = useCallback((dia) => almacen.volumenDeDia(dias[dia]), [dias]);
  // Minutos que duró la sesión, o null si no se puede saber de verdad.
  const duracionDia = useCallback((dia) => almacen.duracionDeDia(dias[dia]), [dias]);
  // Recorre todas las sesiones: sin memo se recalcularía en cada render del provider.
  const streak = useMemo(() => almacen.rachaSemanal(estado, semanaActualKey), [estado, semanaActualKey]);

  // --- Escribir en la sesión del día ---
  // Solo se dejan horas cuando de VERDAD estás entrenando: semana actual y día de hoy.
  // Rellenar un día pasado no debe fabricar una duración de sesión.
  const entrenandoAhora = esSemanaActual && diaActivo === hoy;

  // `escribir(estado, ctx)` es una escritura pura del almacén. La hora se toma aquí, FUERA
  // del updater: React puede invocarlo dos veces.
  const editarSesion = useCallback((escribir, dia = diaActivo) => {
    const ctx = { semana, dia, fechaHoy, ahora: new Date().toISOString(), enVivo: entrenandoAhora };
    setEstado((prev) => escribir(prev, ctx));
  }, [semana, diaActivo, fechaHoy, entrenandoAhora, setEstado]);

  const setPeso = useCallback(
    (clave, serie, val) => editarSesion((e, ctx) => almacen.conPeso(e, ctx, clave, serie, val)), [editarSesion]);
  // Repeticiones REALES. Vaciarlas significa "las que marcaba la rutina" (y es lo que hace
  // que el volumen salga estimado).
  const setReps = useCallback(
    (clave, serie, val) => editarSesion((e, ctx) => almacen.conReps(e, ctx, clave, serie, val)), [editarSesion]);
  const setRir = useCallback(
    (clave, serie, val) => editarSesion((e, ctx) => almacen.conRir(e, ctx, clave, serie, val)), [editarSesion]);
  const propagarPeso = useCallback(
    (clave, desde, valor) => editarSesion((e, ctx) => almacen.conPesoPropagado(e, ctx, clave, desde, valor)), [editarSesion]);
  const setNota = useCallback(
    (dia, val) => editarSesion((e, ctx) => almacen.conNota(e, ctx, val), dia), [editarSesion]);

  const buscarEjercicio = useCallback(
    (clave) => dias[diaActivo].exercises.find((e) => e.exerciseKey === clave), [dias, diaActivo]);

  // Botones − y +: parten del peso anotado o, si no hay, del de la semana anterior.
  const ajustarPeso = useCallback((clave, serie, delta) => {
    const s = buscarEjercicio(clave)?.sets.find((x) => x.setIndex === serie);
    const nuevo = Math.max(0, (s?.weight ?? s?.pesoAnterior ?? 0) + delta);
    setPeso(clave, serie, nuevo === 0 ? "" : fmtPeso(nuevo));
  }, [buscarEjercicio, setPeso]);

  const scrollAlSiguiente = useCallback((ejIdx) => {
    const total = dias[diaActivo].exercises.length;
    setTimeout(() => {
      const target = ejIdx + 1 < total ? ejercicioRefs.current[ejIdx + 1] : finRef.current;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 140);
  }, [dias, diaActivo]);

  // Tocar el círculo N significa "he hecho hasta N", y volver a tocarlo "no he hecho nada
  // desde N". Los efectos (descanso, vibración, scroll) van FUERA del updater: React
  // puede invocarlo dos veces y arrancaría el timer por duplicado.
  const toggleSerie = useCallback((clave, serie, ejIdx) => {
    const ej = buscarEjercicio(clave);
    if (!ej) return;
    const desmarca = almacen.completasHasta(ej, serie);
    editarSesion((e, ctx) => (desmarca ? almacen.sinSeriesDesde : almacen.conSeriesMarcadasHasta)(e, ctx, clave, serie));
    if (desmarca) return;
    if (timerAuto) iniciarTimer(ej.restSeconds ?? undefined);
    if (serie === ej.sets[ej.sets.length - 1].setIndex) {
      try { navigator.vibrate?.(30); } catch {}
      scrollAlSiguiente(ejIdx);
    }
  }, [buscarEjercicio, editarSesion, timerAuto, iniciarTimer, scrollAlSiguiente]);

  const completarTodoEjercicio = useCallback((clave, estaCompleto, ejIdx) => {
    editarSesion((e, ctx) => (estaCompleto ? almacen.sinEjercicio : almacen.conEjercicioCompleto)(e, ctx, clave));
    if (estaCompleto) return;
    if (timerAuto) iniciarTimer(buscarEjercicio(clave)?.restSeconds ?? undefined);
    scrollAlSiguiente(ejIdx);
  }, [buscarEjercicio, editarSesion, timerAuto, iniciarTimer, scrollAlSiguiente]);

  const limpiarSemana = useCallback(() => {
    const ahora = new Date().toISOString();
    setEstado((prev) => almacen.sinSemana(prev, semana, ahora));
    setConfirmarLimpiar(false);
    mostrarToast("Semana limpiada");
  }, [semana, setEstado, mostrarToast]);

  // Cuántos días por semana mantienen la racha. Las semanas anteriores no cambian.
  const setMetaSemanal = useCallback((n) => {
    const ahora = new Date().toISOString();
    setEstado((prev) => almacen.conMetaSemanal(prev, n, semanaActualKey, ahora));
  }, [semanaActualKey, setEstado]);

  // --- Récords personales ---
  // Una sola pasada sobre las sesiones que alimenta tanto las sparklines del historial
  // como los récords, para que nunca se contradigan.
  const indiceMaxPesos = useMemo(() => almacen.indiceMaxPesos(estado), [estado]);
  const records = useMemo(() => recordsHistoricos(indiceMaxPesos), [indiceMaxPesos]);
  const recordsPrevios = useMemo(() => recordsAntesDe(indiceMaxPesos, semana), [indiceMaxPesos, semana]);
  // ¿Este ejercicio batió su marca en la semana que se está viendo?
  // null, o { peso, anterior }.
  const recordDeSemana = useCallback(
    (ejId) => recordDeLaSemana(indiceMaxPesos, semana, ejId, recordsPrevios),
    [indiceMaxPesos, semana, recordsPrevios]
  );

  const compartir = useCallback(
    () => compartirResumen(estado, semana, mostrarToast, nombre, semanaActualKey),
    [estado, semana, mostrarToast, nombre, semanaActualKey]
  );

  // --- Respaldo completo (rutina + historial + preferencias) ---
  const exportarRespaldo = useCallback(async () => {
    const { descargar } = await import("../utils/rutinaIO.js");
    const respaldo = generarRespaldo({
      estado, // con la rutina guardada, no el borrador del editor
      prefs: { tema, timerAuto, sonido, nombre, rir: rirActivo },
    });
    descargar(JSON.stringify(respaldo, null, 2), `xime-respaldo-${semanaActualKey}.json`, "application/json");
    mostrarToast("Copia de seguridad descargada ✓");
  }, [estado, tema, timerAuto, sonido, nombre, rirActivo, semanaActualKey, mostrarToast]);

  const restaurarRespaldo = useCallback(async (file) => {
    try {
      const texto = await file.text();
      const obj = JSON.parse(texto);
      validarRespaldo(obj);
      const datos = normalizarRespaldo(obj); // las copias antiguas se migran al vuelo
      guardarPreImport(); // lo que había, por si se restauró el archivo equivocado
      const copia = cerrarSesionesPasadas(datos.estado, fechaHoy, new Date().toISOString());
      const sincronizado = conCuenta();
      setEstado((prev) => (sincronizado ? conCopiaEncima(prev, copia) : copia));
      if (datos.prefs) {
        if (datos.prefs.tema) setTema(datos.prefs.tema);
        if (typeof datos.prefs.timerAuto === "boolean") setTimerAuto(datos.prefs.timerAuto);
        if (typeof datos.prefs.sonido === "boolean") setSonido(datos.prefs.sonido);
        if (datos.prefs.nombre) setNombre(datos.prefs.nombre);
        if (typeof datos.prefs.rir === "boolean") setRirActivo(datos.prefs.rir);
      }
      setOnboarded(true);
      setVista("tracker");
      setRutinaEdit(null);
      mostrarToast("Respaldo restaurado ✓");
    } catch (err) {
      mostrarToast(err?.message || "No se pudo leer el respaldo");
    }
  }, [fechaHoy, conCuenta, setEstado, setTema, setTimerAuto, setSonido, setNombre, setRirActivo, setOnboarded, mostrarToast]);

  // --- Onboarding: aplicar una rutina de inicio (plantilla / vacía / ejemplo / import) ---
  const iniciarConRutina = useCallback((nueva, { editar = false } = {}) => {
    const ahora = new Date().toISOString();
    const r = prepararParaGuardar(nueva, ahora);
    setEstado((prev) => conRutinaActiva(
      // Sin entrenos, la rutina de ejemplo con la que arranca la app no pinta nada.
      prev.sessions.length ? prev : { ...prev, routines: [] }, r, fechaHoy, ahora));
    const primer = r.days.find((d) => d.exercises.length > 0)?.weekday || getHoy();
    setDiaActivo(primer);
    if (editar) {
      setRutinaEdit(r);
      setVista("editor");
    } else {
      setVista("tracker");
    }
  }, [fechaHoy, setEstado]);

  // --- Navegación / edición de rutina ---
  const irAVista = useCallback((v) => {
    if (v === vista) return; // tocar "Rutina" estando en Rutina reiniciaba el borrador
    if (v === "editor") {
      setRutinaEdit(rutina); // el editor no lo muta
      setVista("editor");
      return;
    }
    if (vista === "editor") {
      // Con cambios sin guardar se pregunta antes de salir (ver SalirSinGuardar).
      if (hayCambiosSinGuardar(rutina, rutinaEdit)) { setSalidaPendiente(v); return; }
      setRutinaEdit(null);
    }
    setVista(v);
  }, [rutina, rutinaEdit, vista]);

  const cerrarEditor = useCallback((destino) => {
    setSalidaPendiente(null);
    setRutinaEdit(null);
    setVista(destino);
  }, []);

  const guardarRutina = useCallback(() => {
    // El historial va por exerciseKey: renombrar o mover de día no lo separa. Solo la sesión
    // de hoy sigue los cambios; las anteriores se quedan como fueron.
    const ahora = new Date().toISOString();
    const guardada = prepararParaGuardar(rutinaEdit, ahora);
    setEstado((prev) => conRutinaActiva(prev, guardada, fechaHoy, ahora));
    cerrarEditor(salidaPendiente || "tracker");
    mostrarToast("Rutina guardada ✓");
  }, [rutinaEdit, salidaPendiente, fechaHoy, setEstado, cerrarEditor, mostrarToast]);

  const cancelarEdicion = useCallback(
    () => cerrarEditor(salidaPendiente || "tracker"),
    [cerrarEditor, salidaPendiente]
  );
  const seguirEditando = useCallback(() => setSalidaPendiente(null), []);

  // Desde la guía de hoy, que se puede abrir con el editor a medias: va también al
  // borrador, o al guardarlo se perdería el vínculo.
  const vincularAlCatalogo = useCallback((clave, libraryId) => {
    const ahora = new Date().toISOString();
    setEstado((prev) => conRutinaActiva(
      prev, { ...conVinculo(rutinaActiva(prev), clave, libraryId), updatedAt: ahora }, fechaHoy, ahora));
    setRutinaEdit((r) => r && conVinculo(r, clave, libraryId));
  }, [fechaHoy, setEstado]);

  const valor = useMemo(() => ({
    // estado
    estado, rutina, ajustes, dias, semana, semanaActualKey, esSemanaActual,
    irSemana, irASemana, volverASemanaActual,
    hoy, diaActivo, setDiaActivo, vista, tema, setTema,
    rutinaEdit, setRutinaEdit, salidaPendiente, falloGuardado,
    confirmarLimpiar, setConfirmarLimpiar, toast,
    // onboarding
    onboarded, setOnboarded, nombre, setNombre, iniciarConRutina,
    // descanso: solo lo que NO tickea (la cuenta atrás va en useDescanso)
    hayDescanso, timerDuracion, iniciarTimer,
    // refs
    hoyBtnRef, ejercicioRefs, finRef,
    // pesos / series / notas
    setPeso, ajustarPeso, propagarPeso, setReps, setRir, rirActivo, setRirActivo,
    toggleSerie, completarTodoEjercicio, setNota, limpiarSemana, setMetaSemanal,
    // derivados
    progresoDia, diaCompletado, volumenDia, duracionDia, streak,
    // récords personales
    indiceMaxPesos, records, recordDeSemana,
    // acciones
    mostrarToast, compartir, irAVista, guardarRutina, cancelarEdicion, seguirEditando, vincularAlCatalogo,
    exportarRespaldo, restaurarRespaldo,
  }), [
    estado, rutina, ajustes, dias, semana, semanaActualKey, esSemanaActual,
    irSemana, irASemana, volverASemanaActual,
    hoy, diaActivo, vista, tema, setTema, rutinaEdit, salidaPendiente, falloGuardado,
    confirmarLimpiar, toast,
    onboarded, setOnboarded, nombre, setNombre, iniciarConRutina,
    hayDescanso, timerDuracion, iniciarTimer,
    setPeso, ajustarPeso, propagarPeso, setReps, setRir, rirActivo, setRirActivo,
    toggleSerie, completarTodoEjercicio, setNota, limpiarSemana, setMetaSemanal,
    progresoDia, diaCompletado, volumenDia, duracionDia, streak,
    indiceMaxPesos, records, recordDeSemana,
    mostrarToast, compartir, irAVista, guardarRutina, cancelarEdicion, seguirEditando, vincularAlCatalogo,
    exportarRespaldo, restaurarRespaldo,
  ]);

  const valorDescanso = useMemo(() => ({
    timer, timerDuracion, iniciarTimer, cerrarTimer,
    pausarTimer, reanudarTimer, extenderTimer,
    timerAuto, setTimerAuto, sonido, setSonido,
  }), [
    timer, timerDuracion, iniciarTimer, cerrarTimer,
    pausarTimer, reanudarTimer, extenderTimer,
    timerAuto, setTimerAuto, sonido, setSonido,
  ]);

  return (
    <GymContext.Provider value={valor}>
      <NubeContext.Provider value={nube}>
        <DescansoContext.Provider value={valorDescanso}>{children}</DescansoContext.Provider>
      </NubeContext.Provider>
    </GymContext.Provider>
  );
}
