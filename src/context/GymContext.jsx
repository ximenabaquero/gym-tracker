import { createContext, useCallback, useContext, useMemo, useRef, useState, useEffect } from "react";
import { RUTINA_DEFAULT, DIAS } from "../constants/rutina.js";
import { getHoy, getCurrentWeekKey, addDiasKey } from "../utils/fecha.js";
import { fmtPeso } from "../utils/formato.js";
// Todas las lecturas y escrituras de entrenamiento pasan por el almacén: el contexto
// ya no construye ni conoce ninguna clave de localStorage.
import * as almacen from "../utils/almacen.js";
import { recordsHistoricos, recordsAntesDe, recordDeLaSemana } from "../utils/records.js";
import { compartirResumen } from "../utils/resumen.js";
import { primeAudio, chime } from "../utils/sonido.js";
import { nuevoId, asignarIds } from "../utils/id.js";
import { materializarSesiones, docV3Vacio } from "../utils/sesiones.js";
import { comprimirDoc, leerDoc } from "../utils/compacto.js";
import { generarRespaldo, validarRespaldo, normalizarRespaldo } from "../utils/respaldo.js";
import { useLocalStorage } from "../hooks/useLocalStorage.js";
import { useTimer } from "../hooks/useTimer.js";
import { useToast } from "../hooks/useToast.js";

