import { useGym } from "../../context/GymContext.jsx";
import { TABBAR_H } from "../../constants/layout.js";
import styles from "./TabBar.module.css";

const TABS = [
  {
    id: "tracker",
    label: "Hoy",
    icon: <path d="M3 9.5 12 3l9 6.5V21a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1V9.5z" />,
  },
  {
    id: "historial",
    label: "Historial",
    icon: <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />,
  },
  {
    id: "progreso",
    label: "Progreso",
    icon: <><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></>,
  },
  {
    id: "editor",
    label: "Rutina",
    icon: <><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></>,
  },
];

export default function TabBar() {
  const { vista, irAVista } = useGym();
  return (
    <div className={styles.bar} style={{ height: TABBAR_H }}>
      {TABS.map((t) => {
        const activo = vista === t.id;
        return (
          <button
            key={t.id}
            onClick={() => irAVista(t.id)}
            className={styles.tab}
            style={{ color: activo ? "var(--text-1)" : "var(--text-3)" }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={activo ? 2 : 1.6} strokeLinecap="round" strokeLinejoin="round">
              {t.icon}
            </svg>
            <span style={{ fontWeight: activo ? 700 : 400 }}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
