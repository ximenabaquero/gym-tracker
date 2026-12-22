import { useCallback } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { useCampoDiferido } from "../../hooks/useCampoDiferido.js";
import { textoColor } from "../../utils/color.js";
import { fmtPeso } from "../../utils/formato.js";

// `serie` es la fila de la sesión (o de lo que toca, si aún no hay sesión); `numero`, el que
// se enseña.
export default function SerieRow({ ej, serie, numero, ejIdx, color }) {
  const { ajustes, rirActivo, setReps, setRir, toggleSerie, ajustarPeso, setPeso, propagarPeso, tema } = useGym();
  const clave = ej.exerciseKey;
  const { setIndex, completed: hecha, weight, reps, rir, targetReps } = serie;

  const peso = weight === null ? "" : fmtPeso(weight);
  const pesoAnt = serie.pesoAnterior === null ? "" : fmtPeso(serie.pesoAnterior);
  const cTxt = textoColor(color, tema);
  const calentamiento = serie.setType === "warmup";
  const paso = ej.weightStep ?? ajustes.defaultWeightStep;

  // Reps vacías significa "hice las que marca la rutina", así que el objetivo va de
  // placeholder: solo se teclea aquí cuando el día se salió del plan.
  // Peso y reps se escriben en local y se confirman al salir del campo: con historial
  // largo, actualizar el estado global en cada tecla hacía el tecleo inusable.
  const campoPeso = useCampoDiferido(
    peso,
    useCallback((v) => setPeso(clave, setIndex, v), [setPeso, clave, setIndex])
  );
  const campoReps = useCampoDiferido(
    reps === null ? "" : String(reps),
    useCallback((v) => setReps(clave, setIndex, v), [setReps, clave, setIndex])
  );

  // RIR: va en la fila de ayuda, no en la principal — esa ya ocupa los 300 px
  // disponibles en un móvil de 390 y no cabe un control más.
  const campoRir = useCampoDiferido(
    rir === null ? "" : String(rir),
    useCallback((v) => setRir(clave, setIndex, v), [setRir, clave, setIndex])
  );

  const mostrarTodas = peso && numero === 1 && ej.sets.length > 1;
  const mostrarPrev = !peso && pesoAnt;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Controles principales — fila fija, nunca envuelve */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          className={"serie-circle" + (hecha ? " hecha" : "") + (calentamiento ? " calentamiento" : "")}
          onClick={() => toggleSerie(clave, setIndex, ejIdx)}
          aria-label={`Serie ${numero}${calentamiento ? " (calentamiento)" : ""}, ${hecha ? "completada" : "pendiente"}`}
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
        >{numero}</button>
        <button className="pw-step" onClick={() => ajustarPeso(clave, setIndex, -paso)} title={`−${paso} kg`} aria-label={`Bajar ${paso} kilos`}>−</button>
        <input
          className="peso-input"
          type="text" inputMode="decimal" placeholder={pesoAnt || "kg"}
          value={campoPeso.valor}
          onChange={(e) => campoPeso.alEscribir(e.target.value)}
          onBlur={campoPeso.alSalir}
          onFocus={(e) => e.target.select()}
          aria-label={`Peso de la serie ${numero} en kilos`}
          style={hecha ? { borderColor: color + "70" } : {}}
        />
        <button className="pw-step" onClick={() => ajustarPeso(clave, setIndex, paso)} title={`+${paso} kg`} aria-label={`Subir ${paso} kilos`}>+</button>
        <span className="reps-x" aria-hidden="true">×</span>
        <input
          className={"reps-input" + (reps !== null ? " anotada" : "")}
          type="text" inputMode="numeric" placeholder={targetReps !== null ? String(targetReps) : "reps"}
          value={campoReps.valor}
          onChange={(e) => campoReps.alEscribir(e.target.value.replace(/\D/g, "").slice(0, 3))}
          onBlur={campoReps.alSalir}
          onFocus={(e) => e.target.select()}
          aria-label={`Repeticiones de la serie ${numero}${targetReps !== null ? `, ${targetReps} si no anotas otra cosa` : ""}`}
          title={reps !== null ? "Repeticiones que hiciste" : `Vacío = las ${targetReps ?? ""} de la rutina`}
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
                aria-label={`Repeticiones en reserva de la serie ${numero}`}
                title="Repeticiones en reserva: cuántas más podrías haber hecho (0 = al fallo)"
              />
            </span>
          )}
          {mostrarTodas && (
            <button
              className="chip-btn"
              onClick={() => propagarPeso(clave, setIndex, peso)}
              style={{ color: cTxt }}
              title="Aplicar este peso a todas las series"
            >= todas</button>
          )}
          {mostrarPrev && (
            <button
              className="chip-btn"
              onClick={() => setPeso(clave, setIndex, pesoAnt)}
              style={{ color: "var(--text-3)" }}
              title="Usar el peso de la semana pasada"
            >↑ {pesoAnt} kg</button>
          )}
        </div>
      )}
    </div>
  );
}
