import { useEffect, useRef } from "react";

// Comportamiento común de los overlays a pantalla completa (catálogo, detalle de
// ejercicio). Antes cada uno solo bloqueaba el scroll del fondo; esto añade:
//
//   · cerrar con Escape,
//   · cerrar con el BOTÓN ATRÁS de Android — sin esto, en la PWA instalada "atrás"
//     cierra la app entera en vez del modal, que es lo que más se nota en el móvil,
//   · atrapar el foco dentro del overlay (Tab no se escapa al fondo),
//   · devolver el foco al botón que lo abrió al cerrar.
//
// Los overlays se pueden anidar (el detalle se abre sobre el catálogo), así que hay
// una PILA: Escape y "atrás" siempre cierran el de más arriba. En el historial se
// mantiene UNA sola entrada mientras haya algún overlay abierto — más entradas que
// eso se enredan cuando dos overlays se cierran a la vez (p. ej. "Usar este
// ejercicio", que cierra detalle y catálogo en el mismo commit).

const pila = [];
let entradaPuesta = false;
let ignorarPop = false;
let overflowPrevio = "";
let listenerPuesto = false;

// El listener se instala UNA vez y no se quita nunca. Si se quitara al cerrar el
// último overlay, la bandera `ignorarPop` que deja `quitarEntrada()` se quedaría
// encendida sin nadie que la consuma, y el siguiente "atrás" se perdería.
function asegurarListener() {
  if (listenerPuesto) return;
  listenerPuesto = true;
  window.addEventListener("popstate", alVolverAtras);
}

function ponerEntrada() {
  if (entradaPuesta) return;
  entradaPuesta = true;
  try { history.pushState({ gymOverlay: true }, ""); } catch { entradaPuesta = false; }
}

function quitarEntrada() {
  if (!entradaPuesta) return;
  entradaPuesta = false;
  ignorarPop = true; // el popstate que dispare este back() no debe cerrar nada
  try { history.back(); } catch { ignorarPop = false; }
}

function alVolverAtras() {
  if (ignorarPop) { ignorarPop = false; return; }
  entradaPuesta = false; // el navegador ya consumió nuestra entrada
  const arriba = pila[pila.length - 1];
  if (!arriba) return;
  const quedanOtros = pila.length > 1;
  arriba.cerrar();
  // Si debajo seguía abierto otro overlay, hace falta una entrada nueva para él.
  if (quedanOtros) ponerEntrada();
}

const FOCUSABLES = [
  "a[href]", "button:not([disabled])", "input:not([disabled])",
  "select:not([disabled])", "textarea:not([disabled])", '[tabindex]:not([tabindex="-1"])',
].join(",");

function atraparFoco(e, contenedor) {
  if (!contenedor) return;
  const els = Array.from(contenedor.querySelectorAll(FOCUSABLES)).filter((el) => el.offsetParent !== null);
  if (!els.length) return;
  const primero = els[0];
  const ultimo = els[els.length - 1];
  const activo = document.activeElement;
  if (e.shiftKey && (activo === primero || activo === contenedor)) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && activo === ultimo) {
    e.preventDefault();
    primero.focus();
  }
}

// Devuelve la ref que hay que poner en el div raíz del overlay.
export function useOverlay(onClose) {
  const onCloseRef = useRef(onClose);
  const contenedorRef = useRef(null);
  // Se sincroniza en un efecto, no durante el render (ver nota en useTimer):
  // onClose solo se invoca desde Escape / popstate, nunca durante el render.
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const yo = { cerrar: () => onCloseRef.current?.() };
    const abridor = document.activeElement;
    pila.push(yo);

    asegurarListener();
    if (pila.length === 1) {
      overflowPrevio = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    ponerEntrada();

    function onKeyDown(e) {
      if (pila[pila.length - 1] !== yo) return; // solo responde el de más arriba
      if (e.key === "Escape") {
        e.preventDefault();
        yo.cerrar();
      } else if (e.key === "Tab") {
        atraparFoco(e, contenedorRef.current);
      }
    }
    document.addEventListener("keydown", onKeyDown);

    // Foco en el propio contenedor: los lectores de pantalla anuncian el diálogo
    // y el primer Tab entra dentro, no al fondo.
    contenedorRef.current?.focus?.({ preventScroll: true });

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const i = pila.indexOf(yo);
      if (i !== -1) pila.splice(i, 1);
      if (pila.length === 0) {
        document.body.style.overflow = overflowPrevio;
        quitarEntrada();
      }
      abridor?.focus?.({ preventScroll: true });
    };
  }, []);

  return contenedorRef;
}
