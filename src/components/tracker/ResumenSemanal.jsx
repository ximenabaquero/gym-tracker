import { useGym } from "../../context/GymContext.jsx";
import { DIAS } from "../../constants/rutina.js";
import { fmtVolumen, fmtMeta, sumarVolumenes } from "../../utils/formato.js";

export default function ResumenSemanal() {
  const {
    finRef, streak, compartir, dias, ajustes, hoy, setDiaActivo,
    progresoDia, diaCompletado, confirmarLimpiar, setConfirmarLimpiar, limpiarSemana,
    volumenDia,
  } = useGym();

  const volSemana = sumarVolumenes(DIAS.map((d) => volumenDia(d)));

  return (
    <div ref={finRef} style={{ marginTop: 24, background: "var(--surface)", borderRadius: 18, padding: 20, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 12, letterSpacing: 2, color: "var(--text-3)", textTransform: "uppercase" }}>
          Resumen semanal
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {streak > 0 && (
            <span
              title={`La racha se mantiene completando ${fmtMeta(ajustes.weeklyGoalDays)}`}
              style={{ fontSize: 13, color: "var(--text-2)", fontFamily: "'Space Mono', monospace" }}
            >
              🔥 {streak} {streak === 1 ? "semana" : "semanas"}
            </span>
          )}
          <button onClick={compartir} className="icon-btn" title="Compartir resumen" aria-label="Compartir resumen de la semana">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
          </button>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
        {DIAS.map((dia) => {
          const prog = progresoDia(dia);
          const comp = diaCompletado(dia);
          const color = dias[dia].color;
          const esHoyDia = dia === hoy;
          return (
            <button key={dia} onClick={() => setDiaActivo(dia)} style={{ textAlign: "center", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
              <div style={{
                width: "100%", aspectRatio: "1", borderRadius: 10,
                background: comp ? color : prog === null ? "var(--surface-hi)" : `${color}26`,
                border: esHoyDia ? `2px solid ${color}` : "1px solid transparent",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 15, marginBottom: 4, color: comp ? "var(--on-accent)" : color,
              }}>
                {comp ? "✓" : prog === null ? "" : prog.hechas > 0 ? "·" : ""}
              </div>
              <span style={{ fontSize: 10, color: "var(--text-faint)", fontFamily: "'Space Mono', monospace" }}>
                {dia.slice(0, 3)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Volumen semanal + regla de la racha */}
      {(volSemana || streak > 0) && (
        <div style={{ marginTop: 14, textAlign: "center" }}>
          {volSemana && (
            <p
              style={{ fontSize: 12, color: "var(--text-3)", fontFamily: "'Space Mono', monospace" }}
              title={volSemana.estimado
                ? "Estimado: alguna serie usa las repeticiones de la rutina porque no anotaste las reales"
                : "Calculado con las repeticiones que anotaste"}
            >
              {fmtVolumen(volSemana)} movidos esta semana
            </p>
          )}
          <p style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 6, lineHeight: 1.5 }}>
            🔥 la racha se mantiene completando {fmtMeta(ajustes.weeklyGoalDays)}
          </p>
        </div>
      )}

      {/* Limpiar semana */}
      <div style={{ marginTop: 18, textAlign: "center" }}>
        {confirmarLimpiar ? (
          <div style={{ display: "flex", gap: 8, justifyContent: "center", alignItems: "center" }}>
            <span style={{ fontSize: 13, color: "var(--text-2)" }}>¿Segura?</span>
            <button
              onClick={limpiarSemana}
              style={{
                background: "var(--neg)", border: "none",
                borderRadius: 10, color: "#fff", cursor: "pointer",
                padding: "8px 16px", fontSize: 13, minHeight: 40,
                fontFamily: "'DM Sans', sans-serif", fontWeight: 700,
              }}
            >sí, limpiar</button>
            <button
              onClick={() => setConfirmarLimpiar(false)}
              style={{
                background: "none", border: "1px solid var(--border)",
                borderRadius: 10, color: "var(--text-3)", cursor: "pointer",
                padding: "8px 16px", fontSize: 13, minHeight: 40,
                fontFamily: "'DM Sans', sans-serif",
              }}
            >cancelar</button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmarLimpiar(true)}
            style={{
              background: "none", border: "none",
              color: "var(--text-faint)", cursor: "pointer",
              fontSize: 12, letterSpacing: 1, padding: "6px 10px",
              fontFamily: "'Space Mono', monospace",
            }}
          >limpiar semana actual</button>
        )}
      </div>
    </div>
  );
}
