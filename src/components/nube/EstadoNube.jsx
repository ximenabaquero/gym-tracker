import { useGym, useNube } from "../../context/GymContext.jsx";
import styles from "./Nube.module.css";

// Por qué no se pudo sincronizar. Lo pendiente sigue en el teléfono en todos los casos.
const MOTIVOS = {
  offline: "Sin conexión. Se subirán solos cuando vuelva.",
  network: "No hay conexión con la nube. Se volverá a intentar solo.",
  timeout: "La nube tarda demasiado en responder. Se volverá a intentar solo.",
  server: "La nube no responde. Se volverá a intentar solo.",
  auth: "Tu sesión caducó. Ciérrala abajo y vuelve a entrar.",
  setup: "Faltan las tablas en Supabase: hay que ejecutar los archivos de supabase/migrations.",
  permission: "Supabase no deja escribir en tu cuenta. Revisa las reglas de supabase/migrations.",
  storage: "No queda espacio en este teléfono para guardar lo que llega de la nube.",
};

const hora = (ms) => new Date(ms).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

// Si los entrenamientos están guardados en la cuenta. Va en Progreso, con la sesión iniciada.
export default function EstadoNube() {
  const { estado } = useGym();
  const { enCurso, motivo, ultima, sincronizar, usarEstaCuenta } = useNube();

  if (motivo === "other-account") {
    return (
      <div className={styles.aviso} role="alert">
        <p className={styles.titulo}>Este teléfono tiene los entrenamientos de otra cuenta</p>
        <p className={styles.texto}>
          No se están guardando en esta. Si son tuyos, puedes guardarlos también aquí. Si no,
          cierra la sesión abajo.
        </p>
        <button className={styles.primario} onClick={usarEstaCuenta} disabled={enCurso}>
          Son míos, guardarlos en esta cuenta
        </button>
      </div>
    );
  }
  // "busy" es una pausa de la propia app, no un problema.
  if (motivo && motivo !== "busy") {
    return (
      <div className={styles.aviso} role="alert">
        <p className={styles.titulo}>Tus entrenamientos no están al día en la nube</p>
        <p className={styles.texto}>
          {MOTIVOS[motivo] ?? "Algún dato no se pudo subir."} En este teléfono están guardados.
        </p>
        <button className={styles.primario} onClick={sincronizar} disabled={enCurso}>
          {enCurso ? "Reintentando…" : "↻ Reintentar"}
        </button>
      </div>
    );
  }
  return (
    <p className={styles.linea} role="status">
      {ultima === null ? "☁️ Guardando tus entrenamientos…"
        : !estado.sessions.length ? "☁️ Tu primer entrenamiento se guardará en la nube"
          : `☁️ Entrenamientos guardados en la nube · ${hora(ultima)}`}
    </p>
  );
}
