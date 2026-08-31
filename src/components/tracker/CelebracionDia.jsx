import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";
import { fmtVolumen, fmtDuracion } from "../../utils/formato.js";

export default function CelebracionDia() {
  const { rutina, diaActivo, progresoDia, volumenDia, duracionDia, streak, compartir, tema, recordDeSemana } = useGym();
  const diaData = rutina[diaActivo];
  const cTxt = textoColor(diaData?.color, tema);
  const prog = progresoDia(diaActivo);
  const vol = volumenDia(diaActivo);
  const minutos = duracionDia(diaActivo);

  const completo = prog && prog.pct === 100 && diaData?.ejercicios?.length > 0;
  if (!completo) return null;

  // Récords batidos en los ejercicios de este día.
  const records = diaData.ejercicios.filter((e) => recordDeSemana(e.id));

  return (
    <div className="celeb" style={{
      background: `linear-gradient(135deg, ${diaData.color}22, ${diaData.color}0d)`,
      border: `1px solid ${diaData.color}55`, borderRadius: 20,
      padding: "22px 20px", marginBottom: 18, textAlign: "center",
    }}>
      <div style={{ fontSize: 44, marginBottom: 6 }}>🎉</div>
      <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 17, fontWeight: 700, color: cTxt, letterSpacing: 0.5 }}>
        ¡Día completado!
      </p>
      <p style={{ fontSize: 13, color: "var(--text-2)", marginTop: 6 }}>
        {vol ? `${fmtVolumen(vol)} movidos` : "Buen trabajo"}
        {minutos ? `  ·  ⏱ ${fmtDuracion(minutos)}` : ""}
        {streak > 0 ? `  ·  🔥 ${streak} ${streak === 1 ? "semana" : "semanas"}` : ""}
      </p>
      {records.length > 0 && (
        <p style={{ marginTop: 10 }}>
          <span className="pr-badge nuevo" style={{ fontSize: 12, padding: "4px 10px" }}>
            🏆 {records.length === 1
              ? `récord en ${records[0].nombre}`
              : `${records.length} récords nuevos`}
          </span>
        </p>
      )}
      <button
        onClick={compartir}
        style={{
          marginTop: 14, background: diaData.color, border: "none",
          borderRadius: 12, padding: "12px 24px", color: "var(--on-accent)",
          fontWeight: 700, fontSize: 14, cursor: "pointer",
          fontFamily: "'DM Sans', sans-serif", minHeight: 46,
          boxShadow: `0 4px 16px ${diaData.color}44`,
        }}
      >Compartir resumen →</button>
    </div>
  );
}
