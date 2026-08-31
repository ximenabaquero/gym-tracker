import { useEffect } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { DIAS } from "../../constants/rutina.js";
import { textoColor } from "../../utils/color.js";

export default function DiaNav() {
  const { rutina, diaActivo, setDiaActivo, hoy, progresoDia, diaCompletado, hoyBtnRef, tema, esSemanaActual } = useGym();

  // Auto-scroll al día de hoy al abrir.
  useEffect(() => {
    hoyBtnRef.current?.scrollIntoView({ inline: "center", behavior: "smooth", block: "nearest" });
  }, [hoyBtnRef]);

  return (
    <div style={{ display: "flex", gap: 8, padding: "16px 24px", overflowX: "auto", borderBottom: "1px solid var(--border)" }}>
      {DIAS.map((dia) => {
        const esActivo = dia === diaActivo;
        const esHoy = esSemanaActual && dia === hoy;
        const prog = progresoDia(dia);
        const completado = diaCompletado(dia);
        const color = rutina[dia]?.color || "#888";
        const colorTxt = textoColor(color, tema);
        return (
          <button
            key={dia}
            ref={esHoy ? hoyBtnRef : null}
            className="dia-btn"
            onClick={() => setDiaActivo(dia)}
            style={{
              background: esActivo ? color : "var(--surface)",
              color: esActivo ? "var(--on-accent)" : colorTxt,
              padding: "11px 15px", borderRadius: 14, minWidth: "fit-content",
              border: esHoy && !esActivo ? `2px solid ${color}` : "2px solid transparent",
              boxShadow: esActivo ? `0 4px 16px ${color}55` : "var(--shadow-sm)",
            }}
          >
            <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>
              {dia.slice(0, 3)}
            </div>
            {prog !== null && (
              <div style={{ fontSize: 11, marginTop: 3, opacity: 0.85, fontWeight: 700 }}>
                {completado ? "✓" : `${prog.hechas}/${prog.total}`}
              </div>
            )}
            {esHoy && (
              <div className="hoy-dot" style={{
                width: 5, height: 5, borderRadius: "50%",
                background: esActivo ? "var(--on-accent)" : color,
                margin: "4px auto 0",
              }} />
            )}
          </button>
        );
      })}
    </div>
  );
}
