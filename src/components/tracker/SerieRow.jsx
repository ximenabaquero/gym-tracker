import { useGym } from "../../context/GymContext.jsx";
import { textoColor } from "../../utils/color.js";

export default function SerieRow({ ejNombre, totalSeries, serie, ejIdx, color }) {
  const {
    diaActivo, serieHecha, getPeso, getPesoAnterior,
    toggleSerie, ajustarPeso, setPeso, propagarPeso, tema,
  } = useGym();

  const hecha = serieHecha(ejNombre, serie);
  const peso = getPeso(diaActivo, ejNombre, serie);
  const pesoAnt = getPesoAnterior(diaActivo, ejNombre, serie);
  const cTxt = textoColor(color, tema);

  const mostrarTodas = peso && serie === 0 && totalSeries > 1;
  const mostrarPrev = !peso && pesoAnt;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Controles principales — fila fija, nunca envuelve */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button
          className={"serie-circle" + (hecha ? " hecha" : "")}
          onClick={() => toggleSerie(ejNombre, totalSeries, serie, ejIdx)}
          aria-label={`Serie ${serie + 1}, ${hecha ? "completada" : "pendiente"}`}
          aria-pressed={hecha}
          style={{
            color: hecha ? "var(--on-accent)" : cTxt,
            background: hecha ? color : "transparent",
            borderColor: color,
          }}
        >{serie + 1}</button>
        <button className="pw-step" onClick={() => ajustarPeso(diaActivo, ejNombre, serie, -2.5)} title="−2.5 kg" aria-label="Bajar 2.5 kilos">−</button>
        <input
          className="peso-input"
          type="text" inputMode="decimal" placeholder={pesoAnt ? `${pesoAnt}` : "kg"}
          value={peso}
          onChange={(e) => setPeso(diaActivo, ejNombre, serie, e.target.value)}
          onFocus={(e) => e.target.select()}
          aria-label={`Peso de la serie ${serie + 1} en kilos`}
          style={hecha ? { borderColor: color + "70" } : {}}
        />
        <button className="pw-step" onClick={() => ajustarPeso(diaActivo, ejNombre, serie, 2.5)} title="+2.5 kg" aria-label="Subir 2.5 kilos">+</button>
      </div>

      {/* Fila de ayuda — alineada bajo el peso, solo cuando aplica */}
      {(mostrarTodas || mostrarPrev) && (
        <div style={{ display: "flex", gap: 8, paddingLeft: 54 }}>
          {mostrarTodas && (
            <button
              className="chip-btn"
              onClick={() => propagarPeso(diaActivo, ejNombre, serie, totalSeries, peso)}
              style={{ color: cTxt }}
              title="Aplicar este peso a todas las series"
            >= todas</button>
          )}
          {mostrarPrev && (
            <button
              className="chip-btn"
              onClick={() => setPeso(diaActivo, ejNombre, serie, String(pesoAnt))}
              style={{ color: "var(--text-3)" }}
              title="Usar el peso de la semana pasada"
            >↑ {pesoAnt} kg</button>
          )}
        </div>
      )}
    </div>
  );
}
