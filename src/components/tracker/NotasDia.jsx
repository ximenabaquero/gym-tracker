import { useCallback } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { useCampoDiferido } from "../../hooks/useCampoDiferido.js";

export default function NotasDia() {
  const { dias, diaActivo, setNota } = useGym();
  const { exercises, notes } = dias[diaActivo];
  // Igual que los pesos: aquí se escriben frases enteras, así que una actualización
  // global por tecla era lo más caro de toda la vista.
  const campo = useCampoDiferido(
    notes,
    useCallback((v) => setNota(diaActivo, v), [setNota, diaActivo])
  );
  if (!exercises.length && !notes) return null;

  return (
    <div style={{ marginTop: 20, marginBottom: 8 }}>
      <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 2, color: "var(--text-3)", textTransform: "uppercase", marginBottom: 10 }}>
        Notas del día
      </p>
      <textarea
        className="nota-textarea"
        placeholder="¿Cómo fue el entrenamiento? ¿Algo que notar?"
        value={campo.valor}
        onChange={(e) => campo.alEscribir(e.target.value)}
        onBlur={campo.alSalir}
      />
    </div>
  );
}
