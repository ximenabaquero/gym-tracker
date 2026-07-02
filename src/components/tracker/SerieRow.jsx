import { useGym } from "../../context/GymContext.jsx";

export default function SerieRow({ ejNombre, totalSeries, serie, ejIdx, color }) {
  const {
    diaActivo, serieHecha, getPeso, getPesoAnterior,
    toggleSerie, ajustarPeso, setPeso, propagarPeso,
  } = useGym();

  const hecha = serieHecha(ejNombre, serie);
  const peso = getPeso(diaActivo, ejNombre, serie);
  const pesoAnt = getPesoAnterior(diaActivo, ejNombre, serie);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <button
        className={"serie-circle" + (hecha ? " hecha" : "")}
        onClick={() => toggleSerie(ejNombre, totalSeries, serie, ejIdx)}
        style={{
          color: hecha ? "var(--on-accent)" : color,
          background: hecha ? color : "transparent",
          borderColor: color,
        }}
      >{serie + 1}</button>
      <button className="pw-step" onClick={() => ajustarPeso(diaActivo, ejNombre, serie, -2.5)} title="−2.5 kg">−</button>
      <input
        className="peso-input"
        type="text" inputMode="decimal" placeholder={pesoAnt ? `${pesoAnt}` : "kg"}
        value={peso}
        onChange={(e) => setPeso(diaActivo, ejNombre, serie, e.target.value)}
        style={hecha ? { borderColor: color + "70" } : {}}
      />
      <button className="pw-step" onClick={() => ajustarPeso(diaActivo, ejNombre, serie, 2.5)} title="+2.5 kg">+</button>
      {peso && serie === 0 && totalSeries > 1 && (
        <button
          className="chip-btn"
          onClick={() => propagarPeso(diaActivo, ejNombre, serie, totalSeries, peso)}
          style={{ color }}
          title="Aplicar este peso a todas las series"
        >= todas</button>
      )}
      {!peso && pesoAnt && (
        <button
          className="chip-btn"
          onClick={() => setPeso(diaActivo, ejNombre, serie, String(pesoAnt))}
          style={{ color: "var(--text-3)" }}
          title="Usar el peso de la semana pasada"
        >↑ {pesoAnt}</button>
      )}
    </div>
  );
}
