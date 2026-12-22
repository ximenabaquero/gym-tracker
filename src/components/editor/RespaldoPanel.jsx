import { useRef, useState } from "react";
import { useGym } from "../../context/GymContext.jsx";
import styles from "./RespaldoPanel.module.css";

// Copia de seguridad completa (rutina + historial + preferencias). El historial solo vive
// en este navegador: esto es lo único que lo salva si se borran sus datos.
export default function RespaldoPanel() {
  const { exportarRespaldo, restaurarRespaldo } = useGym();
  const [archivo, setArchivo] = useState(null); // elegido y pendiente de confirmar
  const fileRef = useRef(null);

  function onArchivo(e) {
    setArchivo(e.target.files?.[0] || null);
    e.target.value = ""; // para poder volver a elegir el mismo archivo
  }

  async function confirmar() {
    await restaurarRespaldo(archivo); // avisa con un toast tanto si va bien como si no
    setArchivo(null);
  }

  return (
    <section className={styles.panel} aria-labelledby="respaldo-titulo">
      <h3 id="respaldo-titulo" className={styles.titulo}>Copia de seguridad</h3>
      <p className={styles.texto}>
        Tu historial se guarda solo en este dispositivo. Descarga una copia de vez en cuando para
        no perderlo si cambias de teléfono o se borran los datos del navegador.
      </p>
      {archivo ? (
        <div role="alert">
          <p className={styles.aviso}>
            ¿Restaurar <b>{archivo.name}</b>? Reemplazará la rutina y el historial que tienes ahora.
          </p>
          <div className={styles.botones}>
            <button className={styles.btn} onClick={() => setArchivo(null)}>cancelar</button>
            <button className={styles.peligro} onClick={confirmar}>sí, restaurar</button>
          </div>
        </div>
      ) : (
        <div className={styles.botones}>
          <button className={styles.btn} onClick={exportarRespaldo}>⬇ Descargar copia</button>
          <button className={styles.btn} onClick={() => fileRef.current?.click()}>⬆ Restaurar copia</button>
        </div>
      )}
      <input
        ref={fileRef} type="file" accept=".json,application/json"
        onChange={onArchivo} style={{ display: "none" }} aria-label="Restaurar copia de seguridad"
      />
    </section>
  );
}
