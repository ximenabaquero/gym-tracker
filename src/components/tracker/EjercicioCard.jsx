import { useState, lazy, Suspense } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";
import { estimacion1RM } from "../../utils/almacen.js";
import { resumenSeries } from "../../utils/guia.js";
import SerieRow from "./SerieRow.jsx";

// Solo se descarga al abrir el detalle de un ejercicio del catálogo.
const EjercicioDetalle = lazy(() => import("../catalogo/EjercicioDetalle.jsx"));

export default function EjercicioCard({ ej, index }) {
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const { dias, diaActivo, completarTodoEjercicio, ejercicioRefs, tema, recordDeSemana } = useGym();
  const { color } = dias[diaActivo];
  const cTxt = textoColor(color, tema);

  const totalSeries = ej.sets.length;
  const seriesHechas = ej.sets.filter((s) => s.completed).length;
  const ejCompleto = seriesHechas === totalSeries;
  const rm1 = estimacion1RM(ej);
  const pr = recordDeSemana(ej.exerciseKey); // null, o { peso, anterior }

  return (
    <div
      // Recoge los nodos en el array de refs del contexto para que `scrollAlSiguiente`
      // pueda desplazarse a la tarjeta siguiente. La regla avisa de mutación, pero los
      // callback refs corren DESPUÉS del commit, nunca durante el render, así que aquí
      // es seguro (y es el patrón estándar para juntar refs de una lista).
      // eslint-disable-next-line react-hooks/immutability
      ref={(el) => { ejercicioRefs.current[index] = el; }}
      className={"ejercicio-card" + (ejCompleto ? " completo" : "")}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 16, fontWeight: 700, color: ejCompleto ? cTxt : "var(--text-1)", transition: "color 0.2s" }}>
            {ejCompleto && "✓ "}{ej.name}
            {ej.libraryId && (
              <button
                onClick={() => setDetalleAbierto(true)}
                aria-label={`Cómo hacer ${ej.name}`}
                style={{
                  background: "none", border: "none", cursor: "pointer",
                  color: "var(--text-3)", fontSize: 15, lineHeight: 1,
                  padding: "10px 8px", margin: "-10px 0", verticalAlign: "middle",
                }}
              >ⓘ</button>
            )}
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
            <p style={{ fontSize: 13, color: "var(--text-3)" }}>
              {resumenSeries(ej)}
            </p>
            {rm1 !== null && (
              <p style={{ fontSize: 12, color: cTxt, fontFamily: "'Space Mono', monospace" }}>
                ≈{Math.round(rm1)}kg 1RM
              </p>
            )}
            {pr && (
              <span
                className="pr-badge nuevo"
                title={`Nuevo récord en ${ej.name}: ${pr.peso} kg (antes ${pr.anterior} kg)`}
                aria-label={`Nuevo récord personal: ${pr.peso} kilos, antes ${pr.anterior} kilos`}
              >
                🏆 PR
              </span>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <button
            className="completar-btn"
            onClick={() => completarTodoEjercicio(ej.exerciseKey, ejCompleto, index)}
            style={{ color: ejCompleto ? cTxt : "var(--text-3)" }}
          >
            {ejCompleto ? "desmarcar" : "todo ✓"}
          </button>
          <span className="tag" style={{
            background: ejCompleto ? color + "26" : "var(--surface-hi)",
            color: ejCompleto ? cTxt : "var(--text-3)",
          }}>
            {seriesHechas}/{totalSeries}
          </span>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {ej.sets.map((s, i) => (
          <SerieRow key={s.setIndex} ej={ej} serie={s} numero={i + 1} ejIdx={index} color={color} />
        ))}
      </div>

      {detalleAbierto && (
        <Suspense fallback={null}>
          <EjercicioDetalle catalogoId={ej.libraryId} onClose={() => setDetalleAbierto(false)} />
        </Suspense>
      )}
    </div>
  );
}
