import { useEffect } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { TABBAR_H, TIMER_PANEL_H } from "../../constants/layout.js";
import DiaNav from "./DiaNav.jsx";
import DiaHeader from "./DiaHeader.jsx";
import CelebracionDia from "./CelebracionDia.jsx";
import EjercicioCard from "./EjercicioCard.jsx";
import NotasDia from "./NotasDia.jsx";
import ResumenSemanal from "./ResumenSemanal.jsx";

export default function TrackerView() {
  const { dias, diaActivo, semana, hayDescanso } = useGym();
  const { exercises } = dias[diaActivo];
  const bottomGap = TABBAR_H + (hayDescanso ? TIMER_PANEL_H : 0) + 16;

  // Al cambiar de día, empezar desde arriba (no heredar el scroll del día anterior).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [diaActivo]);

  return (
    <>
      <DiaNav />

      <div style={{ padding: 24, maxWidth: 600, margin: "0 auto", paddingBottom: bottomGap }}>
        <DiaHeader />
        <CelebracionDia />

        {/* Ejercicios */}
        {!exercises.length ? (
          <div style={{
            textAlign: "center", padding: "48px 24px", color: "var(--text-3)",
            background: "var(--surface)", border: "1px solid var(--border)",
            borderRadius: 20, boxShadow: "var(--shadow-sm)", marginTop: 8,
          }}>
            <div style={{ fontSize: 56, marginBottom: 16 }}>🌿</div>
            <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 15, letterSpacing: 1, color: "var(--text-2)", fontWeight: 700 }}>DÍA DE DESCANSO</p>
            <p style={{ fontSize: 14, marginTop: 10, color: "var(--text-3)", lineHeight: 1.5 }}>Recarga energía para mañana.<br />El descanso también es entrenamiento 💪</p>
          </div>
        ) : (
          // key por clave estable, no por índice: si no, al borrar o reordenar
          // ejercicios el estado local de la tarjeta (el panel ⓘ abierto) se queda
          // pegado a la posición en vez de seguir al ejercicio.
          // La semana y el día también van en la key: si cambian con un peso a medio escribir,
          // el campo se desmonta y confirma en SU día en vez de arrastrarlo al nuevo.
          exercises.map((ej, i) => <EjercicioCard key={`${semana}_${diaActivo}_${ej.exerciseKey}`} ej={ej} index={i} />)
        )}

        <NotasDia key={`${semana}_${diaActivo}`} />
        <ResumenSemanal />

        <p style={{ textAlign: "center", fontSize: 12, color: "var(--text-faint)", marginTop: 24, letterSpacing: 1 }}>
          tu progreso se guarda automáticamente ✦
        </p>
      </div>
    </>
  );
}
