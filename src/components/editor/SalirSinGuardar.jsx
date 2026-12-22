import { createPortal } from "react-dom";
import { useGym } from "../../context/GymContext.jsx";
import { useOverlay } from "../../hooks/useOverlay.js";
import styles from "./SalirSinGuardar.module.css";

// Se muestra al cambiar de pestaña con cambios de rutina sin guardar. Guardar y descartar
// llevan a la pestaña que se había tocado.
export default function SalirSinGuardar() {
  const { guardarRutina, cancelarEdicion, seguirEditando } = useGym();
  const ref = useOverlay(seguirEditando);

  return createPortal(
    <div className={styles.fondo} onClick={(e) => e.target === e.currentTarget && seguirEditando()}>
      <div ref={ref} className={styles.caja} role="alertdialog" aria-modal="true" aria-labelledby="salir-titulo" tabIndex={-1}>
        <h2 id="salir-titulo" className={styles.titulo}>Tienes cambios sin guardar</h2>
        <p className={styles.texto}>Si sales ahora, tu rutina se queda como estaba.</p>
        <button className={styles.primario} onClick={guardarRutina}>Guardar cambios</button>
        <button className={styles.secundario} onClick={seguirEditando}>Seguir editando</button>
        <button className={styles.descartar} onClick={cancelarEdicion}>Descartar cambios</button>
      </div>
    </div>,
    document.getElementById("app-root")
  );
}
