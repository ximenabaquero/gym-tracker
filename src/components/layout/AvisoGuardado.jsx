import { useGym } from "../../context/GymContext.jsx";
import styles from "./AvisoGuardado.module.css";

// Lo que se ve en pantalla no se pudo escribir en localStorage. No es un toast a propósito:
// sigue ahí mientras siga el problema, y desaparece solo en cuanto una escritura funciona.
// La copia sale del estado en memoria, así que incluye lo que no se llegó a guardar.
export default function AvisoGuardado() {
  const { falloGuardado, exportarRespaldo } = useGym();
  if (!falloGuardado) return null;
  return (
    <div className={styles.aviso} role="alert">
      <p className={styles.titulo}>Tus últimos cambios no se están guardando</p>
      <p className={styles.texto}>
        El almacenamiento de este navegador está lleno o bloqueado. Descarga una copia antes de
        cerrar la app y libera espacio en el teléfono.
      </p>
      <button className={styles.btn} onClick={exportarRespaldo}>⬇ Descargar copia de seguridad</button>
    </div>
  );
}
