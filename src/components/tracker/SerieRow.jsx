import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";

export default function SerieRow({ ej, totalSeries, serie, ejIdx, color }) {
  const {
    serieHecha, getPeso, getPesoAnterior, getReps, setReps,
    toggleSerie, ajustarPeso, setPeso, propagarPeso, tema,
  } = useGym();

  const hecha = serieHecha(ej.id, serie);
  const peso = getPeso(ej.id, serie);
  const pesoAnt = getPesoAnterior(ej.id, serie);
  const cTxt = textoColor(color, tema);
  // Reps anotadas. Vacío significa "hice las que marca la rutina", así que el objetivo
  // va de placeholder: solo se teclea aquí cuando el día se salió del plan.
  const reps = getReps(ej.id, serie);

  const mostrarTodas = peso && serie === 0 && totalSeries > 1;
  const mostrarPrev = !peso && pesoAnt;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Controles principales — fila fija, nunca envuelve */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          className={"serie-circle" + (hecha ? " hecha" : "")}
          onClick={() => toggleSerie(ej.id, totalSeries, serie, ejIdx)}
          aria-label={`Serie ${serie + 1}, ${hecha ? "completada" : "pendiente"}`}
          aria-pressed={hecha}
          style={{
            color: hecha ? "var(--on-accent)" : cTxt,
            background: hecha ? color : "transparent",
            borderColor: color,
          }}
        >{serie + 1}</button>
        <button className="pw-step" onClick={() => ajustarPeso(ej.id, serie, -2.5)} title="−2.5 kg" aria-label="Bajar 2.5 kilos">−</button>
        <input
          className="peso-input"
          type="text" inputMode="decimal" placeholder={pesoAnt ? `${pesoAnt}` : "kg"}
          value={peso}
          onChange={(e) => setPeso(ej.id, serie, e.target.value)}
          onFocus={(e) => e.target.select()}
          aria-label={`Peso de la serie ${serie + 1} en kilos`}
          style={hecha ? { borderColor: color + "70" } : {}}
        />
        <button className="pw-step" onClick={() => ajustarPeso(ej.id, serie, 2.5)} title="+2.5 kg" aria-label="Subir 2.5 kilos">+</button>
        <span className="reps-x" aria-hidden="true">×</span>
        <input
          className={"reps-input" + (reps !== null ? " anotada" : "")}
          type="text" inputMode="numeric" placeholder={ej.reps != null ? String(ej.reps) : "reps"}
          value={reps === null ? "" : String(reps)}
          onChange={(e) => setReps(ej.id, serie, e.target.value.replace(/\D/g, "").slice(0, 3))}
          onFocus={(e) => e.target.select()}
          aria-label={`Repeticiones de la serie ${serie + 1}${ej.reps != null ? `, ${ej.reps} si no anotas otra cosa` : ""}`}
          title={reps !== null ? "Repeticiones que hiciste" : `Vacío = las ${ej.reps} de la rutina`}
        />
      </div>

      {/* Fila de ayuda — alineada bajo el peso, solo cuando aplica */}
      {(mostrarTodas || mostrarPrev) && (
        <div style={{ display: "flex", gap: 8, paddingLeft: 54 }}>
          {mostrarTodas && (
            <button
              className="chip-btn"
              onClick={() => propagarPeso(ej.id, serie, totalSeries, peso)}
              style={{ color: cTxt }}
              title="Aplicar este peso a todas las series"
            >= todas</button>
          )}
          {mostrarPrev && (
            <button
              className="chip-btn"
              onClick={() => setPeso(ej.id, serie, String(pesoAnt))}
              style={{ color: "var(--text-3)" }}
              title="Usar el peso de la semana pasada"
            >↑ {pesoAnt} kg</button>
          )}
        </div>
      )}
    </div>
  );
}
