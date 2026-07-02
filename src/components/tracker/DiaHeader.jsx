import { useGym } from "../../context/GymContext.jsx";

export default function DiaHeader() {
  const { rutina, diaActivo, progresoDia, volumenDia } = useGym();
  const diaData = rutina[diaActivo];
  const prog = progresoDia(diaActivo);
  const vol = volumenDia(diaActivo);

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h1 style={{ fontFamily: "'Space Mono', monospace", fontSize: 30, fontWeight: 700, color: diaData?.color, lineHeight: 1 }}>
            {diaActivo}
          </h1>
          <p style={{ color: "var(--text-2)", fontSize: 15, marginTop: 5 }}>{diaData?.label}</p>
        </div>
        {prog && (
          <div style={{ textAlign: "right" }}>
            <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 34, fontWeight: 700, color: diaData?.color }}>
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
      {vol ? (
        <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 8, fontFamily: "'Space Mono', monospace" }}>
          ≈ {vol.toLocaleString("es")} kg movidos
        </p>
      ) : null}
    </div>
  );
}
