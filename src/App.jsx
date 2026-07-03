import { useEffect } from "react";
import { GymProvider, useGym } from "./context/GymContext.jsx";
import { TABBAR_H } from "./constants/layout.js";
import Toast from "./components/layout/Toast.jsx";
import Header from "./components/layout/Header.jsx";
import TabBar from "./components/layout/TabBar.jsx";
import TimerPanel from "./components/layout/TimerPanel.jsx";
import TrackerView from "./components/tracker/TrackerView.jsx";
import HistorialView from "./components/historial/HistorialView.jsx";
import RutinaEditor from "./components/editor/RutinaEditor.jsx";
import Onboarding from "./components/onboarding/Onboarding.jsx";
import "./styles/theme.css";

function AppContent() {
  const { vista, tema, rutinaEdit, timer, onboarded } = useGym();
  const bottomGap = TABBAR_H + (timer ? 168 : 0) + 16;

  // Al cambiar de pestaña, la nueva vista abre desde arriba (el scroll no persiste entre vistas).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [vista]);

  return (
    <div className={"theme-" + tema} style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "'DM Sans', sans-serif", color: "var(--text-1)" }}>
      {!onboarded ? (
        <>
          <Toast />
          <Onboarding />
        </>
      ) : (
      <>
      <Toast />
      <Header />

      {vista === "historial" && (
        <div style={{ paddingBottom: bottomGap }}>
          <HistorialView />
        </div>
      )}

      {vista === "editor" && rutinaEdit && (
        <div style={{ paddingBottom: bottomGap }}>
          <RutinaEditor />
        </div>
      )}

      {vista === "tracker" && <TrackerView />}

      <TimerPanel />
      <TabBar />
      </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <GymProvider>
      <AppContent />
    </GymProvider>
  );
}
