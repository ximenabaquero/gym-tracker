// Tarjeta de edición de un ejercicio: nombre, series/reps (steppers) y acciones
// de orden (↑ ↓), duplicar (⧉) y eliminar (✕).

const accionBtn = {
  background: "transparent", border: "1px solid var(--border-hi)",
  borderRadius: 10, color: "var(--text-2)", cursor: "pointer",
  padding: "10px 12px", fontSize: 14, minHeight: 44, minWidth: 40,
  lineHeight: 1,
};

export default function EjercicioEditForm({ ej, idx, total, onUpdate, onRemove, onMove, onDuplicate }) {
  const esPrimero = idx === 0;
  const esUltimo = idx === total - 1;

  return (
    <div style={{ background: "var(--surface)", borderRadius: 16, padding: "16px", marginBottom: 12, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
      <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
        <input
          value={ej.nombre}
          onChange={(e) => onUpdate(idx, "nombre", e.target.value)}
          aria-label="Nombre del ejercicio"
          style={{
            flex: 1, minWidth: 0, background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
            borderRadius: 10, color: "var(--text-1)", padding: "10px 12px",
            fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none",
          }}
        />
        <button
          onClick={() => onRemove(idx)}
          aria-label={`Eliminar ejercicio ${ej.nombre}`}
          title="Eliminar ejercicio"
          style={{ ...accionBtn, color: "var(--neg)", fontSize: 15 }}
        >✕</button>
      </div>
      <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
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
        <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
          <button
            onClick={() => onMove(idx, -1)}
            disabled={esPrimero}
            aria-label={`Subir ${ej.nombre}`}
            title="Subir"
            style={{ ...accionBtn, opacity: esPrimero ? 0.3 : 1, cursor: esPrimero ? "default" : "pointer" }}
          >↑</button>
          <button
            onClick={() => onMove(idx, 1)}
            disabled={esUltimo}
            aria-label={`Bajar ${ej.nombre}`}
            title="Bajar"
            style={{ ...accionBtn, opacity: esUltimo ? 0.3 : 1, cursor: esUltimo ? "default" : "pointer" }}
          >↓</button>
          <button
            onClick={() => onDuplicate(idx)}
            aria-label={`Duplicar ${ej.nombre}`}
            title="Duplicar ejercicio"
            style={accionBtn}
          >⧉</button>
        </div>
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
          aria-label={`Bajar ${label}`}
          style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
        >−</button>
        <span style={{ color: "var(--text-1)", fontSize: 14, fontFamily: "'Space Mono', monospace", minWidth: 24, textAlign: "center" }}>{value}</span>
        <button
          onClick={onInc}
          aria-label={`Subir ${label}`}
          style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
        >+</button>
      </div>
    </div>
  );
}
