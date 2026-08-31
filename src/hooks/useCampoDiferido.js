import { useCallback, useEffect, useRef, useState } from "react";

// Campo de texto que se edita en LOCAL y solo confirma hacia el estado global al
// salir del campo, o tras una pausa escribiendo.
//
// POR QUÉ: escribir un peso disparaba una actualización global por cada tecla, y eso
// re-renderiza la app entera y recalcula índice de pesos, racha y récords. Medido en
// un móvil de gama media, una sola pulsación costaba 153 ms con un mes de historial y
// 617 ms con un año — teclear un peso se veía a cámara lenta. Con esto, teclear no
// toca el estado global: el coste se paga UNA vez, al terminar de escribir.
//
// La pausa (`retardo`) está para no perder lo escrito si la app se cierra o se recarga
// sin llegar a salir del campo; al desmontar también se confirma lo pendiente.
export function useCampoDiferido(valorExterno, confirmar, { retardo = 400 } = {}) {
  // null = no se está editando, así que manda el valor de fuera. Mientras se escribe
  // manda el local: cambiar el texto bajo los dedos de quien escribe sería peor.
  const [local, setLocal] = useState(null);
  const pendienteRef = useRef(null); // lo escrito y aún sin confirmar
  const timerRef = useRef(null);
  const confirmarRef = useRef(confirmar);

  useEffect(() => {
    confirmarRef.current = confirmar;
  });

  const soltar = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    if (pendienteRef.current === null) return;
    const v = pendienteRef.current;
    pendienteRef.current = null;
    confirmarRef.current?.(v);
  }, []);

  const alEscribir = useCallback((v) => {
    setLocal(v);
    pendienteRef.current = v;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(soltar, retardo);
  }, [retardo, soltar]);

  // Al salir del campo se confirma y se devuelve el mando al valor externo, para que
  // los botones ± o "= todas" vuelvan a reflejarse.
  const alSalir = useCallback(() => {
    soltar();
    setLocal(null);
  }, [soltar]);

  // Si el componente se va (cambio de día, de semana, de pestaña) no se pierde nada.
  useEffect(() => () => soltar(), [soltar]);

  return {
    valor: local !== null ? local : valorExterno,
    alEscribir,
    alSalir,
  };
}
