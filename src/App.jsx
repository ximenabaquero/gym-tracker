import { useEffect, lazy, Suspense } from "react";
import { GymProvider, useGym } from "./context/GymContext.jsx";
import { TABBAR_H, TIMER_PANEL_H } from "./constants/layout.js";
import ErrorBoundary from "./components/layout/ErrorBoundary.jsx";
import Toast from "./components/layout/Toast.jsx";
import Header from "./components/layout/Header.jsx";
import AvisoGuardado from "./components/layout/AvisoGuardado.jsx";
import TabBar from "./components/layout/TabBar.jsx";
import TimerPanel from "./components/layout/TimerPanel.jsx";
import TrackerView from "./components/tracker/TrackerView.jsx";
import HistorialView from "./components/historial/HistorialView.jsx";
import RutinaEditor from "./components/editor/RutinaEditor.jsx";
import Onboarding from "./components/onboarding/Onboarding.jsx";
import "./styles/theme.css";

// Carga perezosa: la vista Progreso (y supabase-js) solo se descargan al abrir la pestaña.
const ProgresoView = lazy(() => import("./components/progreso/ProgresoView.jsx"));

function AppContent() {
  const { vista, tema, rutinaEdit, hayDescanso, onboarded } = useGym();
  const bottomGap = TABBAR_H + (hayDescanso ? TIMER_PANEL_H : 0) + 16;

  // Al cambiar de pestaña, la nueva vista abre desde arriba (el scroll no persiste entre vistas).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [vista]);

  return (
    // id="app-root": destino de los portales de overlays (catálogo) —
    // dentro del div con tema para que resuelvan las variables CSS.
    <div id="app-root" className={"theme-" + tema} style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "'DM Sans', sans-serif", color: "var(--text-1)" }}>
      {!onboarded ? (
        <>
          <Toast />
          <Onboarding />
        </>
      ) : (
      <>
      <Toast />
      <Header />
      <AvisoGuardado />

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

      {vista === "progreso" && (
        <div style={{ paddingBottom: bottomGap }}>
          <Suspense fallback={<p style={{ textAlign: "center", padding: 40, color: "var(--text-3)", fontSize: 14 }}>Cargando…</p>}>
            <ProgresoView />
          </Suspense>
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
  // El boundary va POR ENCIMA del provider, para cubrir también los fallos del propio
  // GymProvider. Su pantalla de recuperación lee localStorage directo (no el contexto),
  // así que puede descargar el respaldo aunque lo que se haya roto sea el estado.
  return (
    <ErrorBoundary>
      <GymProvider>
        <AppContent />
      </GymProvider>
    </ErrorBoundary>
  );
}
