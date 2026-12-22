import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { crearSincronizador } from "../services/sync/sincronizador.js";

const CONFIGURADA = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
const TRAS_EDITAR_MS = 5000; // una serie suele traer otra detrás
const REINTENTO_MS = 60 * 1000;
const AL_VOLVER_MS = 30 * 1000; // al volver a la app, no repetir lo que se acaba de hacer
const PASAJEROS = ["offline", "network", "timeout", "server"];

// supabase-js guarda aquí la sesión. Quien no la ha iniciado no descarga la librería.
function haySesionGuardada() {
  try {
    return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k));
  } catch {
    return false;
  }
}

// Sincroniza los entrenamientos con la cuenta: al abrir, al volver a la app, al recuperar la
// conexión y unos segundos después de editar. Las reglas están en services/sync/.
//
// `app`: { estado, pausada, alSincronizar } y lo que da useEstado: { estadoGuardado, getEstado,
// aplicarRemoto, estaGuardado }.
export function useSincronizacion(app) {
  const [cliente, setCliente] = useState(null);
  const [usuario, setUsuario] = useState(null); // { id, email }
  const appRef = useRef(app);
  const temporizador = useRef(null);
  const ultimaRef = useRef(0);
  useEffect(() => {
    appRef.current = app;
  });

  const [sincronizador] = useState(() => crearSincronizador({
    getEstado: app.getEstado, aplicar: app.aplicarRemoto, guardado: app.estaGuardado,
  }, { estadoGuardado: app.estadoGuardado }));

  // `motivo`: por qué no terminó la última vez, o null. `ultima`: epoch ms de la última buena.
  // `activa`: este teléfono ya se sincronizó con una cuenta, aunque ahora no haya sesión.
  const [sync, setSync] = useState(() => ({
    enCurso: false, motivo: null, ultima: null, activa: CONFIGURADA && sincronizador.conCuenta(),
  }));

  const conectar = useCallback(() => {
    if (!CONFIGURADA) return;
    // Si falla (sin conexión y sin la librería en caché) se vuelve a probar al volver a la app.
    import("../lib/supabase.js").then((m) => setCliente(m.supabase), () => {});
  }, []);

  useEffect(() => {
    if (!cliente) return;
    const { data } = cliente.auth.onAuthStateChange((_evento, sesion) => {
      const u = sesion?.user;
      // El mismo objeto si es la misma persona: Supabase entrega uno nuevo en cada renovación.
      setUsuario((previo) => (previo?.id === u?.id ? previo : u ? { id: u.id, email: u.email } : null));
    });
    return () => data.subscription.unsubscribe();
  }, [cliente]);

  const uid = usuario?.id ?? null;
  const sincronizarRef = useRef(() => {});
  const programar = useCallback((ms) => {
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      temporizador.current = null;
      sincronizarRef.current();
    }, ms);
  }, []);

  const sincronizar = useCallback(async () => {
    if (!cliente || !uid || appRef.current.pausada) return;
    clearTimeout(temporizador.current);
    temporizador.current = null;
    setSync((s) => ({ ...s, enCurso: true }));
    const r = await sincronizador.sincronizar(cliente, uid);
    const ahora = Date.now();
    if (r.ok) ultimaRef.current = ahora;
    setSync((s) => ({
      enCurso: false,
      motivo: r.ok ? null : r.reason ?? "rejected",
      ultima: r.ok ? ahora : s.ultima,
      activa: sincronizador.conCuenta(),
    }));
    if (PASAJEROS.includes(r.reason)) programar(REINTENTO_MS);
    appRef.current.alSincronizar();
  }, [cliente, uid, sincronizador, programar]);
  useEffect(() => {
    sincronizarRef.current = sincronizar;
  }, [sincronizar]);

  // Al abrir con la sesión iniciada, al entrar, y al salir del editor de rutina.
  useEffect(() => {
    if (haySesionGuardada()) conectar();
  }, [conectar]);
  useEffect(() => {
    sincronizador.pausar(app.pausada);
    if (uid && !app.pausada) programar(0);
  }, [uid, app.pausada, sincronizador, programar]);

  // Lo editado va a la cola aunque no haya sesión ni conexión: se subirá cuando las haya.
  useEffect(() => {
    if (sincronizador.observar(app.estado)) programar(TRAS_EDITAR_MS);
  }, [app.estado, sincronizador, programar]);

  useEffect(() => {
    const alCambiarVisibilidad = () => {
      if (document.visibilityState !== "visible") {
        if (temporizador.current) sincronizarRef.current(); // no esperar: puede que se cierre
        return;
      }
      if (haySesionGuardada()) conectar();
      if (temporizador.current || Date.now() - ultimaRef.current > AL_VOLVER_MS) sincronizarRef.current();
    };
    const alConectarse = () => sincronizarRef.current();
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    window.addEventListener("online", alConectarse);
    return () => {
      clearTimeout(temporizador.current);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      window.removeEventListener("online", alConectarse);
    };
  }, [conectar]);

  const usarEstaCuenta = useCallback(() => {
    sincronizador.cambiarDeCuenta(uid);
    return sincronizar();
  }, [sincronizador, uid, sincronizar]);

  const { conCuenta } = sincronizador;
  return useMemo(() => ({
    configurada: CONFIGURADA, usuario, ...sync, conectar, sincronizar, usarEstaCuenta, conCuenta,
  }), [usuario, sync, conectar, sincronizar, usarEstaCuenta, conCuenta]);
}
