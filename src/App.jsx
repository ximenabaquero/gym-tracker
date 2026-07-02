import { GymProvider, useGym } from "./context/GymContext.jsx";
import { TABBAR_H } from "./constants/layout.js";
import Toast from "./components/layout/Toast.jsx";
import Header from "./components/layout/Header.jsx";
import TabBar from "./components/layout/TabBar.jsx";
import TimerPanel from "./components/layout/TimerPanel.jsx";
import TrackerView from "./components/tracker/TrackerView.jsx";
import HistorialView from "./components/historial/HistorialView.jsx";
import RutinaEditor from "./components/editor/RutinaEditor.jsx";
import "./styles/theme.css";

function AppContent() {
  const { vista, tema, rutinaEdit, timer } = useGym();
  const bottomGap = TABBAR_H + (timer ? 118 : 0) + 16;

  return (
    <div className={"theme-" + tema} style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "'DM Sans', sans-serif", color: "var(--text-1)" }}>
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
