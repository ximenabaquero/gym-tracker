import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cargarEstado, guardarEstado } from "../utils/persistenciaV2.js";
import { estadoInicial } from "../utils/esquemaV2.js";
import { cerrarSesionesPasadas, jornadaEnCurso } from "../utils/sesionActiva.js";
import { jornadaDe } from "../utils/jornada.js";
import { fechaDeDia } from "../utils/fecha.js";
import { RUTINA_DEFAULT } from "../constants/rutina.js";
import { conFechasCrecientes } from "../services/sync/cambios.js";

// El estado v2 (rutina, sesiones y ajustes) y su guardado en localStorage.
//
// - `fallo`: lo que se ve en pantalla NO está guardado. Lo enseña AvisoGuardado.
// - `existia`: ya había datos al abrir (de cualquier versión), así que no hay bienvenida.
// - `jornadaInicial`: con qué día se abre la app.
// - `setEstado`: para TODA edición. Garantiza que lo editado lleve una fecha posterior a lo que
//   sustituye, que es lo que decide quién gana al sincronizar.
// - `aplicarRemoto`: solo para lo que llega de la nube, que ya trae sus fechas. Al volver, el
//   estado está puesto y escrito.
export function useEstado() {
  const [inicial] = useState(() => {
    const ahora = new Date();
    const { estado, sinGuardar } = cargarEstado(localStorage, ahora);
    const base = estado ?? estadoInicial(RUTINA_DEFAULT);
    const jornada = jornadaEnCurso(base, ahora) ?? jornadaDe(ahora);
    return {
      estado: conFechasCrecientes(
        base, cerrarSesionesPasadas(base, fechaDeDia(jornada.semana, jornada.dia), ahora.toISOString())),
      guardado: sinGuardar ? null : estado, // lo que ya está escrito tal cual
      existia: estado !== null,
      jornada,
      sinGuardar,
    };
  });
  const [estado, setEstadoTal] = useState(inicial.estado);
  const [fallo, setFallo] = useState(inicial.sinGuardar);

  const guardadoRef = useRef(inicial.guardado);
  const estadoRef = useRef(estado);
  useEffect(() => {
    estadoRef.current = estado;
    if (guardadoRef.current === estado) return; // recién leído: no hay nada que escribir
    const bien = guardarEstado(estado);
    if (bien) guardadoRef.current = estado;
    // El resultado solo se conoce al escribir, y casi siempre es el mismo `false` de antes:
    // React no re-renderiza.
    setFallo(!bien);
  }, [estado]);

  const setEstado = useCallback((cambio) => setEstadoTal((previo) =>
    conFechasCrecientes(previo, typeof cambio === "function" ? cambio(previo) : cambio)), []);
  const aplicarRemoto = useCallback((fn) => flushSync(() => setEstadoTal(fn)), []);
  const getEstado = useCallback(() => estadoRef.current, []);
  const estaGuardado = useCallback(() => guardadoRef.current === estadoRef.current, []);

  return {
    estado, setEstado, fallo, existia: inicial.existia, jornadaInicial: inicial.jornada,
    aplicarRemoto, getEstado, estaGuardado, estadoGuardado: inicial.guardado,
  };
}
