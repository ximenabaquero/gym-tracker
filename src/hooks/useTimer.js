import { useState, useEffect } from "react";

// Timer de descanso: cuenta atrás en segundos, recuerda la última duración
// elegida y vibra al terminar.
export function useTimer(defaultDuracion = 90) {
  const [timer, setTimer] = useState(null); // null | { restantes, duracion }
  const [duracion, setDuracion] = useState(defaultDuracion);

  useEffect(() => {
    if (!timer || timer.restantes <= 0) return;
    const id = setTimeout(() => {
      setTimer((t) => {
        if (!t || t.restantes <= 1) {
          try { navigator.vibrate?.([200, 100, 200]); } catch {}
          return null;
        }
        return { ...t, restantes: t.restantes - 1 };
      });
    }, 1000);
    return () => clearTimeout(id);
  }, [timer]);

  const iniciar = (s = duracion) => {
    setDuracion(s);
    setTimer({ restantes: s, duracion: s });
  };
  const cerrar = () => setTimer(null);

  return { timer, duracion, iniciar, cerrar };
}
