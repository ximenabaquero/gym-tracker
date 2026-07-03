import { useState, useEffect, useRef } from "react";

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
export function useTimer(defaultDuracion = 90, onFinish) {
  const [timer, setTimer] = useState(null);
  const [duracion, setDuracion] = useState(defaultDuracion);

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const firedRef = useRef(false);

  function dispararFin() {
    if (firedRef.current) return;
    firedRef.current = true;
    try { onFinishRef.current?.(); } catch {}
  }

  const restanteDesde = (t) => Math.max(0, Math.round((t.endsAt - Date.now()) / 1000));
  const estadoTerminado = (t) => ({ duracion: t.duracion, endsAt: null, restantes: 0, pausada: false, terminado: true });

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
  }, [corriendo]);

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
  }, []);

  const iniciar = (s = duracion) => {
    firedRef.current = false;
    setDuracion(s);
    setTimer({ duracion: s, endsAt: Date.now() + s * 1000, restantes: s, pausada: false, terminado: false });
  };

  const cerrar = () => { firedRef.current = false; setTimer(null); };

  const pausar = () => setTimer((t) =>
    t && !t.pausada && !t.terminado
      ? { ...t, pausada: true, restantes: restanteDesde(t), endsAt: null }
      : t
  );

  const reanudar = () => setTimer((t) =>
    t && t.pausada && !t.terminado
      ? { ...t, pausada: false, endsAt: Date.now() + t.restantes * 1000 }
      : t
  );

  // Alarga el descanso en marcha o en pausa sin reiniciar
  const extender = (seg) => setTimer((t) => {
    if (!t || t.terminado) return t;
    const nuevoRest = t.restantes + seg;
    const nuevaDur = Math.max(t.duracion, nuevoRest); // que la barra no rebase el 100%
    return t.pausada
      ? { ...t, restantes: nuevoRest, duracion: nuevaDur }
      : { ...t, restantes: nuevoRest, duracion: nuevaDur, endsAt: Date.now() + nuevoRest * 1000 };
  });

  return { timer, duracion, iniciar, cerrar, pausar, reanudar, extender };
}
