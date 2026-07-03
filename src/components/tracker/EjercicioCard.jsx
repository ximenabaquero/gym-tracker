import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";
import SerieRow from "./SerieRow.jsx";

export default function EjercicioCard({ ej, index }) {
  const { rutina, diaActivo, serieHecha, calcular1RM, completarTodoEjercicio, ejercicioRefs, tema } = useGym();
  const color = rutina[diaActivo]?.color;
  const cTxt = textoColor(color, tema);

  const seriesHechas = Array.from({ length: ej.series }).filter((_, s) => serieHecha(ej.nombre, s)).length;
  const ejCompleto = seriesHechas === ej.series;
  const rm1 = calcular1RM(ej.nombre, ej.series, ej.reps);

  return (
    <div
      ref={(el) => (ejercicioRefs.current[index] = el)}
      className={"ejercicio-card" + (ejCompleto ? " completo" : "")}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 16, fontWeight: 700, color: ejCompleto ? cTxt : "var(--text-1)", transition: "color 0.2s" }}>
            {ejCompleto && "✓ "}{ej.nombre}
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
            <p style={{ fontSize: 13, color: "var(--text-3)" }}>
              {ej.series} × {ej.reps} reps
            </p>
            {rm1 !== null && (
              <p style={{ fontSize: 12, color: cTxt, fontFamily: "'Space Mono', monospace" }}>
                ≈{Math.round(rm1)}kg 1RM
              </p>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <button
            className="completar-btn"
            onClick={() => completarTodoEjercicio(ej.nombre, ej.series, ejCompleto, index)}
            style={{ color: ejCompleto ? cTxt : "var(--text-3)" }}
          >
            {ejCompleto ? "desmarcar" : "todo ✓"}
          </button>
          <span className="tag" style={{
            background: ejCompleto ? color + "26" : "var(--surface-hi)",
            color: ejCompleto ? cTxt : "var(--text-3)",
          }}>
            {seriesHechas}/{ej.series}
          </span>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {Array.from({ length: ej.series }).map((_, s) => (
          <SerieRow key={s} ejNombre={ej.nombre} totalSeries={ej.series} serie={s} ejIdx={index} color={color} />
        ))}
      </div>
    </div>
  );
}
