import { useGym } from "../../context/GymContext.jsx";
import { Stepper } from "./EjercicioEditForm.jsx";

// Cuántos días por semana mantienen la racha. Se guarda al tocarlo, sin pasar por "guardar
// rutina", y no cambia las semanas anteriores.
export default function MetaSemanal() {
  const { ajustes, setMetaSemanal } = useGym();
  const meta = ajustes.weeklyGoalDays;
  return (
    <div
      style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        marginBottom: 20, background: "var(--surface)", border: "1px solid var(--border)",
        borderRadius: 12, padding: "12px 14px",
      }}
    >
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14 }}>Meta semanal</span>
        <span style={{ display: "block", fontSize: 11.5, color: "var(--text-3)", marginTop: 2, lineHeight: 1.4 }}>
          Días que quieres entrenar para mantener la racha. Tus semanas anteriores no cambian.
        </span>
      </span>
      <Stepper
        label="días" value={meta}
        onDec={() => setMetaSemanal(Math.max(1, meta - 1))}
        onInc={() => setMetaSemanal(Math.min(7, meta + 1))}
      />
    </div>
  );
}
