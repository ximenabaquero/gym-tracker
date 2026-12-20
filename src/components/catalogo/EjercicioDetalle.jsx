import { useState } from "react";
import { createPortal } from "react-dom";
import { useCatalogo, useDetalleCatalogo } from "../../hooks/useCatalogo.js";
import { useOverlay } from "../../hooks/useOverlay.js";
import { ATRIBUCION } from "../../constants/catalogo.js";
import { urlGif, urlImagen, musculoES, equipoES, grupoES, nombreES } from "../../utils/catalogo.js";
import styles from "./EjercicioDetalle.module.css";

function MediaGif({ ej }) {
  // gif → jpg estático → placeholder sin conexión
  const [fase, setFase] = useState("gif");
  if (fase === "sin-media") {
    return (
      <div className={styles.mediaFallback}>
        <span style={{ fontSize: 34 }}>💪</span>
        <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 8 }}>
          Sin conexión — la animación se cargará cuando haya red
        </p>
      </div>
    );
  }
  return (
    <img
      key={fase}
      src={fase === "gif" ? urlGif(ej) : urlImagen(ej)}
      crossOrigin="anonymous"
      alt={`Demostración de ${ej.name}`}
      className={styles.media}
      onError={() => setFase(fase === "gif" ? "jpg" : "sin-media")}
    />
  );
}

// Detalle de un ejercicio del catálogo: GIF, músculos y pasos en español.
// Recibe `ejercicio` (objeto del índice) o `catalogoId` (se busca en el índice).
// Los pasos y músculos secundarios llegan aparte (catalogo-detalles, bajo demanda).
export default function EjercicioDetalle({ ejercicio, catalogoId, onClose, onUsar, onDesvincular }) {
  const { lista, cargando, error, reintentar } = useCatalogo();
  const ej = ejercicio || (lista && lista.find((e) => e.id === catalogoId)) || null;
  const detalle = useDetalleCatalogo(ej?.id);
  // Escape, botón atrás de Android, foco atrapado y scroll del fondo bloqueado.
  const overlayRef = useOverlay(onClose);

  // Portal al div raíz del tema (ver nota en CatalogoModal).
  return createPortal(
    <div
      ref={overlayRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={ej ? `Cómo hacer ${nombreES(ej)}` : "Detalle del ejercicio"}
      tabIndex={-1}
    >
      <div className={styles.header}>
        <button className="icon-btn" onClick={onClose} aria-label="Volver">←</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className={styles.titulo}>{ej ? nombreES(ej) : "Ejercicio"}</p>
          {ej?.nameEs && (
            <p style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>{ej.name}</p>
          )}
        </div>
      </div>

      <div className={styles.cuerpo}>
        {!ej && cargando && <p className={styles.estado}>Cargando catálogo…</p>}
        {!ej && error && (
          <div className={styles.estado}>
            <p>No se pudo cargar el catálogo. ¿Sin conexión?</p>
            <button className="chip-btn" style={{ marginTop: 12, color: "var(--text-1)" }} onClick={reintentar}>
              Reintentar
            </button>
          </div>
        )}
        {!ej && lista && <p className={styles.estado}>Este ejercicio ya no está en el catálogo.</p>}

        {ej && (
          <>
            <div className={styles.mediaWrap}>
              <MediaGif ej={ej} />
            </div>

            <div className={styles.tags}>
              <span className="tag" style={{ background: "var(--surface-hi)", color: "var(--text-2)" }}>
                {grupoES(ej.bodyPart)}
              </span>
              <span className="tag" style={{ background: "var(--surface-hi)", color: "var(--text-2)" }}>
                {musculoES(ej.target)}
              </span>
              <span className="tag" style={{ background: "var(--surface-hi)", color: "var(--text-2)" }}>
                {equipoES(ej.equipment)}
              </span>
            </div>

            {detalle?.secondaryMuscles?.length > 0 && (
              <p className={styles.secundarios}>
                También trabaja: {detalle.secondaryMuscles.map(musculoES).join(", ")}
              </p>
            )}

            {detalle?.pasos?.length > 0 ? (
              <ol className={styles.pasos}>
                {detalle.pasos.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ol>
            ) : (
              <p className={styles.estado} style={{ padding: "16px 0" }}>Cargando instrucciones…</p>
            )}

            {onDesvincular && (
              <div style={{ textAlign: "center", marginTop: 16 }}>
                <button
                  className="chip-btn"
                  style={{ color: "var(--neg)", padding: "10px 16px" }}
                  onClick={onDesvincular}
                >
                  desvincular del catálogo
                </button>
              </div>
            )}

            <p className={styles.atribucion}>{ATRIBUCION}</p>
          </>
        )}
      </div>

      {ej && onUsar && (
        <div className={styles.pie}>
          <button className={styles.usarBtn} onClick={onUsar}>
            Usar este ejercicio
          </button>
        </div>
      )}
    </div>,
    document.getElementById("app-root") || document.body
  );
}
