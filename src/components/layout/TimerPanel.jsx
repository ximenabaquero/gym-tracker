import { useDescanso } from "../../context/GymContext.jsx";
import { TABBAR_H } from "../../constants/layout.js";
import styles from "./TimerPanel.module.css";

function mmss(seg) {
  return `${String(Math.floor(seg / 60)).padStart(2, "0")}:${String(seg % 60).padStart(2, "0")}`;
}

export default function TimerPanel() {
  const {
    timer, timerDuracion, iniciarTimer, cerrarTimer,
    pausarTimer, reanudarTimer, extenderTimer, timerAuto, setTimerAuto, sonido, setSonido,
  } = useDescanso();
  if (!timer) return null;

  // --- Estado terminado ---
  if (timer.terminado) {
    return (
      <div className={"timer-panel " + styles.panel} style={{ bottom: TABBAR_H }}>
        <div className={styles.track}>
          <div className={styles.fill} style={{ width: "100%", background: "var(--pos)" }} />
        </div>
        <div className={styles.body}>
          <div>
            <p className={styles.label} style={{ color: "var(--pos)" }}>descanso</p>
            <p className={styles.done} style={{ color: "var(--pos)" }}>¡Listo! 💪</p>
          </div>
          <div className={styles.controls}>
            <button className={styles.ctrl} onClick={() => iniciarTimer(timerDuracion)} aria-label="Repetir descanso">
              ↻ repetir
            </button>
            <button onClick={cerrarTimer} className={styles.close} aria-label="Cerrar timer de descanso">✕</button>
          </div>
        </div>
      </div>
    );
  }

  // --- Corriendo / en pausa ---
  const { restantes, duracion, pausada } = timer;
  const urgente = !pausada && restantes <= 10;
  const barColor = pausada ? "var(--text-3)" : urgente ? "var(--neg)" : "var(--pos)";

  return (
    <div className={"timer-panel " + styles.panel} style={{ bottom: TABBAR_H }}>
      {/* Barra de progreso */}
      <div className={styles.track}>
        <div
          className={styles.fill}
          style={{ width: `${(restantes / duracion) * 100}%`, background: barColor }}
        />
      </div>

      <div className={styles.body}>
        <div>
          <div className={styles.labelRow}>
            <p className={styles.label}>{pausada ? "en pausa" : "descanso"}</p>
            <button
              onClick={() => setTimerAuto((v) => !v)}
              title={timerAuto ? "Timer automático activado" : "Timer automático desactivado"}
              aria-label={timerAuto ? "Desactivar timer automático al completar una serie" : "Activar timer automático al completar una serie"}
              aria-pressed={timerAuto}
              className={styles.bell}
              style={{ opacity: timerAuto ? 1 : 0.4 }}
            >
              ⏱
            </button>
            <button
              onClick={() => setSonido((v) => !v)}
              title={sonido ? "Sonido activado" : "Sonido silenciado"}
              aria-label={sonido ? "Silenciar aviso sonoro" : "Activar aviso sonoro"}
              aria-pressed={sonido}
              className={styles.bell}
              style={{ opacity: sonido ? 1 : 0.4 }}
            >
              {sonido ? "🔔" : "🔕"}
            </button>
          </div>
          <p
            className={styles.time + (urgente ? " timer-urgente" : "")}
            style={{ color: pausada ? "var(--text-3)" : urgente ? "var(--neg)" : "var(--text-1)" }}
          >
            {mmss(restantes)}
          </p>
        </div>

        <div className={styles.controls}>
          <button
            className={styles.ctrl}
            onClick={() => (pausada ? reanudarTimer() : pausarTimer())}
            aria-label={pausada ? "Reanudar descanso" : "Pausar descanso"}
          >
            {pausada ? "▶" : "⏸"}
          </button>
          <button
            className={styles.ctrl}
            onClick={() => extenderTimer(15)}
            aria-label="Añadir 15 segundos"
          >
            +15s
          </button>
          <button onClick={cerrarTimer} className={styles.close} aria-label="Cerrar timer de descanso">✕</button>
        </div>
      </div>

      {/* Presets rápidos: reinician el descanso con esa duración */}
      <div className={styles.presetsRow}>
        {[60, 90, 120].map((s) => (
          <button
            key={s}
            onClick={() => iniciarTimer(s)}
            className={styles.preset}
            style={{
              background: timerDuracion === s ? "var(--surface-hi)" : "none",
              color: timerDuracion === s ? "var(--text-1)" : "var(--text-3)",
            }}
          >
            {mmss(s)}
          </button>
        ))}
      </div>
    </div>
  );
}
