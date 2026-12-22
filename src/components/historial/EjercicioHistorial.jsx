import { useMemo } from "react";
import { createPortal } from "react-dom";
import { useGym } from "../../context/GymContext.jsx";
import { useOverlay } from "../../hooks/useOverlay.js";
import { addDiasKey } from "../../utils/fecha.js";
import { progresionEjercicio, deltasDePeso } from "../../utils/progresion.js";
import { textoColor } from "../../utils/color.js";
import Sparkline from "./Sparkline.jsx";
import styles from "./EjercicioHistorial.module.css";

// Tope de seguridad para la serie del gráfico (10 años de semanas). El historial real
// nunca se acerca, pero evita un bucle infinito si una clave de semana viniera rara.
const MAX_SEMANAS = 520;

// Historial completo de UN ejercicio: sin el tope de 8 semanas de la vista principal.
// Se abre desde el historial (fila de progresión o fila de récord).
export default function EjercicioHistorial({ ejercicio, dia, color, onClose }) {
  const { estado, tema, semanaActualKey } = useGym();
  const overlayRef = useOverlay(onClose);
  const cTxt = textoColor(color, tema);

  const prog = useMemo(() => progresionEjercicio(estado, ejercicio.exerciseKey), [estado, ejercicio.exerciseKey]);
  const deltas = useMemo(() => deltasDePeso(prog.semanas), [prog.semanas]);

  // Serie continua semana a semana (con huecos en null) para que el gráfico
  // represente el tiempo real y no solo las semanas entrenadas.
  const serie = useMemo(() => {
    if (!prog.semanas.length) return [];
    const porSemana = new Map(prog.semanas.map((s) => [s.semana, s.maxPeso]));
    const vals = [];
    let k = prog.primera;
    for (let i = 0; i < MAX_SEMANAS && k <= prog.ultima; i++) {
      vals.push(porSemana.get(k) ?? null);
      k = addDiasKey(k, 7);
    }
    return vals;
  }, [prog]);

  const filas = useMemo(() => [...prog.semanas].reverse(), [prog.semanas]); // más reciente primero
  const conPeso = prog.semanas.filter((s) => s.maxPeso !== null);
  const primerPeso = conPeso.length ? conPeso[0].maxPeso : null;
  const ganancia = prog.record && primerPeso !== null ? prog.record.peso - primerPeso : null;

  return createPortal(
    <div
      ref={overlayRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={`Historial de ${ejercicio.name}`}
      tabIndex={-1}
    >
      <div className={styles.header}>
        <button className="icon-btn" onClick={onClose} aria-label="Volver al historial">←</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className={styles.titulo}>{ejercicio.name}</p>
          <p className={styles.subtitulo} style={{ color: cTxt }}>
            {dia} · {ejercicio.targetSets} × {ejercicio.targetReps} reps
          </p>
        </div>
      </div>

      <div className={styles.cuerpo}>
        {!prog.semanas.length ? (
          <div className={styles.vacio}>
            <div style={{ fontSize: 44, marginBottom: 10 }}>🌱</div>
            <p>Todavía no hay registros de este ejercicio.<br />Anota un peso en “Hoy” y aquí verás tu progresión.</p>
          </div>
        ) : (
          <>
            {/* Resumen */}
            <div className={styles.resumen}>
              <div className={styles.dato}>
                <span className={styles.datoValor} style={{ color: cTxt }}>
                  {prog.record ? `${prog.record.peso} kg` : "—"}
                </span>
                <span className={styles.datoLabel}>récord 🏆</span>
              </div>
              <div className={styles.dato}>
                <span className={styles.datoValor}>{prog.semanas.length}</span>
                <span className={styles.datoLabel}>
                  {prog.semanas.length === 1 ? "semana" : "semanas"}
                </span>
              </div>
              <div className={styles.dato}>
                <span className={styles.datoValor}>{prog.totalSeries}</span>
                <span className={styles.datoLabel}>series</span>
              </div>
            </div>

            {ganancia !== null && ganancia > 0 && (
              <p className={styles.ganancia}>
                <span style={{ color: "var(--pos)" }}>+{Math.round(ganancia * 100) / 100} kg</span>
                {" desde tu primer registro "}
                <span className={styles.mono}>({prog.primera})</span>
              </p>
            )}

            {/* Gráfico de toda la historia */}
            {serie.filter((v) => v !== null).length >= 2 && (
              <div className={styles.grafico}>
                <Sparkline values={serie} color={cTxt} w={300} h={90} tendencia={false} />
                <div className={styles.ejeX}>
                  <span className={styles.mono}>{prog.primera}</span>
                  <span className={styles.mono}>{prog.ultima}</span>
                </div>
              </div>
            )}

            {/* Semana a semana, sin tope */}
            <p className={styles.seccion}>Semana a semana</p>
            <div className={styles.tabla}>
              {filas.map((s, i) => {
                const delta = deltas[s.semana];
                const esRecord = prog.record && s.semana === prog.record.semana;
                return (
                  <div key={s.semana} className={styles.fila} style={{ borderTop: i === 0 ? "none" : undefined }}>
                    <div style={{ minWidth: 0 }}>
                      <p className={styles.filaSemana}>
                        {s.semana === semanaActualKey ? "Esta semana" : s.semana}
                      </p>
                      <p className={styles.filaSub}>
                        {s.seriesHechas > 0
                          ? `${s.seriesHechas} ${s.seriesHechas === 1 ? "serie" : "series"}`
                          : "sin series marcadas"}
                      </p>
                    </div>
                    <div className={styles.filaDerecha}>
                      {delta !== undefined && (
                        <span
                          className={styles.delta}
                          style={{ color: delta > 0 ? "var(--pos)" : "var(--neg)" }}
                        >
                          {delta > 0 ? "↑" : "↓"} {Math.abs(Math.round(delta * 100) / 100)}
                        </span>
                      )}
                      {esRecord && <span className="pr-badge">🏆</span>}
                      <span className={styles.peso} style={{ color: s.maxPeso === null ? "var(--text-faint)" : cTxt }}>
                        {s.maxPeso === null ? "—" : `${s.maxPeso} kg`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>,
    document.getElementById("app-root") || document.body
  );
}
