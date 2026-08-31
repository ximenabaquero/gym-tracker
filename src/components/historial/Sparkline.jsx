// `w`/`h` por defecto son el tamaño de la fila del historial; el detalle de un
// ejercicio la reutiliza más grande. Con `tendencia={false}` se omite la flecha.
export default function Sparkline({ values, color, w = 88, h = 32, tendencia = true }) {
  const nonNull = values.filter((v) => v !== null);
  if (nonNull.length < 2) {
    return (
      <span style={{ fontSize: 12, color: "var(--text-faint)", fontFamily: "'Space Mono', monospace" }}>
        {nonNull.length === 1 ? nonNull[0] + "kg" : "—"}
      </span>
    );
  }
  const min = Math.min(...nonNull);
  const max = Math.max(...nonNull);
  const range = max - min || 1;
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * w,
    y: v === null ? null : h - ((v - min) / range) * (h - 8) - 4,
    v,
  }));
  const valid = pts.filter((p) => p.y !== null);
  const d = valid.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const last = valid[valid.length - 1];
  const prev = valid[valid.length - 2];
  const trend = last.v > prev.v ? "↑" : last.v < prev.v ? "↓" : "—";
  const trendColor = trend === "↑" ? "var(--pos)" : trend === "↓" ? "var(--neg)" : "var(--text-faint)";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <svg width={w} height={h} style={{ overflow: "visible" }}>
        <path d={d} fill="none" stroke={color + "40"} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {last && <circle cx={last.x} cy={last.y} r={3} fill={color} />}
      </svg>
      {tendencia && (
        <span style={{ fontSize: 14, fontWeight: 700, color: trendColor, fontFamily: "'Space Mono', monospace", minWidth: 16 }}>
          {trend}
        </span>
      )}
    </div>
  );
}
