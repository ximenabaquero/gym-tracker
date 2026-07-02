import { useGym } from "../../context/GymContext.jsx";
import { TABBAR_H } from "../../constants/layout.js";
import styles from "./TimerPanel.module.css";

export default function TimerPanel() {
  const { timer, timerDuracion, iniciarTimer, cerrarTimer, timerEnabled, setTimerEnabled } = useGym();
  if (!timer) return null;

  const urgente = timer.restantes <= 10;

  return (
    <div className={"timer-panel " + styles.panel} style={{ bottom: TABBAR_H }}>
      {/* Barra de progreso */}
      <div className={styles.track}>
        <div
          className={styles.fill}
          style={{
            width: `${(timer.restantes / timer.duracion) * 100}%`,
            background: urgente ? "var(--neg)" : "var(--pos)",
          }}
        />
      </div>
      <div className={styles.body}>
        <div>
          <div className={styles.labelRow}>
            <p className={styles.label}>descanso</p>
            <button
              onClick={() => setTimerEnabled((v) => !v)}
              title={timerEnabled ? "Desactivar timer automático" : "Activar timer automático"}
              className={styles.bell}
              style={{ opacity: timerEnabled ? 1 : 0.4 }}
            >
              {timerEnabled ? "🔔" : "🔕"}
            </button>
          </div>
          <p
            className={styles.time + (urgente ? " timer-urgente" : "")}
            style={{ color: urgente ? "var(--neg)" : "var(--text-1)" }}
          >
            {String(Math.floor(timer.restantes / 60)).padStart(2, "0")}:{String(timer.restantes % 60).padStart(2, "0")}
          </p>
        </div>
        <div className={styles.controls}>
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
              {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
            </button>
          ))}
          <button onClick={cerrarTimer} className={styles.close}>✕</button>
        </div>
      </div>
    </div>
  );
}
