import { lazy, Suspense, useMemo, useState } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { DIAS } from "../../constants/rutina.js";
import { getWeeksBefore } from "../../utils/fecha.js";
import { maxPesoDe, claveRegistro, claveNota } from "../../utils/registros.js";
import { textoColor } from "../../utils/color.js";
import Sparkline from "./Sparkline.jsx";

// Solo se descarga al abrir el detalle de un ejercicio.
const EjercicioHistorial = lazy(() => import("./EjercicioHistorial.jsx"));

export default function HistorialView() {
  const {
    rutina, registros, tema, semanaActualKey, irASemana, irAVista, setDiaActivo,
    indiceMaxPesos, records,
  } = useGym();
  const weeks = useMemo(() => getWeeksBefore(semanaActualKey, 8), [semanaActualKey]);
  const [semanaIdx, setSemanaIdx] = useState(weeks.length - 1);
  const semanaActual = weeks[semanaIdx];

  // Récords ordenados por lo más reciente primero: lo que se acaba de batir es lo
  // que motiva. Solo salen los ejercicios que siguen en la rutina, porque el nombre
  // se lee de ahí (el récord en sí no se pierde: va por id y vuelve si se recupera).
  const listaRecords = useMemo(() => {
    const info = {};
    DIAS.forEach((d) => (rutina[d]?.ejercicios || []).forEach((e) => {
      info[e.id] = { ejercicio: e, dia: d, color: rutina[d]?.color || "#888" };
    }));
    return Object.entries(records)
      .filter(([ejId]) => info[ejId])
      .map(([ejId, r]) => ({ ejId, ...r, ...info[ejId] }))
      .sort((a, b) => (a.semana === b.semana ? b.peso - a.peso : b.semana < a.semana ? -1 : 1));
  }, [records, rutina]);

  // Detalle a pantalla completa de un ejercicio: { ejercicio, dia, color }.
  const [detalle, setDetalle] = useState(null);

  // Saltar a esa semana/día en el tracker para completar registros (backfill).
  function completarEnTracker(dia) {
    irASemana(semanaActual);
    setDiaActivo(dia);
    irAVista("tracker");
  }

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
            {semanaActual === semanaActualKey ? "esta semana" : "semana del"}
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
                if (registros[claveRegistro(semanaActual, e.id, s)]) done++;
              }
            });
            const pct = total ? done / total : 0;
            return (
              <button
                key={dia}
                onClick={() => completarEnTracker(dia)}
                title={`Completar ${dia} de esta semana`}
                style={{ textAlign: "center", background: "none", border: "none", cursor: "pointer", padding: 0 }}
              >
                <div style={{
                  width: "100%", aspectRatio: "1", borderRadius: 10,
                  background: pct === 1 ? color : pct > 0 ? color + "26" : "var(--surface)",
                  border: pct > 0 ? "1px solid transparent" : "1px solid var(--border)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 11, fontWeight: 700, color: pct === 1 ? "var(--on-accent)" : textoColor(color, tema),
                  fontFamily: "'Space Mono', monospace",
                }}>
                  {pct === 1 ? "✓" : pct > 0 ? Math.round(pct * 100) + "%" : ""}
                </div>
                <span style={{ fontSize: 10, color: "var(--text-faint)", fontFamily: "'Space Mono', monospace" }}>{dia.slice(0, 3)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Récords personales */}
      {listaRecords.length > 0 && (
        <div style={{ marginBottom: 28 }}>
          <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", marginBottom: 12, textTransform: "uppercase" }}>
            Tus récords 🏆
          </p>
          <div style={{ background: "var(--surface)", borderRadius: 16, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)", overflow: "hidden" }}>
            {listaRecords.map((r, i) => (
              <button
                key={r.ejId}
                onClick={() => setDetalle({ ejercicio: r.ejercicio, dia: r.dia, color: r.color })}
                aria-label={`Ver el historial de ${r.ejercicio.nombre}`}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                  padding: "12px 16px", width: "100%", textAlign: "left", cursor: "pointer",
                  background: "none", color: "inherit", font: "inherit",
                  border: "none", borderTop: i === 0 ? "none" : "1px solid var(--border)",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 14, color: "var(--text-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.ejercicio.nombre}
                  </p>
                  <p style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2, fontFamily: "'Space Mono', monospace" }}>
                    <span style={{ color: textoColor(r.color, tema) }}>{r.dia.slice(0, 3)}</span>
                    {" · "}
                    {r.semana === semanaActualKey ? "esta semana" : `semana del ${r.semana}`}
                  </p>
                </div>
                <span
                  className="pr-badge"
                  style={{ flexShrink: 0, fontSize: 13, padding: "5px 11px" }}
                  aria-label={`Récord de ${r.ejercicio.nombre}: ${r.peso} kilos`}
                >
                  {r.peso} kg
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sparklines por ejercicio */}
      <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", marginBottom: 12, textTransform: "uppercase" }}>
        Progresión de peso (8 semanas)
      </p>
      {DIAS.filter((d) => rutina[d]?.ejercicios?.length > 0).map((dia) => {
        const color = rutina[dia].color;
        const cTxt = textoColor(color, tema);
        return (
          <div key={dia} style={{ background: "var(--surface)", borderRadius: 16, padding: "16px 18px", marginBottom: 12, border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)" }}>
            <p style={{ fontSize: 11, fontFamily: "'Space Mono', monospace", color: cTxt, letterSpacing: 1, marginBottom: 12, textTransform: "uppercase", fontWeight: 700 }}>
              {dia} — {rutina[dia].label}
            </p>
            {rutina[dia].ejercicios.map((ej) => {
              const vals = weeks.map((w) => maxPesoDe(indiceMaxPesos, w, ej.id));
              const lastVal = vals.filter((v) => v !== null).slice(-1)[0];
              return (
                <button
                  key={ej.id || ej.nombre}
                  onClick={() => setDetalle({ ejercicio: ej, dia, color })}
                  aria-label={`Ver el historial completo de ${ej.nombre}`}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                    width: "100%", textAlign: "left", cursor: "pointer",
                    background: "none", color: "inherit", font: "inherit", border: "none",
                    paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid var(--border)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 14, color: "var(--text-1)" }}>{ej.nombre}</p>
                    <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>
                      {lastVal != null ? lastVal + " kg max" : "sin datos"}
                    </p>
                  </div>
                  <Sparkline values={vals} color={cTxt} />
                </button>
              );
            })}
          </div>
        );
      })}

      {/* Notas de esa semana */}
      {(() => {
        const notes = DIAS
          .filter((d) => rutina[d]?.ejercicios?.length > 0)
          .map((d) => ({ dia: d, nota: registros[claveNota(semanaActual, d)] }))
          .filter((x) => x.nota);
        if (!notes.length) return null;
        return (
          <div style={{ marginTop: 16 }}>
            <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", marginBottom: 10, textTransform: "uppercase" }}>
              Notas de esa semana
            </p>
            {notes.map(({ dia, nota }) => (
              <div key={dia} style={{ background: "var(--surface)", borderRadius: 12, padding: "12px 16px", marginBottom: 8, border: "1px solid var(--border)" }}>
                <p style={{ fontSize: 10, color: textoColor(rutina[dia]?.color, tema), fontFamily: "'Space Mono', monospace", letterSpacing: 1, marginBottom: 5, fontWeight: 700 }}>
                  {dia}
                </p>
                <p style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.5 }}>{nota}</p>
              </div>
            ))}
          </div>
        );
      })()}

      {detalle && (
        <Suspense fallback={null}>
          <EjercicioHistorial
            ejercicio={detalle.ejercicio}
            dia={detalle.dia}
            color={detalle.color}
            onClose={() => setDetalle(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
