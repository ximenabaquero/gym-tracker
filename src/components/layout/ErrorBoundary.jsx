import { Component } from "react";
import { generarRespaldo } from "../../utils/respaldo.js";
import { descargar } from "../../utils/rutinaIO.js";
import styles from "./ErrorBoundary.module.css";

// Red de seguridad para errores de render. Antes, cualquier excepción dejaba la
// pantalla en blanco: sin forma de recuperarse y —lo importante— sin forma de
// sacar el historial, que solo vive en este navegador.
//
// A propósito NO usa useGym(): si lo que falló fue el propio provider, el contexto
// no sirve. Lee localStorage directo, que es la fuente de verdad de todos modos.
// Por el mismo motivo se pone POR ENCIMA de <GymProvider> en App.jsx.

function leerJSON(clave, porDefecto) {
  try {
    const raw = localStorage.getItem(clave);
    return raw == null ? porDefecto : JSON.parse(raw);
  } catch {
    return porDefecto;
  }
}

function leerCrudo(clave, porDefecto) {
  try {
    return localStorage.getItem(clave) ?? porDefecto;
  } catch {
    return porDefecto;
  }
}

export default class ErrorBoundary extends Component {
  state = { error: null, descargado: false, verDetalle: false };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Queda registrado para diagnóstico, igual que gym_migracion_error.
    try {
      localStorage.setItem(
        "gym_error_ultimo",
        JSON.stringify({
          fecha: new Date().toISOString(),
          mensaje: String(error?.message || error),
          stack: String(error?.stack || "").slice(0, 4000),
          componentes: String(info?.componentStack || "").slice(0, 4000),
        })
      );
    } catch {}
    console.error("Error de render capturado por ErrorBoundary:", error, info);
  }

  descargarRespaldo = () => {
    try {
      const respaldo = generarRespaldo({
        rutina: leerJSON("gym_rutina", {}),
        registros: leerJSON("gym_registros", {}),
        prefs: {
          tema: leerCrudo("gym_theme", "dark"),
          timerAuto: leerJSON("gym_timer_auto", true),
          sonido: leerJSON("gym_sonido", true),
          nombre: leerCrudo("gym_nombre", "XIME"),
        },
      });
      const fecha = new Date().toISOString().slice(0, 10);
      descargar(JSON.stringify(respaldo, null, 2), `xime-respaldo-emergencia-${fecha}.json`, "application/json");
      this.setState({ descargado: true });
    } catch {
      this.setState({ descargado: false });
    }
  };

  render() {
    if (!this.state.error) return this.props.children;

    // El tema se lee a mano: el div con la clase .theme-* vive dentro de la parte
    // que acaba de fallar, así que sin esto no habría variables CSS que resolver.
    const tema = leerCrudo("gym_theme", "dark") === "light" ? "light" : "dark";
    const { error, descargado, verDetalle } = this.state;

    return (
      <div className={"theme-" + tema + " " + styles.wrap}>
        <div className={styles.card} role="alert">
          <div className={styles.icono}>🩹</div>
          <h1 className={styles.titulo}>Algo se rompió</h1>
          <p className={styles.texto}>
            La app tuvo un error inesperado. <b>Tus datos siguen guardados</b> en este
            dispositivo — no se ha perdido nada.
          </p>
          <p className={styles.texto}>
            Antes de nada, descarga una copia de seguridad. Luego recarga: casi siempre
            con eso vuelve a funcionar.
          </p>

          <button className={styles.primario} onClick={this.descargarRespaldo}>
            {descargado ? "✓ Copia descargada — descargar otra" : "⬇ Descargar copia de seguridad"}
          </button>
          <button className={styles.secundario} onClick={() => window.location.reload()}>
            ↻ Recargar la app
          </button>

          <button
            className={styles.detalleBtn}
            onClick={() => this.setState({ verDetalle: !verDetalle })}
            aria-expanded={verDetalle}
          >
            {verDetalle ? "▾" : "▸"} detalle técnico
          </button>
          {verDetalle && (
            <pre className={styles.detalle}>{String(error?.stack || error?.message || error)}</pre>
          )}
        </div>
      </div>
    );
  }
}
