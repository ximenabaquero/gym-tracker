import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";
import { fmtVolumen, fmtDuracion } from "../../utils/formato.js";

export default function DiaHeader() {
  const { rutina, diaActivo, progresoDia, volumenDia, duracionDia, tema, hayDescanso, iniciarTimer, timerDuracion } = useGym();
  const diaData = rutina[diaActivo];
  const prog = progresoDia(diaActivo);
  const vol = volumenDia(diaActivo);
  const minutos = duracionDia(diaActivo);
  const cTxt = textoColor(diaData?.color, tema);
  const esEntreno = diaData?.ejercicios?.length > 0;

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h1 style={{ fontFamily: "'Space Mono', monospace", fontSize: 30, fontWeight: 700, color: cTxt, lineHeight: 1 }}>
            {diaActivo}
          </h1>
          <p style={{ color: "var(--text-2)", fontSize: 15, marginTop: 5 }}>{diaData?.label}</p>
        </div>
        {prog && (
          <div style={{ textAlign: "right" }}>
            <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 34, fontWeight: 700, color: cTxt }}>
              {prog.pct}%
            </span>
            <p style={{ fontSize: 12, color: "var(--text-3)" }}>completado</p>
          </div>
        )}
      </div>
      {prog && (
        <div className="progress-bar-track" style={{ marginTop: 14 }}>
          <div className="progress-bar-fill" style={{ width: `${prog.pct}%`, background: diaData?.color }} />
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 8 }}>
        {vol ? (
          <p
            style={{ fontSize: 12, color: "var(--text-3)", fontFamily: "'Space Mono', monospace" }}
            title={vol.estimado
              ? "Estimado: alguna serie usa las repeticiones de la rutina porque no anotaste las reales"
              : "Calculado con las repeticiones que anotaste"}
          >
            {fmtVolumen(vol)} movidos{minutos ? ` · ${fmtDuracion(minutos)}` : ""}
          </p>
        ) : minutos ? (
          <p style={{ fontSize: 12, color: "var(--text-3)", fontFamily: "'Space Mono', monospace" }}>
            {fmtDuracion(minutos)}
          </p>
        ) : <span />}
        {esEntreno && !hayDescanso && (
          <button
            className="chip-btn"
            onClick={() => iniciarTimer(timerDuracion)}
            aria-label="Iniciar timer de descanso"
            style={{ color: "var(--text-2)" }}
          >
            ⏱ descanso
          </button>
        )}
      </div>
    </div>
  );
}
