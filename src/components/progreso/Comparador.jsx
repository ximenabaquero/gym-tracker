import { useState } from "react";

const selectStyle = {
  background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
  borderRadius: 10, color: "var(--text-1)", padding: "10px 8px",
  fontSize: 13, fontFamily: "'Space Mono', monospace", outline: "none",
  minHeight: 44, width: "100%",
};

// Comparador "antes vs ahora": dos fotos lado a lado con selector de semana.
export default function Comparador({ fotos }) {
  const [elegidaA, setSemA] = useState(fotos[0]?.semana);
  const [elegidaB, setSemB] = useState(fotos[fotos.length - 1]?.semana);

  // Si cambia la lista (subida/borrado), la selección se RECALCULA en vez de
  // corregirse con un efecto: así nunca hay un render intermedio con una semana
  // que ya no existe, y sobra un ciclo de render por cada cambio de la galería.
  const semA = fotos.some((f) => f.semana === elegidaA) ? elegidaA : fotos[0]?.semana;
  const semB = fotos.some((f) => f.semana === elegidaB) ? elegidaB : fotos[fotos.length - 1]?.semana;

  if (fotos.length < 2) return null;

  const fotoA = fotos.find((f) => f.semana === semA);
  const fotoB = fotos.find((f) => f.semana === semB);
  const deltaSemanas = fotoA && fotoB
    ? Math.round((new Date(fotoB.semana) - new Date(fotoA.semana)) / (7 * 24 * 3600 * 1000))
    : 0;

  return (
    <div style={{ marginTop: 28 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 12 }}>
        <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 12, letterSpacing: 2, color: "var(--text-3)", textTransform: "uppercase" }}>
          Antes vs ahora
        </p>
        {deltaSemanas > 0 && (
          <span style={{ fontSize: 12, color: "var(--text-2)", fontFamily: "'Space Mono', monospace" }}>
            {deltaSemanas} {deltaSemanas === 1 ? "semana" : "semanas"} de diferencia 💪
          </span>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {[
          { foto: fotoA, sem: semA, set: setSemA, label: "Semana antes" },
          { foto: fotoB, sem: semB, set: setSemB, label: "Semana después" },
        ].map(({ foto, sem, set, label }, i) => (
          <div key={i}>
            <select value={sem || ""} onChange={(e) => set(e.target.value)} aria-label={label} style={selectStyle}>
              {fotos.map((f) => (
                <option key={f.semana} value={f.semana}>{f.semana}</option>
              ))}
            </select>
            {foto && (
              <img
                src={foto.url}
                alt={`Foto de progreso, semana del ${foto.semana}`}
                style={{
                  width: "100%", aspectRatio: "3/4", objectFit: "cover",
                  borderRadius: 14, marginTop: 8, border: "1px solid var(--border)",
                  background: "var(--surface-hi)",
                }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
