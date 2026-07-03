import { DIAS } from "../../constants/rutina.js";
import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";

export default function DiaSelector({ rutinaEdit, diaEdicion, onSelect }) {
  const { tema } = useGym();
  return (
    <div style={{ display: "flex", gap: 8, padding: "14px 24px", overflowX: "auto", borderBottom: "1px solid var(--border)" }}>
      {DIAS.map((d) => {
        const isActive = d === diaEdicion;
        const c = rutinaEdit[d]?.color || "#888";
        return (
          <button
            key={d}
            onClick={() => onSelect(d)}
            style={{
              background: isActive ? c : "var(--surface)",
              color: isActive ? "var(--on-accent)" : textoColor(c, tema),
              border: "1px solid " + (isActive ? "transparent" : "var(--border)"),
              borderRadius: 12, padding: "10px 14px",
              cursor: "pointer", minWidth: "fit-content", minHeight: 44,
              fontFamily: "'Space Mono', monospace", fontSize: 11,
              fontWeight: 700, letterSpacing: 1,
            }}
          >
            {d.slice(0, 3)}
          </button>
        );
      })}
    </div>
  );
}
