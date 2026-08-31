import { useGym } from "../../context/GymContext.jsx";

export default function NotasDia() {
  const { rutina, diaActivo, getNota, setNota } = useGym();
  if (!(rutina[diaActivo]?.ejercicios?.length > 0)) return null;

  return (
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
  );
}