// Dos contextos, un solo provider:
//
//   GymContext      — rutina, registros, semana, acciones… Cambia cuando cambian los datos.
//   DescansoContext — el objeto `timer`, que TICKEA 4 veces por segundo mientras corre.
//
// Están separados a propósito: si el timer viviera en GymContext, cada tick cambiaría
// el valor del contexto y re-renderizaría el árbol entero (todas las tarjetas de
// ejercicio, el resumen semanal…) 4 veces por segundo durante cada descanso. Quien
// solo necesita saber SI hay un descanso abierto usa `hayDescanso` (booleano, en
// GymContext); solo el panel del timer se suscribe a la cuenta atrás.
const GymContext = createContext(null);
const DescansoContext = createContext(null);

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
  // RIR (repeticiones en reserva): apagado por defecto. Es un concepto avanzado y la
  // fila de serie ya va justa en el móvil; quien no lo use no lo ve nunca.
  const [rirActivo, setRirActivo] = useLocalStorage("gym_rir", false);

  // Semana seleccionada (permite registrar/editar semanas pasadas — backfill).
  // Nunca se persiste: al recargar siempre arranca en la semana actual.
  const semanaActualKey = getCurrentWeekKey();
  const [semana, setSemana] = useState(semanaActualKey);
  const esSemanaActual = semana === semanaActualKey;
  const hoy = getHoy();

  const irSemana = useCallback((delta) => {
    const key = addDiasKey(semana, delta * 7);
    if (key > semanaActualKey) return; // no se navega al futuro
    setSemana(key);
  }, [semana, semanaActualKey]);
  const irASemana = useCallback((key) => { if (key <= semanaActualKey) setSemana(key); }, [semanaActualKey]);
  const volverASemanaActual = useCallback(() => setSemana(semanaActualKey), [semanaActualKey]);

  const [diaActivo, setDiaActivo] = useState(getHoy);
  const [vista, setVista] = useState("tracker");
  const [rutinaEdit, setRutinaEdit] = useState(null);
  const [confirmarLimpiar, setConfirmarLimpiar] = useState(false);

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
  } = useTimer(90, onTimerFin);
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
  // `leerDoc` acepta tanto el formato compacto (v4) como el verboso anterior: si la
  // migracion no llego a correr, o fallo, la app sigue leyendo igual.
  const leerV3 = () => {
    try { const raw = localStorage.getItem("gym_data_v3"); if (raw) return leerDoc(JSON.parse(raw)); } catch {}
    return docV3Vacio();
  };
  // El documento inicial y su serialización se calculan UNA vez, en el initializer,
  // en vez de asignar la ref durante el render (no es seguro con render concurrente).
  // Cuando restaurarRespaldo pone ultimoSerRef a null, el efecto ve `ser !== null` y
  // re-materializa, que es justo lo que se busca ahí.
  const [inicialV3] = useState(() => {
    const doc = leerV3();
    // La firma se calcula sobre la forma COMPACTA, que es la que acaba en localStorage:
    // asi la comparacion "no ha cambiado, no reescribas" sigue siendo valida.
    return { doc, ser: JSON.stringify(comprimirDoc(doc)) };
  });
  const [datosSesiones, setDatosSesiones] = useState(inicialV3.doc);
  const prevDocRef = useRef(inicialV3.doc);
  const ultimoSerRef = useRef(inicialV3.ser);

  // Consistencia eventual (≤400 ms): gym_data_v3 es una VISTA DERIVADA; gym_registros
  // (fuente de verdad) se escribe síncrono, y v3 se re-materializa con debounce. Al
  // desmontar se cancela el timer pendiente A PROPÓSITO (no hay flush): v3 puede quedar
  // hasta 400 ms atrasado sin pérdida de datos y se repara en el siguiente montaje. Un
  // flush en unmount arriesgaría escrituras obsoletas (tras restaurar/otra pestaña/transición).
  useEffect(() => {
    const t = setTimeout(() => {
      const doc = materializarSesiones({ rutina, registros, previo: prevDocRef.current });
      const ser = JSON.stringify(comprimirDoc(doc)); // se guarda compacto (~80% menos)
      if (ser === ultimoSerRef.current) return; // sin cambios: no reescribir
      ultimoSerRef.current = ser;
      prevDocRef.current = doc;
      setDatosSesiones(doc);
      try { localStorage.setItem("gym_data_v3", ser); }
      catch { /* QuotaExceededError u otros: gym_registros (fuente de verdad) ya está a salvo */ }
    }, 400);
    return () => clearTimeout(t);
  }, [rutina, registros]);

  // --- Pesos (por id inmutable del ejercicio; ver utils/migraciones.js) ---
  const getPeso = useCallback((ejId, s) => almacen.pesoDeSerie(registros, semana, ejId, s), [registros, semana]);

  const getPesoAnterior = useCallback(
    (ejId, s) => almacen.pesoDeLaSemanaAnterior(registros, semana, ejId, s),
    [registros, semana]
  );

  const setPeso = useCallback((ejId, s, val) => {
    setRegistros((prev) => almacen.conPeso(prev, semana, ejId, s, val));
  }, [semana, setRegistros]);

  const ajustarPeso = useCallback((ejId, s, delta) => {
    const actual = getPeso(ejId, s);
    const ant = getPesoAnterior(ejId, s);
    const base = parseFloat(actual);
    const start = !isNaN(base) ? base : (ant ? parseFloat(ant) : 0);
    const nuevo = Math.max(0, (isNaN(start) ? 0 : start) + delta);
    setPeso(ejId, s, nuevo === 0 ? "" : fmtPeso(nuevo));
  }, [getPeso, getPesoAnterior, setPeso]);

  const propagarPeso = useCallback((ejId, desde, totalSeries, valor) => {
    setRegistros((prev) => almacen.conPesoPropagado(prev, semana, ejId, desde, totalSeries, valor));
  }, [semana, setRegistros]);

  // --- Series / checks ---
  const scrollAlSiguiente = useCallback((ejIdx) => {
    setTimeout(() => {
      const ejs = rutina[diaActivo]?.ejercicios || [];
      const target = ejIdx + 1 < ejs.length ? ejercicioRefs.current[ejIdx + 1] : finRef.current;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 140);
  }, [rutina, diaActivo]);

  const serieHecha = useCallback(
    (ejId, serie) => almacen.serieCompletada(registros, semana, ejId, serie),
    [registros, semana]
  );

  // Repeticiones REALES de una serie: null cuando no se anotaron, que significa
  // "las que marcaba la rutina" (y es lo que hace que el volumen salga estimado).
  const getReps = useCallback(
    (ejId, serie) => almacen.repsDeSerie(registros, semana, ejId, serie),
    [registros, semana]
  );

  const setReps = useCallback((ejId, serie, val) => {
    setRegistros((prev) => almacen.conReps(prev, semana, ejId, serie, val));
  }, [semana, setRegistros]);

  const getRir = useCallback(
    (ejId, serie) => almacen.rirDeSerie(registros, semana, ejId, serie),
    [registros, semana]
  );

  const setRir = useCallback((ejId, serie, val) => {
    setRegistros((prev) => almacen.conRir(prev, semana, ejId, serie, val));
  }, [semana, setRegistros]);

  // Solo se deja marca de tiempo cuando de VERDAD estás entrenando: semana actual y
  // día de hoy. Rellenar un día pasado no debe fabricar una duración de sesión.
  const entrenandoAhora = esSemanaActual && diaActivo === hoy;

  // Tocar el círculo N significa "he hecho hasta N", y volver a tocarlo "no he hecho nada
  // desde N". Los efectos (descanso, vibración, scroll) van FUERA del updater: React
  // puede invocarlo dos veces y arrancaría el timer por duplicado.
  const toggleSerie = useCallback((ejId, totalSeries, clickedIdx, ejIdx) => {
    const desmarca = almacen.completasHasta(registros, semana, ejId, clickedIdx);
    const ahora = Date.now(); // fuera del updater: este debe ser puro
    setRegistros((prev) => {
      const next = desmarca
        ? almacen.sinSeriesDesde(prev, semana, ejId, clickedIdx, totalSeries)
        : almacen.conSeriesMarcadasHasta(prev, semana, ejId, clickedIdx, totalSeries);
      return !desmarca && entrenandoAhora
        ? almacen.conMarcaDeTiempo(next, semana, diaActivo, ahora)
        : next;
    });
    if (desmarca) return;
    if (timerAuto) iniciarTimer();
    if (clickedIdx === totalSeries - 1) {
      try { navigator.vibrate?.(30); } catch {}
      scrollAlSiguiente(ejIdx);
    }
  }, [registros, semana, setRegistros, timerAuto, iniciarTimer, scrollAlSiguiente, entrenandoAhora, diaActivo]);

  const completarTodoEjercicio = useCallback((ejId, totalSeries, estaCompleto, ejIdx) => {
    const ahora = Date.now();
    setRegistros((prev) => {
      const next = estaCompleto
        ? almacen.sinEjercicio(prev, semana, ejId, totalSeries)
        : almacen.conEjercicioCompleto(prev, semana, ejId, totalSeries);
      return !estaCompleto && entrenandoAhora
        ? almacen.conMarcaDeTiempo(next, semana, diaActivo, ahora)
        : next;
    });
    if (estaCompleto) return;
    if (timerAuto) iniciarTimer();
    scrollAlSiguiente(ejIdx);
  }, [semana, setRegistros, timerAuto, iniciarTimer, scrollAlSiguiente, entrenandoAhora, diaActivo]);

  // --- Notas (siguen siendo por día) ---
  const getNota = useCallback((dia) => almacen.notaDeDia(registros, semana, dia), [registros, semana]);

  const setNota = useCallback((dia, val) => {
    setRegistros((prev) => almacen.conNota(prev, semana, dia, val));
  }, [semana, setRegistros]);

  const limpiarSemana = useCallback(() => {
    setRegistros((prev) => almacen.sinSemana(prev, semana));
    setConfirmarLimpiar(false);
    mostrarToast("Semana limpiada");
  }, [semana, setRegistros, mostrarToast]);

  // --- Derivados (envuelven las utilidades puras con el estado actual) ---
  const progresoDia = useCallback((dia) => almacen.progresoDeDia(registros, semana, dia, rutina), [registros, semana, rutina]);
  const diaCompletado = useCallback((dia) => almacen.diaCompletado(registros, semana, dia, rutina), [registros, semana, rutina]);
  const volumenDia = useCallback((dia) => almacen.volumenDeDia(registros, semana, dia, rutina), [registros, semana, rutina]);
  // Minutos que duró la sesión, o null si no se puede saber de verdad.
  const duracionDia = useCallback((dia) => almacen.duracionDeDia(registros, semana, dia), [registros, semana]);
  const calcular1RM = useCallback(
    (ejId, totalSeries, reps, desde) => almacen.estimacion1RM(registros, semana, ejId, totalSeries, reps, desde),
    [registros, semana]
  );
  // Recorre hasta 104 semanas: sin memo se recalculaba en CADA render del provider
  // (cada tecla en un peso o una nota, cada tick del timer).
  const streak = useMemo(() => almacen.rachaSemanal(registros, rutina), [registros, rutina]);

  // --- Récords personales ---
  // Una sola pasada sobre `registros` que alimenta tanto las sparklines del historial
  // como los récords, para que nunca se contradigan.
  const indiceMaxPesos = useMemo(() => almacen.indiceMaxPesos(registros), [registros]);
  const records = useMemo(() => recordsHistoricos(indiceMaxPesos), [indiceMaxPesos]);
  const recordsPrevios = useMemo(() => recordsAntesDe(indiceMaxPesos, semana), [indiceMaxPesos, semana]);
  // ¿Este ejercicio batió su marca en la semana que se está viendo?
  // null, o { peso, anterior }.
  const recordDeSemana = useCallback(
    (ejId) => recordDeLaSemana(indiceMaxPesos, semana, ejId, recordsPrevios),
    [indiceMaxPesos, semana, recordsPrevios]
  );

  const compartir = useCallback(
    () => compartirResumen(registros, rutina, semana, mostrarToast, nombre),
    [registros, rutina, semana, mostrarToast, nombre]
  );

  // --- Respaldo completo (rutina + historial + preferencias) ---
  const exportarRespaldo = useCallback(async () => {
    const { descargar } = await import("../utils/rutinaIO.js");
    const respaldo = generarRespaldo({
      rutina, // la guardada, no el draft del editor
      registros,
      prefs: { tema, timerAuto, sonido, nombre, rir: rirActivo },
    });
    descargar(JSON.stringify(respaldo, null, 2), `xime-respaldo-${semanaActualKey}.json`, "application/json");
    mostrarToast("Copia de seguridad descargada ✓");
  }, [rutina, registros, tema, timerAuto, sonido, nombre, rirActivo, semanaActualKey, mostrarToast]);

  const restaurarRespaldo = useCallback(async (file) => {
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
        if (typeof datos.prefs.rir === "boolean") setRirActivo(datos.prefs.rir);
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
  }, [setRutina, setRegistros, setTema, setTimerAuto, setSonido, setNombre, setRirActivo, setOnboarded, mostrarToast]);

  // --- Onboarding: aplicar una rutina de inicio (plantilla / vacía / ejemplo / import) ---
  const iniciarConRutina = useCallback((rutinaBase, { editar = false } = {}) => {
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
  }, [setRutina]);

  // --- Navegación / edición de rutina ---
  const irAVista = useCallback((v) => {
    if (v === "editor") {
      setRutinaEdit(JSON.parse(JSON.stringify(rutina)));
      setVista("editor");
    } else {
      if (vista === "editor") setRutinaEdit(null);
      setVista(v);
    }
  }, [rutina, vista]);

  const guardarRutina = useCallback(() => {
    const clean = JSON.parse(JSON.stringify(rutinaEdit));
    DIAS.forEach((d) => { if (clean[d]) delete clean[d]._saved; });
    // Las claves de registros van por id inmutable: renombrar o mover de día
    // no requiere migrar nada (el historial sigue al ejercicio solo).
    setRutina(clean);
    setVista("tracker");
    setRutinaEdit(null);
    mostrarToast("Rutina guardada ✓");
  }, [rutinaEdit, setRutina, mostrarToast]);

  const cancelarEdicion = useCallback(() => {
    setVista("tracker");
    setRutinaEdit(null);
  }, []);

  const valor = useMemo(() => ({
    // estado
    rutina, registros, semana, semanaActualKey, esSemanaActual,
    irSemana, irASemana, volverASemanaActual,
    hoy, diaActivo, setDiaActivo, vista, tema, setTema,
    rutinaEdit, setRutinaEdit,
    confirmarLimpiar, setConfirmarLimpiar, toast,
    // onboarding
    onboarded, setOnboarded, nombre, setNombre, iniciarConRutina,
    // descanso: solo lo que NO tickea (la cuenta atrás va en useDescanso)
    hayDescanso, timerDuracion, iniciarTimer,
    // refs
    hoyBtnRef, ejercicioRefs, finRef,
    // pesos / series / notas
    getPeso, getPesoAnterior, setPeso, ajustarPeso, propagarPeso,
    getReps, setReps, getRir, setRir, rirActivo, setRirActivo,
    serieHecha, toggleSerie, completarTodoEjercicio, getNota, setNota, limpiarSemana,
    // derivados
    progresoDia, diaCompletado, volumenDia, duracionDia, calcular1RM, streak,
    // récords personales
    indiceMaxPesos, records, recordDeSemana,
    // modelo de sesiones (v3, vista derivada — consumo futuro)
    datosSesiones,
    // acciones
    mostrarToast, compartir, irAVista, guardarRutina, cancelarEdicion,
    exportarRespaldo, restaurarRespaldo,
  }), [
    rutina, registros, semana, semanaActualKey, esSemanaActual,
    irSemana, irASemana, volverASemanaActual,
    hoy, diaActivo, vista, tema, setTema, rutinaEdit, confirmarLimpiar, toast,
    onboarded, setOnboarded, nombre, setNombre, iniciarConRutina,
    hayDescanso, timerDuracion, iniciarTimer,
    getPeso, getPesoAnterior, setPeso, ajustarPeso, propagarPeso,
    getReps, setReps, getRir, setRir, rirActivo, setRirActivo,
    serieHecha, toggleSerie, completarTodoEjercicio, getNota, setNota, limpiarSemana,
    progresoDia, diaCompletado, volumenDia, duracionDia, calcular1RM, streak,
    indiceMaxPesos, records, recordDeSemana, datosSesiones,
    mostrarToast, compartir, irAVista, guardarRutina, cancelarEdicion,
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
      <DescansoContext.Provider value={valorDescanso}>{children}</DescansoContext.Provider>
    </GymContext.Provider>
  );
}
