import { useEffect, useRef, useState } from "react";
import { jornadaDe, siguienteJornada } from "../utils/jornada.js";

// Mantiene al día la jornada (`{ semana, dia }`) mientras la app sigue abierta: al volver
// a primer plano y una vez por minuto. Ver utils/jornada.js.
//
// - `ultimaSerieDe(jornada)`: epoch ms de la última serie de esa jornada, o null.
// - `alCambiar(nueva, anterior)`: para mover la vista junto con la jornada.
// - `inicial`: con qué jornada se abre (un entreno que cruzó la medianoche sigue en la suya).
export function useJornada(ultimaSerieDe, alCambiar, inicial) {
  const [jornada, setJornada] = useState(() => inicial ?? jornadaDe());
  const jornadaRef = useRef(jornada);
  const ultimaSerieRef = useRef(ultimaSerieDe);
  const alCambiarRef = useRef(alCambiar);
  useEffect(() => {
    ultimaSerieRef.current = ultimaSerieDe;
    alCambiarRef.current = alCambiar;
  });

  useEffect(() => {
    const revisar = () => {
      if (document.visibilityState !== "visible") return;
      const actual = jornadaRef.current;
      const nueva = siguienteJornada(actual, new Date(), ultimaSerieRef.current(actual));
      if (nueva === actual) return;
      jornadaRef.current = nueva;
      setJornada(nueva);
      alCambiarRef.current(nueva, actual);
    };
    const intervalo = setInterval(revisar, 60 * 1000);
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("focus", revisar);
    window.addEventListener("pageshow", revisar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("focus", revisar);
      window.removeEventListener("pageshow", revisar);
    };
  }, []);

  return jornada;
}
