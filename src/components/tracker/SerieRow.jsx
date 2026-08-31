import { useCallback } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { useCampoDiferido } from "../../hooks/useCampoDiferido.js";
import { textoColor } from "../../utils/color.js";
import { esCalentamiento } from "../../utils/almacen.js";

export default function SerieRow({ ej, totalSeries, serie, ejIdx, color }) {
  const {
    serieHecha, getPeso, getPesoAnterior, getReps, setReps,
    getRir, setRir, rirActivo,
    toggleSerie, ajustarPeso, setPeso, propagarPeso, tema,
  } = useGym();

  const hecha = serieHecha(ej.id, serie);
  const peso = getPeso(ej.id, serie);
  const pesoAnt = getPesoAnterior(ej.id, serie);
  const cTxt = textoColor(color, tema);
  const calentamiento = esCalentamiento(ej, serie);
  // Reps anotadas. Vacío significa "hice las que marca la rutina", así que el objetivo
  // va de placeholder: solo se teclea aquí cuando el día se salió del plan.
  const reps = getReps(ej.id, serie);

  // Peso y reps se escriben en local y se confirman al salir del campo: con historial
  // largo, actualizar el estado global en cada tecla hacía el tecleo inusable.
  const campoPeso = useCampoDiferido(
    peso,
    useCallback((v) => setPeso(ej.id, serie, v), [setPeso, ej.id, serie])
  );
  const campoReps = useCampoDiferido(
    reps === null ? "" : String(reps),
    useCallback((v) => setReps(ej.id, serie, v), [setReps, ej.id, serie])
  );

  // RIR: va en la fila de ayuda, no en la principal — esa ya ocupa los 300 px
  // disponibles en un móvil de 390 y no cabe un control más.
  const rir = getRir(ej.id, serie);
  const campoRir = useCampoDiferido(
    rir === null ? "" : String(rir),
    useCallback((v) => setRir(ej.id, serie, v), [setRir, ej.id, serie])
  );

  const mostrarTodas = peso && serie === 0 && totalSeries > 1;
  const mostrarPrev = !peso && pesoAnt;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Controles principales — fila fija, nunca envuelve */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          className={"serie-circle" + (hecha ? " hecha" : "") + (calentamiento ? " calentamiento" : "")}
          onClick={() => toggleSerie(ej.id, totalSeries, serie, ejIdx)}
          aria-label={`Serie ${serie + 1}${calentamiento ? " (calentamiento)" : ""}, ${hecha ? "completada" : "pendiente"}`}
          aria-pressed={hecha}
          title={calentamiento ? "Calentamiento: no cuenta como volumen de trabajo" : undefined}
          style={calentamiento ? {
            color: hecha ? "var(--on-accent)" : "var(--text-3)",
            background: hecha ? "var(--text-faint)" : "transparent",
            borderColor: "var(--text-faint)",
          } : {
            color: hecha ? "var(--on-accent)" : cTxt,
            background: hecha ? color : "transparent",
            borderColor: color,
          }}
        >{serie + 1}</button>
        <button className="pw-step" onClick={() => ajustarPeso(ej.id, serie, -2.5)} title="−2.5 kg" aria-label="Bajar 2.5 kilos">−</button>
        <input
          className="peso-input"
          type="text" inputMode="decimal" placeholder={pesoAnt ? `${pesoAnt}` : "kg"}
          value={campoPeso.valor}
          onChange={(e) => campoPeso.alEscribir(e.target.value)}
          onBlur={campoPeso.alSalir}
          onFocus={(e) => e.target.select()}
          aria-label={`Peso de la serie ${serie + 1} en kilos`}
          style={hecha ? { borderColor: color + "70" } : {}}
        />
        <button className="pw-step" onClick={() => ajustarPeso(ej.id, serie, 2.5)} title="+2.5 kg" aria-label="Subir 2.5 kilos">+</button>
        <span className="reps-x" aria-hidden="true">×</span>
        <input
          className={"reps-input" + (reps !== null ? " anotada" : "")}
          type="text" inputMode="numeric" placeholder={ej.reps != null ? String(ej.reps) : "reps"}
          value={campoReps.valor}
          onChange={(e) => campoReps.alEscribir(e.target.value.replace(/\D/g, "").slice(0, 3))}
          onBlur={campoReps.alSalir}
          onFocus={(e) => e.target.select()}
          aria-label={`Repeticiones de la serie ${serie + 1}${ej.reps != null ? `, ${ej.reps} si no anotas otra cosa` : ""}`}
          title={reps !== null ? "Repeticiones que hiciste" : `Vacío = las ${ej.reps} de la rutina`}
        />
      </div>

      {/* Fila de ayuda — alineada bajo el peso, solo cuando aplica */}
      {(mostrarTodas || mostrarPrev || rirActivo) && (
        <div style={{ display: "flex", gap: 8, paddingLeft: 54, alignItems: "center" }}>
          {rirActivo && (
            <span className="rir-campo">
              <span className="rir-etiqueta">RIR</span>
              <input
                className={"rir-input" + (rir !== null ? " anotado" : "")}
                type="text" inputMode="numeric" placeholder="–"
                value={campoRir.valor}
                onChange={(e) => campoRir.alEscribir(e.target.value.replace(/\D/g, "").slice(0, 2))}
                onBlur={campoRir.alSalir}
                onFocus={(e) => e.target.select()}
                aria-label={`Repeticiones en reserva de la serie ${serie + 1}`}
                title="Repeticiones en reserva: cuántas más podrías haber hecho (0 = al fallo)"
              />
            </span>
          )}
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
