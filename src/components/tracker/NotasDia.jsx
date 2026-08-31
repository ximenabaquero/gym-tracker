import { useCallback } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { useCampoDiferido } from "../../hooks/useCampoDiferido.js";

export default function NotasDia() {
  const { rutina, diaActivo, getNota, setNota } = useGym();
  // Igual que los pesos: aquí se escriben frases enteras, así que una actualización
  // global por tecla era lo más caro de toda la vista.
  const campo = useCampoDiferido(
    getNota(diaActivo),
    useCallback((v) => setNota(diaActivo, v), [setNota, diaActivo])
  );
  const hayEjercicios = rutina[diaActivo]?.ejercicios?.length > 0;
  if (!hayEjercicios) return null;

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
