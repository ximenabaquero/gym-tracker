import { useState, useEffect, useRef } from "react";

const RUTINA_DEFAULT = {
  LUNES: {
    label: "Descanso 🛌",
    color: "#A0A0B0",
    ejercicios: [],
  },
  MARTES: {
    label: "Lower A 🍑",
    color: "#FF6B9D",
    ejercicios: [
      { nombre: "Hip Thrust con barra", series: 4, reps: 8 },
      { nombre: "Sentadilla profunda (back squat)", series: 4, reps: 8 },
      { nombre: "Romanian Deadlift", series: 3, reps: 12 },
      { nombre: "Abducción de cadera (máquina)", series: 3, reps: 15 },
      { nombre: "Gemelos en prensa", series: 3, reps: 15 },
    ],
  },
  MIÉRCOLES: {
    label: "Descanso 🛌",
    color: "#A0A0B0",
    ejercicios: [],
  },
  JUEVES: {
    label: "Upper 🟡",
    color: "#FFD93D",
    ejercicios: [
      { nombre: "Press inclinado con mancuernas", series: 3, reps: 12 },
      { nombre: "Remo en máquina", series: 3, reps: 12 },
      { nombre: "Elevaciones laterales", series: 3, reps: 15 },
      { nombre: "Curl de bíceps en polea", series: 3, reps: 12 },
      { nombre: "Extensión de tríceps sobre cabeza", series: 3, reps: 12 },
      { nombre: "Plancha (core)", series: 3, reps: 40 },
      { nombre: "Crunch en polea o suelo", series: 3, reps: 15 },
    ],
  },
  VIERNES: {
    label: "Push 🔵",
    color: "#60A5FA",
    ejercicios: [
      { nombre: "Press de banca plano con barra", series: 4, reps: 8 },
      { nombre: "Press inclinado con mancuernas", series: 3, reps: 12 },
      { nombre: "Press militar con barra", series: 3, reps: 12 },
      { nombre: "Elevaciones laterales", series: 3, reps: 15 },
      { nombre: "Extensión de tríceps en polea (rope)", series: 3, reps: 12 },
      { nombre: "Fondos en banco o paralelas", series: 2, reps: 12 },
    ],
  },
  SÁBADO: {
    label: "Lower B 🍑",
    color: "#C77DFF",
    ejercicios: [
      { nombre: "Bulgarian Split Squat", series: 4, reps: 12 },
      { nombre: "Hip Thrust con banda", series: 3, reps: 12 },
      { nombre: "Prensa inclinada (pie alto)", series: 3, reps: 12 },
      { nombre: "Cable Kickback / patada en polea", series: 3, reps: 15 },
      { nombre: "Curl femoral acostada", series: 3, reps: 12 },
    ],
  },
  DOMINGO: {
    label: "Pull 🟢",
    color: "#34D399",
    ejercicios: [
      { nombre: "Jalón al pecho (agarre ancho)", series: 4, reps: 10 },
      { nombre: "Remo con barra", series: 4, reps: 10 },
      { nombre: "Remo en polea baja (agarre neutro)", series: 3, reps: 12 },
      { nombre: "Pull-over en polea", series: 3, reps: 12 },
      { nombre: "Curl de bíceps con barra", series: 3, reps: 12 },
      { nombre: "Curl martillo con mancuernas", series: 2, reps: 12 },
    ],
  },
};

const DIAS = ["LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO", "DOMINGO"];
const COLORES_PRESET = ["#FF6B9D", "#FF9A3C", "#4ECDC4", "#A0A0B0", "#C77DFF", "#FFD93D", "#74C69D", "#F87171", "#60A5FA", "#34D399"];

function getHoy() {
  const d = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];
  return d[new Date().getDay()];
}

function getCurrentWeekKey() {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const lunes = new Date(now.getFullYear(), now.getMonth(), diff);
  return lunes.toISOString().split("T")[0];
}

function getWeeksBefore(baseWeekKey, n) {
  const weeks = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(baseWeekKey + "T12:00:00");
    d.setDate(d.getDate() - i * 7);
    weeks.push(d.toISOString().split("T")[0]);
  }
  return weeks;
}

function getMaxPeso(registros, weekKey, ejercicioNombre) {
  let max = null;
  for (const [key, val] of Object.entries(registros)) {
    if (
      key.startsWith(weekKey + "_") &&
      key.includes("_" + ejercicioNombre + "_") &&
      key.endsWith("_peso")
    ) {
      const num = parseFloat(val);
      if (!isNaN(num) && (max === null || num > max)) max = num;
    }
  }
  return max;
}

function calcularStreak(registros, rutina) {
  const semanaActual = getCurrentWeekKey();
  let streak = 0;
  let weekKey = semanaActual;
  const diasEntrenamiento = DIAS.filter((d) => rutina[d]?.ejercicios?.length > 0);

  for (let i = 0; i < 104; i++) {
    const diasCompletados = diasEntrenamiento.filter((dia) => {
      const ejs = rutina[dia]?.ejercicios || [];
      let total = 0, done = 0;
      ejs.forEach((e) => {
        for (let s = 0; s < e.series; s++) {
          total++;
          if (registros[`${weekKey}_${dia}_${e.nombre}_${s}_check`]) done++;
        }
      });
      return total > 0 && done === total;
    });
    if (diasCompletados.length >= 3) {
      streak++;
    } else {
      // Si es la semana actual, puede estar en progreso — no romper racha
      if (i === 0) { weekKey = new Date(weekKey + "T12:00:00"); weekKey.setDate(weekKey.getDate() - 7); weekKey = weekKey.toISOString().split("T")[0]; continue; }
      break;
    }
    const d = new Date(weekKey + "T12:00:00");
    d.setDate(d.getDate() - 7);
    weekKey = d.toISOString().split("T")[0];
  }
  return streak;
}

// Formatea un número de peso quitando ceros/decimales innecesarios (22.5 -> "22.5", 20.0 -> "20")
function fmtPeso(n) {
  const v = Math.round(n * 100) / 100;
  return String(v);
}

function Sparkline({ values, color }) {
  const nonNull = values.filter((v) => v !== null);
  if (nonNull.length < 2) {
    return (
      <span style={{ fontSize: 12, color: "var(--text-faint)", fontFamily: "'Space Mono', monospace" }}>
        {nonNull.length === 1 ? nonNull[0] + "kg" : "—"}
      </span>
    );
  }
  const w = 88, h = 32;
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
      <svg width={w} height={h}>
        <path d={d} fill="none" stroke={color + "40"} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {last && <circle cx={last.x} cy={last.y} r={3} fill={color} />}
      </svg>
      <span style={{ fontSize: 14, fontWeight: 700, color: trendColor, fontFamily: "'Space Mono', monospace", minWidth: 16 }}>
        {trend}
      </span>
    </div>
  );
}

