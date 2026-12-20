// Tarjeta de edición de un ejercicio: nombre (con autocompletado del catálogo),
// series/reps (steppers), vincular al catálogo (🔗/📖) y acciones de orden
// (↑ ↓), duplicar (⧉) y eliminar (✕).
import { useState } from "react";
import { useCatalogo } from "../../hooks/useCatalogo.js";
import { filtrarCatalogo, urlImagen, musculoES, nombreES } from "../../utils/catalogo.js";

const accionBtn = {
  background: "transparent", border: "1px solid var(--border-hi)",
  borderRadius: 10, color: "var(--text-2)", cursor: "pointer",
  padding: "10px 12px", fontSize: 14, minHeight: 44, minWidth: 40,
  lineHeight: 1,
};

// Dropdown de sugerencias del catálogo. Vive en un componente propio para que
// useCatalogo (y el fetch del índice) solo corra cuando la usuaria escribe.
function Sugerencias({ texto, onPick }) {
  const { lista } = useCatalogo();
  if (!lista) return null;
  const sugerencias = filtrarCatalogo(lista, { texto }).slice(0, 6);
  if (!sugerencias.length) return null;
  return (
    <div
      style={{
        position: "absolute", top: "100%", left: 0, right: 0, zIndex: 50,
        marginTop: 4, background: "var(--surface)", border: "1px solid var(--border-hi)",
        borderRadius: 12, boxShadow: "0 8px 24px var(--shadow-color)", overflow: "hidden",
      }}
    >
      {sugerencias.map((s) => (
        <button
          key={s.id}
          // onMouseDown para ganarle al blur del input
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(s);
          }}
          style={{
            display: "flex", alignItems: "center", gap: 10, width: "100%",
            background: "none", border: "none", cursor: "pointer",
            padding: "8px 10px", textAlign: "left", color: "var(--text-1)",
          }}
        >
          <img
            src={urlImagen(s)}
            alt=""
            loading="lazy"
            crossOrigin="anonymous"
            style={{ width: 32, height: 32, borderRadius: 8, objectFit: "cover", background: "var(--surface-hi)", flexShrink: 0 }}
            onError={(e) => (e.target.style.visibility = "hidden")}
          />
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {nombreES(s)}
            </span>
            <span style={{ display: "block", fontSize: 11, color: "var(--text-3)" }}>{musculoES(s.target)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

export default function EjercicioEditForm({ ej, idx, total, onUpdate, onRemove, onMove, onDuplicate, onSugerencia, onVincular, onVerDetalle }) {
  const esPrimero = idx === 0;
  const esUltimo = idx === total - 1;
  const [conFoco, setConFoco] = useState(false);
  // Autocompletar solo mientras se escribe un ejercicio aún sin vincular.
  const mostrarSugerencias = conFoco && !ej.catalogoId && ej.nombre.trim().length >= 2;

  return (
    <div style={{ background: "var(--surface)", borderRadius: 16, padding: "16px", marginBottom: 12, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
      <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0, position: "relative" }}>
          <input
            value={ej.nombre}
            onChange={(e) => onUpdate(idx, "nombre", e.target.value)}
            onFocus={() => setConFoco(true)}
            onBlur={() => setConFoco(false)}
            aria-label="Nombre del ejercicio"
            style={{
              width: "100%", background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
              borderRadius: 10, color: "var(--text-1)", padding: "10px 12px",
              fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none",
            }}
          />
          {mostrarSugerencias && <Sugerencias texto={ej.nombre} onPick={(s) => onSugerencia(idx, s)} />}
        </div>
        <button
          onClick={() => (ej.catalogoId ? onVerDetalle(idx) : onVincular(idx))}
          aria-label={ej.catalogoId ? `Ver ${ej.nombre} en el catálogo` : `Vincular ${ej.nombre} al catálogo`}
          title={ej.catalogoId ? "Ver en el catálogo" : "Vincular al catálogo (GIF + instrucciones)"}
          style={{ ...accionBtn, color: ej.catalogoId ? "var(--text-1)" : "var(--text-3)" }}
        >{ej.catalogoId ? "📖" : "🔗"}</button>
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
        {/* Las primeras N series son calentamiento: no cuentan como volumen de trabajo.
            Se deja siempre al menos una serie efectiva. */}
        <Stepper
          label="cal."
          value={ej.calentamiento || 0}
          onDec={() => onUpdate(idx, "calentamiento", Math.max(0, (ej.calentamiento || 0) - 1))}
          onInc={() => onUpdate(idx, "calentamiento", Math.min(ej.series - 1, (ej.calentamiento || 0) + 1))}
          titulo="Series de calentamiento: las primeras, no suman volumen"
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

function Stepper({ label, value, onDec, onInc, titulo }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }} title={titulo}>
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
