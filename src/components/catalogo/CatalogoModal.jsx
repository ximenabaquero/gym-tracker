import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useCatalogo } from "../../hooks/useCatalogo.js";
import { GRUPOS_ES, EQUIPO_ES } from "../../constants/catalogo.js";
import { filtrarCatalogo, urlImagen, musculoES, equipoES, nombreES } from "../../utils/catalogo.js";
import EjercicioDetalle from "./EjercicioDetalle.jsx";
import styles from "./CatalogoModal.module.css";

const PAGINA = 50;

function Thumb({ ej }) {
  const [fallo, setFallo] = useState(false);
  if (fallo) return <div className={styles.thumbFallback}>💪</div>;
  return <img src={urlImagen(ej)} alt="" loading="lazy" className={styles.thumb} onError={() => setFallo(true)} />;
}

// Catálogo de 1.324 ejercicios. modo="seleccionar" (desde el editor: tap en una
// fila elige el ejercicio) o modo="explorar" (tap abre el detalle).
// textoInicial prellena la búsqueda (flujo "vincular ejercicio existente").
export default function CatalogoModal({ modo = "explorar", onSelect, onClose, textoInicial = "" }) {
  const { lista, cargando, error, reintentar } = useCatalogo();
  const [texto, setTexto] = useState(textoInicial);
  const [grupo, setGrupo] = useState("");
  const [equipo, setEquipo] = useState("");
  const [detalle, setDetalle] = useState(null);
  const [maxVisibles, setMaxVisibles] = useState(PAGINA);

  // Bloquea el scroll del fondo mientras el modal está abierto.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const resultados = useMemo(
    () => (lista ? filtrarCatalogo(lista, { texto, grupo, equipo }) : []),
    [lista, texto, grupo, equipo]
  );
  // Al cambiar búsqueda/filtros se vuelve a la primera página.
  useEffect(() => {
    setMaxVisibles(PAGINA);
  }, [texto, grupo, equipo]);
  const visibles = resultados.slice(0, maxVisibles);

  // Portal al div raíz del tema: escapa de los stacking contexts de Header/cards
  // (si no, la TabBar se dibuja encima) sin perder las variables CSS del tema.
  return createPortal(
    <div className={styles.overlay}>
      <div className={styles.header}>
        <p className={styles.titulo}>{modo === "seleccionar" ? "Elegir ejercicio" : "Catálogo"}</p>
        <button className="icon-btn" onClick={onClose} aria-label="Cerrar catálogo">✕</button>
      </div>

      <div className={styles.filtros}>
        <input
          className={styles.busqueda}
          type="text"
          inputMode="search"
          placeholder="Buscar (ej. sentadilla, squat, glúteos…)"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Buscar ejercicio"
        />
        <div className={styles.chipsRow}>
          {Object.entries(GRUPOS_ES).map(([key, label]) => {
            const activo = grupo === key;
            return (
              <button
                key={key}
                className="chip-btn"
                onClick={() => setGrupo(activo ? "" : key)}
                style={{
                  color: activo ? "var(--text-1)" : "var(--text-3)",
                  borderColor: activo ? "var(--text-3)" : "var(--border-hi)",
                  fontWeight: activo ? 700 : 400,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        <select
          className={styles.selectEquipo}
          value={equipo}
          onChange={(e) => setEquipo(e.target.value)}
          aria-label="Filtrar por equipo"
        >
          <option value="">Todo el equipo</option>
          {Object.entries(EQUIPO_ES).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </div>

      <div className={styles.lista}>
        {cargando && <p className={styles.estado}>Cargando catálogo…</p>}
        {error && (
          <div className={styles.estado}>
            <p>No se pudo cargar el catálogo. ¿Sin conexión?</p>
            <button className="chip-btn" style={{ marginTop: 12, color: "var(--text-1)" }} onClick={reintentar}>
              Reintentar
            </button>
          </div>
        )}
        {lista && visibles.length === 0 && <p className={styles.estado}>Sin resultados. Prueba otro término o quita filtros.</p>}
        {visibles.map((ej) => (
          <button
            key={ej.id}
            className={styles.fila}
            onClick={() => (modo === "seleccionar" ? onSelect?.(ej) : setDetalle(ej))}
          >
            <Thumb ej={ej} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className={styles.filaNombre}>{nombreES(ej)}</p>
              <p className={styles.filaSub}>
                {ej.nameEs ? `${ej.name} · ` : ""}{musculoES(ej.target)} · {equipoES(ej.equipment)}
              </p>
            </div>
            {modo === "seleccionar" && (
              <span
                className="icon-btn"
                role="button"
                tabIndex={0}
                aria-label={`Ver detalle de ${ej.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setDetalle(ej);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    setDetalle(ej);
                  }
                }}
              >
                ⓘ
              </span>
            )}
          </button>
        ))}
        {resultados.length > maxVisibles && (
          <button
            className="chip-btn"
            style={{ margin: "8px auto 0", padding: "10px 18px", color: "var(--text-2)" }}
            onClick={() => setMaxVisibles((m) => m + PAGINA)}
          >
            cargar más ({resultados.length - maxVisibles} restantes)
          </button>
        )}
      </div>

      {detalle && (
        <EjercicioDetalle
          ejercicio={detalle}
          onClose={() => setDetalle(null)}
          onUsar={
            modo === "seleccionar"
              ? () => {
                  setDetalle(null);
                  onSelect?.(detalle);
                }
              : undefined
          }
        />
      )}
    </div>,
    document.getElementById("app-root") || document.body
  );
}
