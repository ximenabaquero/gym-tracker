import { useEffect, useState } from "react";
import { CATALOGO_INDICE_URL, CATALOGO_DETALLES_URL } from "../constants/catalogo.js";
import { indexarCatalogo } from "../utils/catalogo.js";

// Caches a nivel de módulo: cada archivo se descarga una sola vez por sesión y
// se comparte entre todas las instancias. Solo en memoria — offline lo resuelve
// el service worker (runtimeCaching).
//   índice (~200 KB): nombres/músculos/equipo — buscador y autocompletado.
//   detalles (~770 KB): pasos y músculos secundarios — solo al abrir un detalle.
let _indice = null;
let _indicePromesa = null;
let _detalles = null;
let _detallesPromesa = null;

function fetchJson(url) {
  return fetch(url).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
}

function cargarIndice() {
  if (_indice) return Promise.resolve(_indice);
  if (!_indicePromesa) {
    _indicePromesa = fetchJson(CATALOGO_INDICE_URL)
      .then((datos) => (_indice = indexarCatalogo(datos)))
      .catch((err) => {
        _indicePromesa = null; // permite reintentar
        throw err;
      });
  }
  return _indicePromesa;
}

function cargarDetalles() {
  if (_detalles) return Promise.resolve(_detalles);
  if (!_detallesPromesa) {
    _detallesPromesa = fetchJson(CATALOGO_DETALLES_URL)
      .then((datos) => (_detalles = datos))
      .catch((err) => {
        _detallesPromesa = null;
        throw err;
      });
  }
  return _detallesPromesa;
}

// Índice del catálogo (lista buscable).
export function useCatalogo() {
  const [lista, setLista] = useState(_indice);
  const [error, setError] = useState(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (_indice) return;
    let vivo = true;
    cargarIndice()
      .then((l) => vivo && setLista(l))
      .catch((e) => vivo && setError(e));
    return () => {
      vivo = false;
    };
  }, [intento]);

  return {
    lista,
    cargando: !lista && !error,
    error,
    reintentar: () => { setError(null); setIntento((n) => n + 1); },
  };
}

// Detalle de un ejercicio: `{ pasos, secondaryMuscles }` o null mientras carga.
// Falla en silencio (el detalle muestra el GIF y los tags aunque no lleguen los pasos).
export function useDetalleCatalogo(id) {
  const [detalle, setDetalle] = useState(_detalles?.[id] || null);

  useEffect(() => {
    if (!id) return;
    let vivo = true;
    cargarDetalles()
      .then((d) => vivo && setDetalle(d[id] || null))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [id]);

  return detalle;
}
