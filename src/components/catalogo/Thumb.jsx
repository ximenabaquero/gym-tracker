import { useState } from "react";
import { urlImagen } from "../../utils/catalogo.js";
import styles from "./CatalogoModal.module.css";

// Miniatura de un ejercicio del catálogo; sin `ej` o sin conexión, un marcador.
export default function Thumb({ ej }) {
  const [fallo, setFallo] = useState(false);
  if (!ej || fallo) return <div className={styles.thumbFallback}>💪</div>;
  // crossOrigin: ver la nota de runtimeCaching en vite.config.js.
  return <img src={urlImagen(ej)} alt="" loading="lazy" crossOrigin="anonymous" className={styles.thumb} onError={() => setFallo(true)} />;
}
