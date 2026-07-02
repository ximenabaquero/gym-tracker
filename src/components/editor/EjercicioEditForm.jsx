// Tarjeta de edición de un ejercicio: nombre, series y reps (con steppers).

export default function EjercicioEditForm({ ej, idx, onUpdate, onRemove }) {
  return (
    <div style={{ background: "var(--surface)", borderRadius: 16, padding: "16px", marginBottom: 12, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
      <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
        <input
          value={ej.nombre}
          onChange={(e) => onUpdate(idx, "nombre", e.target.value)}
          style={{
            flex: 1, background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
            borderRadius: 10, color: "var(--text-1)", padding: "10px 12px",
            fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none",
          }}
        />
        <button
          onClick={() => onRemove(idx)}
          style={{
            background: "transparent", border: "1px solid var(--border-hi)",
            borderRadius: 10, color: "var(--neg)", cursor: "pointer",
            padding: "10px 13px", fontSize: 15, minHeight: 44,
          }}
        >✕</button>
      </div>
      <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
        <Stepper
          label="series" value={ej.series}
          onDec={() => onUpdate(idx, "series", Math.max(1, ej.series - 1))}
          onInc={() => onUpdate(idx, "series", Math.min(10, ej.series + 1))}
        />
        <span style={{ color: "var(--text-faint)" }}>×</span>
        <Stepper
          label="reps" value={ej.reps}
          onDec={() => onUpdate(idx, "reps", Math.max(1, ej.reps - 1))}
          onInc={() => onUpdate(idx, "reps", Math.min(100, ej.reps + 1))}
        />
      </div>
    </div>
  );
}

function Stepper({ label, value, onDec, onInc }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ fontSize: 12, color: "var(--text-3)" }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", background: "var(--surface-hi)", border: "1px solid var(--border-hi)", borderRadius: 10, overflow: "hidden" }}>
        <button
          onClick={onDec}
          style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
        >−</button>
        <span style={{ color: "var(--text-1)", fontSize: 14, fontFamily: "'Space Mono', monospace", minWidth: 24, textAlign: "center" }}>{value}</span>
        <button
          onClick={onInc}
          style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
        >+</button>
      </div>
    </div>
  );
}