function HistorialView({ rutina, registros, semana }) {
  const weeks = getWeeksBefore(semana, 8);
  const [semanaIdx, setSemanaIdx] = useState(weeks.length - 1);
  const semanaActual = weeks[semanaIdx];

  return (
    <div style={{ padding: "24px", maxWidth: 600, margin: "0 auto" }}>
      {/* Navegación de semanas */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, gap: 8 }}>
        <button
          onClick={() => semanaIdx > 0 && setSemanaIdx((i) => i - 1)}
          style={{
            background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12,
            color: semanaIdx > 0 ? "var(--text-2)" : "var(--text-faint)",
            cursor: semanaIdx > 0 ? "pointer" : "default",
            padding: "10px 16px", fontSize: 13, fontFamily: "'DM Sans', sans-serif", minHeight: 44,
          }}
        >← anterior</button>
        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 10, color: "var(--text-3)", fontFamily: "'Space Mono', monospace", letterSpacing: 1, textTransform: "uppercase" }}>
            {semanaActual === semana ? "esta semana" : "semana del"}
          </p>
          <p style={{ fontSize: 14, color: "var(--text-1)", fontFamily: "'Space Mono', monospace", marginTop: 2 }}>
            {semanaActual}
          </p>
        </div>
        <button
          onClick={() => semanaIdx < weeks.length - 1 && setSemanaIdx((i) => i + 1)}
          style={{
            background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12,
            color: semanaIdx < weeks.length - 1 ? "var(--text-2)" : "var(--text-faint)",
            cursor: semanaIdx < weeks.length - 1 ? "pointer" : "default",
            padding: "10px 16px", fontSize: 13, fontFamily: "'DM Sans', sans-serif", minHeight: 44,
          }}
        >siguiente →</button>
      </div>

      {/* Grid de días completados */}
      <div style={{ marginBottom: 28 }}>
        <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", marginBottom: 12, textTransform: "uppercase" }}>
          Completado esa semana
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
          {DIAS.map((dia) => {
            const ejs = rutina[dia]?.ejercicios || [];
            const color = rutina[dia]?.color || "#888";
            if (!ejs.length) return (
              <div key={dia} style={{ textAlign: "center" }}>
                <div style={{ width: "100%", aspectRatio: "1", borderRadius: 10, background: "var(--surface)", border: "1px solid var(--border)" }} />
                <span style={{ fontSize: 10, color: "var(--text-faint)", fontFamily: "'Space Mono', monospace" }}>{dia.slice(0, 3)}</span>
              </div>
            );
            let total = 0, done = 0;
            ejs.forEach((e) => {
              for (let s = 0; s < e.series; s++) {
                total++;
                if (registros[`${semanaActual}_${dia}_${e.nombre}_${s}_check`]) done++;
              }
            });
            const pct = total ? done / total : 0;
            return (
              <div key={dia} style={{ textAlign: "center" }}>
                <div style={{
                  width: "100%", aspectRatio: "1", borderRadius: 10,
                  background: pct === 1 ? color : pct > 0 ? color + "26" : "var(--surface)",
                  border: pct > 0 ? "1px solid transparent" : "1px solid var(--border)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 11, fontWeight: 700, color: pct === 1 ? "var(--on-accent)" : color,
                  fontFamily: "'Space Mono', monospace",
                }}>
                  {pct === 1 ? "✓" : pct > 0 ? Math.round(pct * 100) + "%" : ""}
                </div>
                <span style={{ fontSize: 10, color: "var(--text-faint)", fontFamily: "'Space Mono', monospace" }}>{dia.slice(0, 3)}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sparklines por ejercicio */}
      <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", marginBottom: 12, textTransform: "uppercase" }}>
        Progresión de peso (8 semanas)
      </p>
      {DIAS.filter((d) => rutina[d]?.ejercicios?.length > 0).map((dia) => {
        const color = rutina[dia].color;
        return (
          <div key={dia} style={{ background: "var(--surface)", borderRadius: 16, padding: "16px 18px", marginBottom: 12, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
            <p style={{ fontSize: 11, fontFamily: "'Space Mono', monospace", color, letterSpacing: 1, marginBottom: 12, textTransform: "uppercase", fontWeight: 700 }}>
              {dia} — {rutina[dia].label}
            </p>
            {rutina[dia].ejercicios.map((ej) => {
              const vals = weeks.map((w) => getMaxPeso(registros, w, ej.nombre));
              const lastVal = vals.filter((v) => v !== null).slice(-1)[0];
              return (
                <div key={ej.nombre} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                  paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid var(--border)",
                }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 14, color: "var(--text-1)" }}>{ej.nombre}</p>
                    <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>
                      {lastVal != null ? lastVal + " kg max" : "sin datos"}
                    </p>
                  </div>
                  <Sparkline values={vals} color={color} />
                </div>
              );
            })}
          </div>
        );
      })}

      {/* Notas de esa semana */}
      {(() => {
        const notes = DIAS
          .filter((d) => rutina[d]?.ejercicios?.length > 0)
          .map((d) => ({ dia: d, nota: registros[`${semanaActual}_${d}_nota`] }))
          .filter((x) => x.nota);
        if (!notes.length) return null;
        return (
          <div style={{ marginTop: 16 }}>
            <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", marginBottom: 10, textTransform: "uppercase" }}>
              Notas de esa semana
            </p>
            {notes.map(({ dia, nota }) => (
              <div key={dia} style={{ background: "var(--surface)", borderRadius: 12, padding: "12px 16px", marginBottom: 8, border: "1px solid var(--border)" }}>
                <p style={{ fontSize: 10, color: rutina[dia]?.color, fontFamily: "'Space Mono', monospace", letterSpacing: 1, marginBottom: 5, fontWeight: 700 }}>
                  {dia}
                </p>
                <p style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.5 }}>{nota}</p>
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}

function RutinaEditor({ rutinaEdit, onChange, onSave, onCancel }) {
  const firstActiveDay = DIAS.find((d) => rutinaEdit[d]?.ejercicios?.length > 0) || DIAS[0];
  const [diaEdicion, setDiaEdicion] = useState(firstActiveDay);

  function updateEjercicio(idx, campo, valor) {
    onChange((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      if (campo === "nombre") {
        next[diaEdicion].ejercicios[idx].nombre = valor;
      } else {
        next[diaEdicion].ejercicios[idx][campo] = Math.max(1, parseInt(valor) || 1);
      }
      return next;
    });
  }

  function updateDia(campo, valor) {
    onChange((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next[diaEdicion][campo] = valor;
      return next;
    });
  }

  function addEjercicio() {
    onChange((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next[diaEdicion].ejercicios.push({ nombre: "Nuevo ejercicio", series: 3, reps: 12 });
      return next;
    });
  }

  function removeEjercicio(idx) {
    onChange((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next[diaEdicion].ejercicios.splice(idx, 1);
      return next;
    });
  }

  function toggleDescanso() {
    onChange((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      if (next[diaEdicion].ejercicios.length > 0) {
        next[diaEdicion]._saved = next[diaEdicion].ejercicios;
        next[diaEdicion].ejercicios = [];
      } else {
        next[diaEdicion].ejercicios = next[diaEdicion]._saved || RUTINA_DEFAULT[diaEdicion]?.ejercicios || [];
        delete next[diaEdicion]._saved;
      }
      return next;
    });
  }

  const dia = rutinaEdit[diaEdicion];
  const esDescanso = dia?.ejercicios?.length === 0;
  const color = dia?.color || "#888";

  return (
    <div style={{ paddingBottom: 40 }}>
      {/* Selector de día */}
      <div style={{ display: "flex", gap: 8, padding: "14px 24px", overflowX: "auto", borderBottom: "1px solid var(--border)" }}>
        {DIAS.map((d) => {
          const isActive = d === diaEdicion;
          const c = rutinaEdit[d]?.color || "#888";
          return (
            <button
              key={d}
              onClick={() => setDiaEdicion(d)}
              style={{
                background: isActive ? c : "var(--surface)",
                color: isActive ? "var(--on-accent)" : c,
                border: "1px solid " + (isActive ? "transparent" : "var(--border)"),
                borderRadius: 12, padding: "10px 14px",
                cursor: "pointer", minWidth: "fit-content", minHeight: 44,
                fontFamily: "'Space Mono', monospace", fontSize: 11,
                fontWeight: 700, letterSpacing: 1,
              }}
            >
              {d.slice(0, 3)}
            </button>
          );
        })}
      </div>

      <div style={{ padding: "20px 24px", maxWidth: 600, margin: "0 auto" }}>
        {/* Nombre del día y color */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14, gap: 12 }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 11, color: "var(--text-3)", fontFamily: "'Space Mono', monospace", letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 }}>
                {diaEdicion}
              </p>
              <input
                value={dia?.label || ""}
                onChange={(e) => updateDia("label", e.target.value)}
                placeholder="Nombre del día (ej: Legs 🍑)"
                style={{
                  width: "100%", background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
                  borderRadius: 10, color: "var(--text-1)", padding: "11px 12px",
                  fontSize: 15, fontFamily: "'DM Sans', sans-serif", outline: "none",
                }}
              />
            </div>
            <button
              onClick={toggleDescanso}
              style={{
                background: esDescanso ? "var(--surface-hi)" : "transparent",
                border: "1px solid " + (esDescanso ? "var(--border-hi)" : "var(--border)"),
                borderRadius: 12, padding: "11px 16px", minHeight: 46,
                color: esDescanso ? "var(--text-1)" : "var(--text-3)",
                fontSize: 13, cursor: "pointer",
                fontFamily: "'DM Sans', sans-serif", whiteSpace: "nowrap",
              }}
            >
              {esDescanso ? "😴 descanso" : "marcar descanso"}
            </button>
          </div>
          {/* Color picker */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {COLORES_PRESET.map((c) => (
              <button
                key={c}
                onClick={() => updateDia("color", c)}
                style={{
                  width: 32, height: 32, borderRadius: "50%",
                  background: c, cursor: "pointer",
                  border: dia?.color === c ? "3px solid var(--text-1)" : "3px solid transparent",
                  outline: dia?.color === c ? "2px solid " + c + "66" : "none",
                  outlineOffset: 2,
                }}
              />
            ))}
          </div>
        </div>

        {esDescanso ? (
          <div style={{ textAlign: "center", padding: "50px 0", color: "var(--text-3)" }}>
            <p style={{ fontSize: 48, marginBottom: 12 }}>😴</p>
            <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 13, letterSpacing: 1 }}>DÍA DE DESCANSO</p>
          </div>
        ) : (
          <>
            {dia?.ejercicios?.map((ej, idx) => (
              <div key={idx} style={{ background: "var(--surface)", borderRadius: 16, padding: "16px", marginBottom: 12, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
                <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                  <input
                    value={ej.nombre}
                    onChange={(e) => updateEjercicio(idx, "nombre", e.target.value)}
                    style={{
                      flex: 1, background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
                      borderRadius: 10, color: "var(--text-1)", padding: "10px 12px",
                      fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none",
                    }}
                  />
                  <button
                    onClick={() => removeEjercicio(idx)}
                    style={{
                      background: "transparent", border: "1px solid var(--border-hi)",
                      borderRadius: 10, color: "var(--neg)", cursor: "pointer",
                      padding: "10px 13px", fontSize: 15, minHeight: 44,
                    }}
                  >✕</button>
                </div>
                <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--text-3)" }}>series</span>
                    <div style={{ display: "flex", alignItems: "center", background: "var(--surface-hi)", border: "1px solid var(--border-hi)", borderRadius: 10, overflow: "hidden" }}>
                      <button
                        onClick={() => updateEjercicio(idx, "series", Math.max(1, ej.series - 1))}
                        style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
                      >−</button>
                      <span style={{ color: "var(--text-1)", fontSize: 14, fontFamily: "'Space Mono', monospace", minWidth: 24, textAlign: "center" }}>{ej.series}</span>
                      <button
                        onClick={() => updateEjercicio(idx, "series", Math.min(10, ej.series + 1))}
                        style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
                      >+</button>
                    </div>
                  </div>
                  <span style={{ color: "var(--text-faint)" }}>×</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--text-3)" }}>reps</span>
                    <div style={{ display: "flex", alignItems: "center", background: "var(--surface-hi)", border: "1px solid var(--border-hi)", borderRadius: 10, overflow: "hidden" }}>
                      <button
                        onClick={() => updateEjercicio(idx, "reps", Math.max(1, ej.reps - 1))}
                        style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
                      >−</button>
                      <span style={{ color: "var(--text-1)", fontSize: 14, fontFamily: "'Space Mono', monospace", minWidth: 24, textAlign: "center" }}>{ej.reps}</span>
                      <button
                        onClick={() => updateEjercicio(idx, "reps", Math.min(100, ej.reps + 1))}
                        style={{ background: "none", border: "none", color: "var(--text-2)", fontSize: 18, padding: "8px 12px", cursor: "pointer", lineHeight: 1 }}
                      >+</button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <button
              onClick={addEjercicio}
              style={{
                width: "100%", background: color + "12",
                border: "1.5px dashed " + color + "66",
                borderRadius: 14, padding: "14px",
                color: color, cursor: "pointer",
                fontSize: 14, fontFamily: "'DM Sans', sans-serif", fontWeight: 500,
                marginTop: 4, marginBottom: 20, minHeight: 50,
              }}
            >+ agregar ejercicio</button>
          </>
        )}

        {/* Guardar / Cancelar */}
        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
          <button
            onClick={onCancel}
            style={{
              flex: 1, background: "var(--surface)", border: "1px solid var(--border)",
              borderRadius: 14, padding: "15px",
              color: "var(--text-2)", cursor: "pointer", fontSize: 14,
              fontFamily: "'DM Sans', sans-serif",
            }}
          >cancelar</button>
          <button
            onClick={onSave}
            style={{
              flex: 2, background: color, border: "none",
              borderRadius: 14, padding: "15px",
              color: "var(--on-accent)", cursor: "pointer", fontSize: 14,
              fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
              boxShadow: "0 4px 16px " + color + "44",
            }}
          >guardar rutina</button>
        </div>
      </div>
    </div>
  );
}

const TABS = [
  {
    id: "tracker",
    label: "Hoy",
    icon: <path d="M3 9.5 12 3l9 6.5V21a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1V9.5z" />,
  },
  {
    id: "historial",
    label: "Historial",
    icon: <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />,
  },
  {
    id: "editor",
    label: "Rutina",
    icon: <><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></>,
  },
];

function TabBar({ vista, onTab, height }) {
  return (
    <div style={{
      position: "fixed", bottom: 0, left: 0, right: 0, height,
      background: "var(--bg)", borderTop: "1px solid var(--border)",
      display: "flex", zIndex: 120, paddingBottom: "env(safe-area-inset-bottom)",
      boxShadow: "0 -4px 24px var(--shadow-color)",
    }}>
      {TABS.map((t) => {
        const activo = vista === t.id;
        return (
          <button
            key={t.id}
            onClick={() => onTab(t.id)}
            style={{
              flex: 1, background: "none", border: "none", cursor: "pointer",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4,
              color: activo ? "var(--text-1)" : "var(--text-3)",
              fontFamily: "'DM Sans', sans-serif", fontSize: 11, letterSpacing: 0.3,
              transition: "color 0.15s", paddingTop: 8,
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={activo ? 2 : 1.6} strokeLinecap="round" strokeLinejoin="round">
              {t.icon}
            </svg>
            <span style={{ fontWeight: activo ? 700 : 400 }}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function GymTracker() {
  const [rutina, setRutina] = useState(() => {
    try { return JSON.parse(localStorage.getItem("gym_rutina") || "null") || RUTINA_DEFAULT; }
    catch { return RUTINA_DEFAULT; }
  });
  const [diaActivo, setDiaActivo] = useState(getHoy());
  const [registros, setRegistros] = useState(() => {
    try { return JSON.parse(localStorage.getItem("gym_registros") || "{}"); }
    catch { return {}; }
  });

  // Bug fix: semana siempre es la semana actual, nunca la del localStorage
  const semana = getCurrentWeekKey();

  const [vista, setVista] = useState("tracker");
  const [timer, setTimer] = useState(null);
  const [timerDuracion, setTimerDuracion] = useState(90); // recuerda la duración elegida
  const [timerEnabled, setTimerEnabled] = useState(() => {
    try { return JSON.parse(localStorage.getItem("gym_timer_enabled") ?? "true"); }
    catch { return true; }
  });
  const [tema, setTema] = useState(() => {
    try { return localStorage.getItem("gym_theme") || "dark"; }
    catch { return "dark"; }
  });
  const [rutinaEdit, setRutinaEdit] = useState(null);
  const [toast, setToast] = useState(null);
  const [confirmarLimpiar, setConfirmarLimpiar] = useState(false);
  const hoyBtnRef = useRef(null);
  const ejercicioRefs = useRef([]);
  const finRef = useRef(null);

  const TABBAR_H = 62;

  useEffect(() => {
    localStorage.setItem("gym_registros", JSON.stringify(registros));
  }, [registros]);

  useEffect(() => {
    localStorage.setItem("gym_rutina", JSON.stringify(rutina));
  }, [rutina]);

  useEffect(() => {
    localStorage.setItem("gym_timer_enabled", JSON.stringify(timerEnabled));
  }, [timerEnabled]);

  useEffect(() => {
    localStorage.setItem("gym_theme", tema);
  }, [tema]);

  useEffect(() => {
    if (!timer || timer.restantes <= 0) return;
    const id = setTimeout(() => {
      setTimer((t) => {
        if (!t || t.restantes <= 1) {
          try { navigator.vibrate?.([200, 100, 200]); } catch {}
          return null;
        }
        return { ...t, restantes: t.restantes - 1 };
      });
    }, 1000);
    return () => clearTimeout(id);
  }, [timer]);

  // Auto-cerrar toast
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  // Auto-scroll al día de hoy al abrir
  useEffect(() => {
    hoyBtnRef.current?.scrollIntoView({ inline: "center", behavior: "smooth", block: "nearest" });
  }, []);

  function mostrarToast(msg) {
    setToast(msg);
  }

  const diaData = rutina[diaActivo];
  const claveRegistro = (dia, ejercicio, serie, tipo = "check") =>
    `${semana}_${dia}_${ejercicio}_${serie}_${tipo}`;

  const getPeso = (dia, ej, s) => registros[claveRegistro(dia, ej, s, "peso")] || "";

  const getPesoAnterior = (dia, ejNombre, s) => {
    const semAnt = getWeeksBefore(semana, 2)[0];
    return registros[`${semAnt}_${dia}_${ejNombre}_${s}_peso`] || null;
  };

  function setPeso(dia, ej, s, val) {
    setRegistros((prev) => {
      const next = { ...prev };
      const k = claveRegistro(dia, ej, s, "peso");
      if (val) next[k] = val; else delete next[k];
      return next;
    });
  }

  function ajustarPeso(dia, ej, s, delta) {
    const actual = getPeso(dia, ej, s);
    const ant = getPesoAnterior(dia, ej, s);
    const base = parseFloat(actual);
    const start = !isNaN(base) ? base : (ant ? parseFloat(ant) : 0);
    const nuevo = Math.max(0, (isNaN(start) ? 0 : start) + delta);
    setPeso(dia, ej, s, nuevo === 0 ? "" : fmtPeso(nuevo));
  }

  // Desplaza al siguiente ejercicio incompleto tras completar uno
  function scrollAlSiguiente(ejIdx) {
    setTimeout(() => {
      const ejs = rutina[diaActivo]?.ejercicios || [];
      const target = ejIdx + 1 < ejs.length ? ejercicioRefs.current[ejIdx + 1] : finRef.current;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 140);
  }

  function toggleSerie(ejercicio, totalSeries, clickedIdx, ejIdx) {
    const allDoneUpTo = Array.from({ length: clickedIdx + 1 }, (_, s) => s)
      .every((s) => registros[claveRegistro(diaActivo, ejercicio, s, "check")]);
    setRegistros((prev) => {
      const next = { ...prev };
      if (allDoneUpTo) {
        for (let s = clickedIdx; s < totalSeries; s++) {
          delete next[claveRegistro(diaActivo, ejercicio, s, "check")];
        }
      } else {
        for (let s = 0; s <= clickedIdx; s++) {
          next[claveRegistro(diaActivo, ejercicio, s, "check")] = true;
        }
        for (let s = clickedIdx + 1; s < totalSeries; s++) {
          delete next[claveRegistro(diaActivo, ejercicio, s, "check")];
        }
        if (timerEnabled) setTimer({ restantes: timerDuracion, duracion: timerDuracion });
      }
      return next;
    });
    // Si con este toque el ejercicio queda completo, avanzar al siguiente
    if (!allDoneUpTo && clickedIdx === totalSeries - 1) {
      try { navigator.vibrate?.(30); } catch {}
      scrollAlSiguiente(ejIdx);
    }
  }

  function completarTodoEjercicio(ejercicio, totalSeries, estaCompleto, ejIdx) {
    setRegistros((prev) => {
      const next = { ...prev };
      if (estaCompleto) {
        for (let s = 0; s < totalSeries; s++) {
          delete next[claveRegistro(diaActivo, ejercicio, s, "check")];
        }
      } else {
        for (let s = 0; s < totalSeries; s++) {
          next[claveRegistro(diaActivo, ejercicio, s, "check")] = true;
        }
        if (timerEnabled) setTimer({ restantes: timerDuracion, duracion: timerDuracion });
      }
      return next;
    });
    if (!estaCompleto) scrollAlSiguiente(ejIdx);
  }

  function serieHecha(ejercicio, serie) {
    return !!registros[claveRegistro(diaActivo, ejercicio, serie, "check")];
  }

  function progresoDia(dia) {
    const ejs = rutina[dia]?.ejercicios || [];
    if (!ejs.length) return null;
    let total = 0, hechas = 0;
    ejs.forEach((e) => {
      for (let s = 0; s < e.series; s++) {
        total++;
        if (registros[claveRegistro(dia, e.nombre, s)]) hechas++;
      }
    });
    return { total, hechas, pct: Math.round((hechas / total) * 100) };
  }

  function diaCompletado(dia) {
    const p = progresoDia(dia);
    return p && p.hechas === p.total;
  }

  function getNota(dia) {
    return registros[`${semana}_${dia}_nota`] || "";
  }

  function setNota(dia, val) {
    setRegistros((prev) => {
      const next = { ...prev };
      const k = `${semana}_${dia}_nota`;
      if (val) next[k] = val; else delete next[k];
      return next;
    });
  }

  function limpiarSemana() {
    setRegistros((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (k.startsWith(semana + "_")) delete next[k];
      });
      return next;
    });
    setConfirmarLimpiar(false);
    mostrarToast("Semana limpiada");
  }

  // 1RM estimado (Epley): peso × (1 + reps/30)
  function calcular1RM(ejercicio, totalSeries, reps) {
    let max1rm = null;
    for (let s = 0; s < totalSeries; s++) {
      const peso = parseFloat(registros[claveRegistro(diaActivo, ejercicio, s, "peso")]);
      if (!isNaN(peso) && peso > 0) {
        const rm = peso * (1 + reps / 30);
        if (max1rm === null || rm > max1rm) max1rm = rm;
      }
    }
    return max1rm;
  }

  function propagarPeso(dia, ejNombre, desde, totalSeries, valor) {
    setRegistros((prev) => {
      const next = { ...prev };
      for (let s = desde + 1; s < totalSeries; s++) {
        const k = claveRegistro(dia, ejNombre, s, "peso");
        if (valor) next[k] = valor; else delete next[k];
      }
      return next;
    });
  }

  function volumenDia(dia) {
    const ejs = rutina[dia]?.ejercicios || [];
    let vol = 0;
    ejs.forEach(e => {
      for (let s = 0; s < e.series; s++) {
        if (registros[claveRegistro(dia, e.nombre, s, "check")]) {
          const p = parseFloat(registros[claveRegistro(dia, e.nombre, s, "peso")]);
          if (!isNaN(p) && p > 0) vol += p * e.reps;
        }
      }
    });
    return vol > 0 ? vol : null;
  }

  function generarTextoResumen() {
    const emojisEstado = { completado: "✅", parcial: "⏳", descanso: "😴" };
    const lineas = DIAS.map(dia => {
      const prog = progresoDia(dia);
      const label = rutina[dia]?.label || "";
      const nombre = dia.charAt(0) + dia.slice(1).toLowerCase();
      if (!prog) return `${emojisEstado.descanso} ${nombre.toUpperCase()} – Descanso`;
      const pct = prog.pct;
      const icono = pct === 100 ? emojisEstado.completado : emojisEstado.parcial;
      return `${icono} ${nombre.toUpperCase()} – ${label} (${pct}%)`;
    });

    const volSemana = DIAS.reduce((acc, dia) => {
      const v = volumenDia(dia);
      return acc + (v || 0);
    }, 0);
    const streak = calcularStreak(registros, rutina);

    let texto = `XIME Gym Tracker 💪\nSemana del ${semana}\n\n${lineas.join("\n")}`;
    if (streak > 0) texto += `\n\n🔥 ${streak} ${streak === 1 ? "semana" : "semanas"} consecutivas`;
    if (volSemana > 0) texto += `\n💪 Total: ${volSemana.toLocaleString("es")} kg movidos esta semana`;
    return texto;
  }

  async function compartirResumen() {
    const texto = generarTextoResumen();
    if (navigator.share) {
      try { await navigator.share({ title: "XIME Gym Tracker", text: texto }); } catch {}
    } else {
      await navigator.clipboard.writeText(texto);
      mostrarToast("Copiado al portapapeles ✓");
    }
  }

  function irAVista(v) {
    if (v === "editor") {
      setRutinaEdit(JSON.parse(JSON.stringify(rutina)));
      setVista("editor");
    } else {
      if (vista === "editor") setRutinaEdit(null);
      setVista(v);
    }
  }

  const hoy = getHoy();
  const progDiaActivo = progresoDia(diaActivo);
  const streak = calcularStreak(registros, rutina);
  const diaActivoCompleto = progDiaActivo && progDiaActivo.pct === 100;
  const volActivo = volumenDia(diaActivo);
  const bottomGap = TABBAR_H + (timer ? 118 : 0) + 16;

  return (
    <div className={"theme-" + tema} style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "'DM Sans', sans-serif", color: "var(--text-1)" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,300;0,500;0,700;1,300&family=Space+Mono:wght@700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .theme-dark {
          --bg: #0a0a0f; --surface: #14141c; --surface-hi: #1e1e2e;
          --border: #26263a; --border-hi: #35354f;
          --text-1: #f0f0f5; --text-2: #b6b6c8; --text-3: #8a8a9e; --text-faint: #66667a;
          --on-accent: #0a0a0f; --pos: #4ade80; --neg: #f87171;
          --shadow: 0 8px 28px rgba(0,0,0,0.5); --shadow-sm: 0 2px 10px rgba(0,0,0,0.4);
          --shadow-color: rgba(0,0,0,0.6);
        }
        .theme-light {
          --bg: #f4f4fa; --surface: #ffffff; --surface-hi: #edecf5;
          --border: #e3e2ee; --border-hi: #d3d2e2;
          --text-1: #17171f; --text-2: #45454f; --text-3: #6c6c7a; --text-faint: #a0a0b0;
          --on-accent: #0a0a0f; --pos: #16a34a; --neg: #dc2626;
          --shadow: 0 8px 28px rgba(80,80,120,0.14); --shadow-sm: 0 2px 10px rgba(80,80,120,0.08);
          --shadow-color: rgba(80,80,120,0.14);
        }
        body { background: var(--bg); }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: var(--border-hi); border-radius: 2px; }
        .dia-btn { transition: all 0.2s ease; cursor: pointer; border: none; outline: none; }
        .dia-btn:hover { transform: translateY(-2px); }
        .serie-circle {
          width: 44px; height: 44px; border-radius: 50%;
          border: 2px solid currentColor; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          font-size: 16px; font-weight: 700;
          transition: all 0.15s ease;
          font-family: 'Space Mono', monospace; flex-shrink: 0;
        }
        .serie-circle:active { transform: scale(0.92); }
        .serie-circle.hecha { color: var(--on-accent) !important; }
        .ejercicio-card {
          background: var(--surface); border-radius: 18px;
          padding: 18px 20px; margin-bottom: 14px;
          border: 1px solid var(--border); box-shadow: var(--shadow-sm);
          transition: border-color 0.2s, box-shadow 0.2s;
        }
        .ejercicio-card.completo { border-color: var(--border-hi); }
        .progress-bar-track { height: 6px; background: var(--surface-hi); border-radius: 3px; overflow: hidden; margin-top: 6px; }
        .progress-bar-fill { height: 100%; border-radius: 3px; transition: width 0.4s cubic-bezier(0.4,0,0.2,1); }
        .tag { display: inline-block; padding: 4px 11px; border-radius: 20px; font-size: 12px; font-weight: 700; letter-spacing: 0.5px; }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
        .hoy-dot { animation: pulse 2s infinite; }
        @keyframes timerPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
        .timer-urgente { animation: timerPulse 0.6s ease infinite; }
        .peso-input {
          width: 78px; border: 1px solid var(--border-hi); border-radius: 10px;
          padding: 10px 8px; font-size: 16px; background: var(--surface-hi);
          color: var(--text-1); text-align: center; outline: none; min-height: 44px;
          font-family: 'Space Mono', monospace;
        }
        .peso-input:focus { border-color: var(--text-3); }
        .peso-input::placeholder { color: var(--text-faint); font-family: 'DM Sans', sans-serif; }
        .pw-step {
          width: 40px; min-height: 44px; border-radius: 10px;
          background: var(--surface-hi); border: 1px solid var(--border-hi);
          color: var(--text-2); font-size: 18px; cursor: pointer; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center; line-height: 1;
          transition: all 0.12s;
        }
        .pw-step:active { transform: scale(0.9); background: var(--border); }
        .nota-textarea {
          width: 100%; background: var(--surface); border: 1px solid var(--border);
          border-radius: 14px; color: var(--text-1); padding: 14px;
          font-size: 14px; font-family: 'DM Sans', sans-serif;
          outline: none; resize: vertical; min-height: 76px; line-height: 1.5;
        }
        .nota-textarea:focus { border-color: var(--border-hi); }
        .nota-textarea::placeholder { color: var(--text-faint); }
        @keyframes slideUp { from { transform: translateY(100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        .timer-panel { animation: slideUp 0.3s ease; }
        .icon-btn {
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 12px; color: var(--text-2); cursor: pointer;
          padding: 9px 12px; font-size: 16px; min-height: 42px;
          transition: all 0.15s; line-height: 1;
          display: flex; align-items: center; justify-content: center;
        }
        .icon-btn:hover { background: var(--surface-hi); border-color: var(--border-hi); }
        .icon-btn.active { background: var(--surface-hi); border-color: var(--border-hi); color: var(--text-1); }
        @keyframes toastIn { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
        .toast { animation: toastIn 0.25s ease; }
        @keyframes celebIn { from { opacity: 0; transform: scale(0.94) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }
        .celeb { animation: celebIn 0.35s cubic-bezier(0.2,0.8,0.3,1.2); }
        .completar-btn {
          background: none; border: none; cursor: pointer;
          font-size: 12px; font-family: 'Space Mono', monospace;
          letter-spacing: 0.5px; padding: 6px 10px; min-height: 34px;
          border-radius: 8px; transition: all 0.15s;
        }
        .completar-btn:hover { background: var(--surface-hi); }
        .chip-btn {
          background: var(--surface-hi); border: 1px solid var(--border-hi);
          border-radius: 8px; cursor: pointer; min-height: 44px;
          font-family: 'Space Mono', monospace; font-size: 12px;
          padding: 6px 10px; transition: all 0.12s; white-space: nowrap;
        }
        .chip-btn:active { transform: scale(0.94); }
      `}</style>

      {/* Toast */}
      {toast && (
        <div className="toast" style={{
          position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)",
          background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
          borderRadius: 12, padding: "11px 20px",
          fontSize: 14, color: "var(--text-1)", zIndex: 200,
          fontFamily: "'DM Sans', sans-serif", letterSpacing: 0.3,
          boxShadow: "var(--shadow)",
          whiteSpace: "nowrap",
        }}>
          {toast}
        </div>
      )}

      {/* Header */}
      <div style={{
        padding: "26px 24px 16px",
        borderBottom: "1px solid var(--border)",
        position: "sticky", top: 0,
        background: "var(--bg)", zIndex: 10,
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 3 }}>
              <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 24, fontWeight: 700, color: diaData?.color || "var(--text-1)" }}>
                XIME
              </span>
              <span style={{ fontSize: 13, color: "var(--text-3)", letterSpacing: 2, textTransform: "uppercase" }}>
                gym tracker
              </span>
              {streak > 0 && (
                <span style={{
                  fontSize: 13, color: "var(--text-1)",
                  background: "var(--surface-hi)", borderRadius: 20,
                  padding: "3px 10px", letterSpacing: 0.5, fontWeight: 700,
                }}>
                  🔥 {streak}
                </span>
              )}
            </div>
            <p style={{ fontSize: 13, color: "var(--text-3)", letterSpacing: 0.5 }}>Semana del {semana}</p>
          </div>
          <button
            className="icon-btn"
            onClick={() => setTema((t) => t === "dark" ? "light" : "dark")}
            title={tema === "dark" ? "Modo claro" : "Modo oscuro"}
          >
            {tema === "dark" ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
            )}
          </button>
        </div>
      </div>

      {/* Vista: Historial */}
      {vista === "historial" && (
        <div style={{ paddingBottom: bottomGap }}>
          <HistorialView rutina={rutina} registros={registros} semana={semana} />
        </div>
      )}

      {/* Vista: Editor */}
      {vista === "editor" && rutinaEdit && (
        <div style={{ paddingBottom: bottomGap }}>
          <RutinaEditor
            rutinaEdit={rutinaEdit}
            onChange={setRutinaEdit}
            onSave={() => {
              const clean = JSON.parse(JSON.stringify(rutinaEdit));
              DIAS.forEach((d) => { if (clean[d]) delete clean[d]._saved; });
              setRutina(clean);
              setVista("tracker");
              setRutinaEdit(null);
              mostrarToast("Rutina guardada ✓");
            }}
            onCancel={() => {
              setVista("tracker");
              setRutinaEdit(null);
            }}
          />
        </div>
      )}

      {/* Vista: Tracker */}
      {vista === "tracker" && (
        <>
          {/* Navegación de días */}
          <div style={{ display: "flex", gap: 8, padding: "16px 24px", overflowX: "auto", borderBottom: "1px solid var(--border)" }}>
            {DIAS.map((dia) => {
              const esActivo = dia === diaActivo;
              const esHoy = dia === hoy;
              const prog = progresoDia(dia);
              const completado = diaCompletado(dia);
              const color = rutina[dia]?.color || "#888";
              return (
                <button
                  key={dia}
                  ref={esHoy ? hoyBtnRef : null}
                  className="dia-btn"
                  onClick={() => setDiaActivo(dia)}
                  style={{
                    background: esActivo ? color : "var(--surface)",
                    color: esActivo ? "var(--on-accent)" : color,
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

          {/* Contenido del día */}
          <div style={{ padding: 24, maxWidth: 600, margin: "0 auto", paddingBottom: bottomGap }}>
            {/* Encabezado del día */}
            <div style={{ marginBottom: 24 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <h1 style={{ fontFamily: "'Space Mono', monospace", fontSize: 30, fontWeight: 700, color: diaData?.color, lineHeight: 1 }}>
                    {diaActivo}
                  </h1>
                  <p style={{ color: "var(--text-2)", fontSize: 15, marginTop: 5 }}>{diaData?.label}</p>
                </div>
                {progDiaActivo && (
                  <div style={{ textAlign: "right" }}>
                    <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 34, fontWeight: 700, color: diaData?.color }}>
                      {progDiaActivo.pct}%
                    </span>
                    <p style={{ fontSize: 12, color: "var(--text-3)" }}>completado</p>
                  </div>
                )}
              </div>
              {progDiaActivo && (
                <div className="progress-bar-track" style={{ marginTop: 14 }}>
                  <div className="progress-bar-fill" style={{ width: `${progDiaActivo.pct}%`, background: diaData?.color }} />
                </div>
              )}
              {volActivo ? (
                <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 8, fontFamily: "'Space Mono', monospace" }}>
                  ≈ {volActivo.toLocaleString("es")} kg movidos
                </p>
              ) : null}
            </div>

            {/* Celebración de día completado */}
            {diaActivoCompleto && diaData?.ejercicios.length > 0 && (
              <div className="celeb" style={{
                background: `linear-gradient(135deg, ${diaData.color}22, ${diaData.color}0d)`,
                border: `1px solid ${diaData.color}55`, borderRadius: 20,
                padding: "22px 20px", marginBottom: 18, textAlign: "center",
              }}>
                <div style={{ fontSize: 44, marginBottom: 6 }}>🎉</div>
                <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 17, fontWeight: 700, color: diaData.color, letterSpacing: 0.5 }}>
                  ¡Día completado!
                </p>
                <p style={{ fontSize: 13, color: "var(--text-2)", marginTop: 6 }}>
                  {volActivo ? `${volActivo.toLocaleString("es")} kg movidos` : "Buen trabajo"}
                  {streak > 0 ? `  ·  🔥 ${streak} ${streak === 1 ? "semana" : "semanas"}` : ""}
                </p>
                <button
                  onClick={compartirResumen}
                  style={{
                    marginTop: 14, background: diaData.color, border: "none",
                    borderRadius: 12, padding: "12px 24px", color: "var(--on-accent)",
                    fontWeight: 700, fontSize: 14, cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif", minHeight: 46,
                    boxShadow: `0 4px 16px ${diaData.color}44`,
                  }}
                >Compartir resumen →</button>
              </div>
            )}

            {/* Ejercicios */}
            {!diaData?.ejercicios.length ? (
              <div style={{ textAlign: "center", padding: "60px 20px", color: "var(--text-3)" }}>
                <div style={{ fontSize: 52, marginBottom: 14 }}>
                  {diaActivo === "JUEVES" ? "💤" : "🌿"}
                </div>
                <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 15, letterSpacing: 1, color: "var(--text-2)" }}>DÍA DE DESCANSO</p>
                <p style={{ fontSize: 13, marginTop: 8, color: "var(--text-3)" }}>Recarga energía para mañana 💪</p>
              </div>
            ) : (
              diaData.ejercicios.map((ej, i) => {
                const seriesHechas = Array.from({ length: ej.series }).filter((_, s) => serieHecha(ej.nombre, s)).length;
                const ejCompleto = seriesHechas === ej.series;
                const rm1 = calcular1RM(ej.nombre, ej.series, ej.reps);
                return (
                  <div key={i} ref={(el) => (ejercicioRefs.current[i] = el)} className={"ejercicio-card" + (ejCompleto ? " completo" : "")}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: 16, fontWeight: 700, color: ejCompleto ? diaData.color : "var(--text-1)", transition: "color 0.2s" }}>
                          {ejCompleto && "✓ "}{ej.nombre}
                        </p>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
                          <p style={{ fontSize: 13, color: "var(--text-3)" }}>
                            {ej.series} × {ej.reps} reps
                          </p>
                          {rm1 !== null && (
                            <p style={{ fontSize: 12, color: diaData.color, fontFamily: "'Space Mono', monospace" }}>
                              ≈{Math.round(rm1)}kg 1RM
                            </p>
                          )}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <button
                          className="completar-btn"
                          onClick={() => completarTodoEjercicio(ej.nombre, ej.series, ejCompleto, i)}
                          style={{ color: ejCompleto ? diaData.color : "var(--text-3)" }}
                        >
                          {ejCompleto ? "desmarcar" : "todo ✓"}
                        </button>
                        <span className="tag" style={{
                          background: ejCompleto ? diaData.color + "26" : "var(--surface-hi)",
                          color: ejCompleto ? diaData.color : "var(--text-3)",
                        }}>
                          {seriesHechas}/{ej.series}
                        </span>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {Array.from({ length: ej.series }).map((_, s) => {
                        const hecha = serieHecha(ej.nombre, s);
                        const peso = getPeso(diaActivo, ej.nombre, s);
                        const pesoAnt = getPesoAnterior(diaActivo, ej.nombre, s);
                        return (
                          <div key={s} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <button
                              className={"serie-circle" + (hecha ? " hecha" : "")}
                              onClick={() => toggleSerie(ej.nombre, ej.series, s, i)}
                              style={{
                                color: hecha ? "var(--on-accent)" : diaData.color,
                                background: hecha ? diaData.color : "transparent",
                                borderColor: diaData.color,
                              }}
                            >{s + 1}</button>
                            <button
                              className="pw-step"
                              onClick={() => ajustarPeso(diaActivo, ej.nombre, s, -2.5)}
                              title="−2.5 kg"
                            >−</button>
                            <input
                              className="peso-input"
                              type="text" inputMode="decimal" placeholder={pesoAnt ? `${pesoAnt}` : "kg"}
                              value={peso}
                              onChange={(e) => setPeso(diaActivo, ej.nombre, s, e.target.value)}
                              style={hecha ? { borderColor: diaData.color + "70" } : {}}
                            />
                            <button
                              className="pw-step"
                              onClick={() => ajustarPeso(diaActivo, ej.nombre, s, 2.5)}
                              title="+2.5 kg"
                            >+</button>
                            {peso && s === 0 && ej.series > 1 && (
                              <button
                                className="chip-btn"
                                onClick={() => propagarPeso(diaActivo, ej.nombre, s, ej.series, peso)}
                                style={{ color: diaData.color }}
                                title="Aplicar este peso a todas las series"
                              >= todas</button>
                            )}
                            {!peso && pesoAnt && (
                              <button
                                className="chip-btn"
                                onClick={() => setPeso(diaActivo, ej.nombre, s, String(pesoAnt))}
                                style={{ color: "var(--text-3)" }}
                                title="Usar el peso de la semana pasada"
                              >↑ {pesoAnt}</button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}

            {/* Notas del día */}
            {diaData?.ejercicios.length > 0 && (
              <div style={{ marginTop: 20, marginBottom: 8 }}>
                <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", textTransform: "uppercase", marginBottom: 10 }}>
                  Notas del día
                </p>
                <textarea
                  className="nota-textarea"
                  placeholder="¿Cómo fue el entrenamiento? ¿Algo que notar?"
                  value={getNota(diaActivo)}
                  onChange={(e) => setNota(diaActivo, e.target.value)}
                />
              </div>
            )}

            {/* Resumen semanal */}
            <div ref={finRef} style={{ marginTop: 24, background: "var(--surface)", borderRadius: 18, padding: 20, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 12, letterSpacing: 2, color: "var(--text-3)", textTransform: "uppercase" }}>
                  Resumen semanal
                </p>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {streak > 0 && (
                    <span style={{ fontSize: 13, color: "var(--text-2)", fontFamily: "'Space Mono', monospace" }}>
                      🔥 {streak} {streak === 1 ? "semana" : "semanas"}
                    </span>
                  )}
                  <button
                    onClick={compartirResumen}
                    className="icon-btn"
                    title="Compartir resumen"
                  >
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
                  const color = rutina[dia]?.color || "#888";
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

            <p style={{ textAlign: "center", fontSize: 12, color: "var(--text-faint)", marginTop: 24, letterSpacing: 1 }}>
              tu progreso se guarda automáticamente ✦
            </p>
          </div>
        </>
      )}

      {/* Timer de descanso */}
      {timer && (
        <div className="timer-panel" style={{
          position: "fixed", bottom: TABBAR_H, left: 0, right: 0,
          background: "var(--surface)", borderTop: "1px solid var(--border)",
          padding: "14px 24px 16px", zIndex: 110, boxShadow: "0 -8px 28px var(--shadow-color)",
        }}>
          {/* Barra de progreso */}
          <div style={{ height: 4, background: "var(--surface-hi)", borderRadius: 2, marginBottom: 12, overflow: "hidden" }}>
            <div style={{
              height: "100%", borderRadius: 2,
              width: `${(timer.restantes / timer.duracion) * 100}%`,
              background: timer.restantes <= 10 ? "var(--neg)" : "var(--pos)",
              transition: "width 1s linear, background 0.3s",
            }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                <p style={{ fontSize: 11, color: "var(--text-3)", letterSpacing: 1, textTransform: "uppercase", fontFamily: "'Space Mono', monospace" }}>
                  descanso
                </p>
                <button
                  onClick={() => setTimerEnabled((v) => !v)}
                  title={timerEnabled ? "Desactivar timer automático" : "Activar timer automático"}
                  style={{
                    background: "none", border: "none", cursor: "pointer",
                    fontSize: 13, opacity: timerEnabled ? 1 : 0.4, lineHeight: 1,
                  }}
                >
                  {timerEnabled ? "🔔" : "🔕"}
                </button>
              </div>
              <p className={timer.restantes <= 10 ? "timer-urgente" : ""} style={{
                fontFamily: "'Space Mono', monospace", fontSize: 42, fontWeight: 700,
                color: timer.restantes <= 10 ? "var(--neg)" : "var(--text-1)",
                lineHeight: 1, transition: "color 0.3s",
              }}>
                {String(Math.floor(timer.restantes / 60)).padStart(2, "0")}:{String(timer.restantes % 60).padStart(2, "0")}
              </p>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {[60, 90, 120].map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setTimerDuracion(s);
                    setTimer({ restantes: s, duracion: s });
                  }}
                  style={{
                    background: timerDuracion === s ? "var(--surface-hi)" : "none",
                    border: "1px solid var(--border-hi)", borderRadius: 10,
                    color: timerDuracion === s ? "var(--text-1)" : "var(--text-3)",
                    padding: "8px 10px", fontSize: 12, cursor: "pointer", minHeight: 44,
                    fontFamily: "'Space Mono', monospace",
                  }}
                >
                  {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
                </button>
              ))}
              <button
                onClick={() => setTimer(null)}
                style={{
                  background: "none", border: "1px solid var(--border-hi)",
                  borderRadius: 10, color: "var(--text-3)",
                  padding: "8px 12px", fontSize: 14, cursor: "pointer", minHeight: 44,
                }}
              >✕</button>
            </div>
          </div>
        </div>
      )}

      {/* Tab bar inferior */}
      <TabBar vista={vista} onTab={irAVista} height={TABBAR_H} />
    </div>
  );
}
