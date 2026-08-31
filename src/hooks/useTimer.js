import { useState, useEffect, useRef, useCallback } from "react";

// Timer de descanso preciso: se apoya en un timestamp de fin (`endsAt`) y calcula
// lo restante desde el reloj, así se mantiene exacto aunque el navegador estrangule
// los timers al bloquear el teléfono o pasar a segundo plano.
//
// Estado `timer`:
//   null
//   | { duracion, endsAt, restantes, pausada:false, terminado:false }  // corriendo
//   | { duracion, endsAt:null, restantes, pausada:true,  terminado:false } // en pausa
//   | { duracion, endsAt:null, restantes:0, pausada:false, terminado:true } // terminado
//
// `onFinish` se dispara una sola vez al llegar a 0 (sonido/vibración los decide quien lo pase).
//
// Todas las acciones devueltas tienen IDENTIDAD ESTABLE (useCallback sin dependencias,
// apoyándose en refs y en setState funcional). GymContext las mete en un objeto de
// contexto memoizado; si cambiaran en cada render, el memo no serviría de nada.

const restanteDesde = (t) => Math.max(0, Math.round((t.endsAt - Date.now()) / 1000));
const estadoTerminado = (t) => ({ duracion: t.duracion, endsAt: null, restantes: 0, pausada: false, terminado: true });

export function useTimer(defaultDuracion = 90, onFinish) {
  const [timer, setTimer] = useState(null);
  const [duracion, setDuracion] = useState(defaultDuracion);

  const onFinishRef = useRef(onFinish);
  const firedRef = useRef(false);
  // `iniciar()` sin argumento reusa la última duración a través de la ref, para no
  // depender de `duracion` y poder mantener la identidad estable.
  const duracionRef = useRef(duracion);
  // Las refs se sincronizan en un efecto, no durante el render: escribir en una ref
  // mientras se renderiza no es seguro con render concurrente. Ambas solo se leen
  // desde temporizadores y manejadores de eventos, así que basta con esto.
  useEffect(() => {
    onFinishRef.current = onFinish;
    duracionRef.current = duracion;
  });

  const dispararFin = useCallback(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    try { onFinishRef.current?.(); } catch {}
  }, []);

  const corriendo = !!timer && !timer.pausada && !timer.terminado;

  // Tick mientras corre
  useEffect(() => {
    if (!corriendo) return;
    const id = setInterval(() => {
      setTimer((t) => {
        if (!t || t.pausada || t.terminado) return t;
        const rem = restanteDesde(t);
        if (rem <= 0) { dispararFin(); return estadoTerminado(t); }
        return { ...t, restantes: rem };
      });
    }, 250);
    return () => clearInterval(id);
  }, [corriendo, dispararFin]);

  // Al terminar, auto-cerrar el panel tras unos segundos
  useEffect(() => {
    if (!timer?.terminado) return;
    const id = setTimeout(() => setTimer(null), 6000);
    return () => clearTimeout(id);
  }, [timer?.terminado]);

  // Recalcular al volver a primer plano (bloquear/desbloquear el teléfono)
  useEffect(() => {
    function onVis() {
      if (document.visibilityState !== "visible") return;
      setTimer((t) => {
        if (!t || t.pausada || t.terminado) return t;
        const rem = restanteDesde(t);
        if (rem <= 0) { dispararFin(); return estadoTerminado(t); }
        return { ...t, restantes: rem };
      });
    }
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [dispararFin]);

  const iniciar = useCallback((s = duracionRef.current) => {
    firedRef.current = false;
    setDuracion(s);
    setTimer({ duracion: s, endsAt: Date.now() + s * 1000, restantes: s, pausada: false, terminado: false });
  }, []);

  const cerrar = useCallback(() => { firedRef.current = false; setTimer(null); }, []);

  const pausar = useCallback(() => setTimer((t) =>
    t && !t.pausada && !t.terminado
      ? { ...t, pausada: true, restantes: restanteDesde(t), endsAt: null }
      : t
  ), []);

  const reanudar = useCallback(() => setTimer((t) =>
    t && t.pausada && !t.terminado
      ? { ...t, pausada: false, endsAt: Date.now() + t.restantes * 1000 }
      : t
  ), []);

  // Alarga el descanso en marcha o en pausa sin reiniciar
  const extender = useCallback((seg) => setTimer((t) => {
    if (!t || t.terminado) return t;
    const nuevoRest = t.restantes + seg;
    const nuevaDur = Math.max(t.duracion, nuevoRest); // que la barra no rebase el 100%
    return t.pausada
      ? { ...t, restantes: nuevoRest, duracion: nuevaDur }
      : { ...t, restantes: nuevoRest, duracion: nuevaDur, endsAt: Date.now() + nuevoRest * 1000 };
  }), []);

  return { timer, duracion, iniciar, cerrar, pausar, reanudar, extender };
}
