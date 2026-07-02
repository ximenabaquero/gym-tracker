import { useGym } from "../../context/GymContext.jsx";
import { TABBAR_H } from "../../constants/layout.js";
import DiaNav from "./DiaNav.jsx";
import DiaHeader from "./DiaHeader.jsx";
import CelebracionDia from "./CelebracionDia.jsx";
import EjercicioCard from "./EjercicioCard.jsx";
import NotasDia from "./NotasDia.jsx";
import ResumenSemanal from "./ResumenSemanal.jsx";

export default function TrackerView() {
  const { rutina, diaActivo, timer } = useGym();
  const diaData = rutina[diaActivo];
  const bottomGap = TABBAR_H + (timer ? 118 : 0) + 16;

  return (
    <>
      <DiaNav />

      <div style={{ padding: 24, maxWidth: 600, margin: "0 auto", paddingBottom: bottomGap }}>
        <DiaHeader />
        <CelebracionDia />

        {/* Ejercicios */}
        {!diaData?.ejercicios.length ? (
          <div style={{ textAlign: "center", padding: "60px 20px", color: "var(--text-3)" }}>
            <div style={{ fontSize: 52, marginBottom: 14 }}>
              {diaActivo === "JUEVES" ? "💤" : "🌿"}
            </div>
            <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 15, letterSpacing: 1, color: "var(--text-2)" }}>DÍA DE DESCANSO</p>
            <p style={{ fontSize: 13, marginTop: 8, color: "var(--text-3)" }}>Recarga energía para mañana 💪</p>
          </div>
        ) : (
          diaData.ejercicios.map((ej, i) => <EjercicioCard key={i} ej={ej} index={i} />)
        )}

        <NotasDia />
        <ResumenSemanal />

        <p style={{ textAlign: "center", fontSize: 12, color: "var(--text-faint)", marginTop: 24, letterSpacing: 1 }}>
          tu progreso se guarda automáticamente ✦
        </p>
      </div>
    </>
  );
}
