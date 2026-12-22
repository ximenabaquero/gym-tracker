import { useState, lazy, Suspense } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";
import { fmtMeta } from "../../utils/formato.js";
import styles from "./Header.module.css";

// El catálogo (y su JSON de ~1 MB) solo se descarga al abrir el explorador.
const CatalogoModal = lazy(() => import("../catalogo/CatalogoModal.jsx"));

export default function Header() {
  const [catalogoAbierto, setCatalogoAbierto] = useState(false);
  const {
    dias, ajustes, diaActivo, semana, streak, tema, setTema, nombre,
    vista, esSemanaActual, irSemana, volverASemanaActual,
  } = useGym();
  const brandColor = textoColor(dias[diaActivo].color, tema);
  const navSemana = vista === "tracker";

  return (
    <div className={styles.header}>
      <div className={styles.row}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.brand} style={{ color: brandColor || "var(--text-1)" }}>
              {nombre || "XIME"}
            </span>
            <span className={styles.subtitle}>gym tracker</span>
            {streak > 0 && (
              <span className={styles.streak} title={`Semanas seguidas completando ${fmtMeta(ajustes.weeklyGoalDays)}`}>
                🔥 {streak}
              </span>
            )}
          </div>
          {navSemana ? (
            <div className={styles.semanaNav}>
              <button
                className={styles.semanaArrow}
                onClick={() => irSemana(-1)}
                aria-label="Semana anterior"
              >‹</button>
              <span className={styles.semana}>
                {esSemanaActual ? "Semana del " + semana : semana}
              </span>
              <button
                className={styles.semanaArrow}
                onClick={() => irSemana(1)}
                disabled={esSemanaActual}
                aria-label="Semana siguiente"
                style={{ opacity: esSemanaActual ? 0.3 : 1, cursor: esSemanaActual ? "default" : "pointer" }}
              >›</button>
              {!esSemanaActual && (
                <button className={styles.semanaHoy} onClick={volverASemanaActual}>hoy</button>
              )}
            </div>
          ) : (
            <p className={styles.semana}>Semana del {semana}</p>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
        <button
          className="icon-btn"
          onClick={() => setCatalogoAbierto(true)}
          title="Catálogo de ejercicios"
          aria-label="Abrir catálogo de ejercicios"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        </button>
        <button
          className="icon-btn"
          onClick={() => setTema((t) => (t === "dark" ? "light" : "dark"))}
          title={tema === "dark" ? "Modo claro" : "Modo oscuro"}
          aria-label={tema === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        >
          {tema === "dark" ? (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
          ) : (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
          )}
        </button>
        </div>
      </div>

      {catalogoAbierto && (
        <Suspense fallback={null}>
          <CatalogoModal modo="explorar" onClose={() => setCatalogoAbierto(false)} />
        </Suspense>
      )}
    </div>
  );
}
