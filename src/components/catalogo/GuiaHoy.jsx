import { useMemo } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { useCatalogo } from "../../hooks/useCatalogo.js";
import { guiaDelDia, vecinosDeGuia, resumenSeries } from "../../utils/guia.js";
import { musculoES } from "../../utils/catalogo.js";
import { textoColor } from "../../utils/color.js";
import { diaDeRutina } from "../../utils/esquemaV2.js";
import EjercicioDetalle from "./EjercicioDetalle.jsx";
import Thumb from "./Thumb.jsx";
import styles from "./CatalogoModal.module.css";

// Pestaña "Hoy" del catálogo: los ejercicios de la rutina de hoy y cómo se hace cada uno.
// - `abierto`: exerciseKey del ejercicio de la rutina cuyo detalle se está viendo, o null.
// - `onVincular(ej)`: elegir en el catálogo la guía de un ejercicio que no la tiene.
export default function GuiaHoy({ abierto, onAbrir, onVincular, onVerTodo }) {
  const { rutina, hoy, tema } = useGym();
  const { lista, error, reintentar } = useCatalogo();
  const dia = diaDeRutina(rutina, hoy);
  const guia = useMemo(() => guiaDelDia(dia?.exercises, lista), [dia, lista]);

  if (!guia.length) {
    return (
      <div className={styles.estado}>
        <p style={{ fontSize: 44, marginBottom: 10 }}>🌿</p>
        <p>Hoy te toca descanso.</p>
        <button className="chip-btn" style={{ marginTop: 14, padding: "10px 16px", color: "var(--text-1)" }} onClick={onVerTodo}>
          ver todo el catálogo
        </button>
      </div>
    );
  }

  const actual = guia.find((g) => g.ej.exerciseKey === abierto && g.conGuia);
  const vecinos = actual && vecinosDeGuia(guia, abierto);

  return (
    <div className={styles.lista}>
      <p className={styles.diaTitulo}>
        <b style={{ color: textoColor(dia.color, tema) }}>{hoy}</b> · {dia.label}
      </p>

      {error && (
        <div className={styles.estado} style={{ padding: "12px 20px" }}>
          <p>No se pudo cargar el catálogo. ¿Sin conexión?</p>
          <button className="chip-btn" style={{ marginTop: 12, color: "var(--text-1)" }} onClick={reintentar}>
            Reintentar
          </button>
        </div>
      )}

      {guia.map(({ ej, item, conGuia }) => (
        <div key={ej.exerciseKey} className={styles.fila}>
          <button
            className={styles.filaBtn}
            onClick={() => (conGuia ? onAbrir(ej.exerciseKey) : onVincular(ej))}
            aria-label={conGuia ? `Cómo hacer ${ej.name}` : `Elegir la guía de ${ej.name}`}
          >
            <Thumb key={item?.id} ej={item} />
            <span className={styles.filaTexto}>
              <span className={styles.filaNombre}>{ej.name}</span>
              <span className={styles.filaSub}>
                {resumenSeries(ej)}{item ? ` · ${musculoES(item.target)}` : ""}
              </span>
              {!conGuia && <span className={styles.sinGuia}>Sin guía · toca para elegirla</span>}
            </span>
            <span aria-hidden="true" className={styles.flecha}>{conGuia ? "›" : "+"}</span>
          </button>
        </div>
      ))}

      {actual && (
        // La key lo monta de nuevo al pasar de ejercicio: empieza arriba y sin rastro del
        // GIF ni de los pasos del anterior.
        <EjercicioDetalle
          key={abierto}
          catalogoId={actual.ej.libraryId}
          titulo={actual.ej.name}
          objetivo={resumenSeries(actual.ej)}
          navegacion={vecinos.total > 1 ? {
            texto: `${vecinos.posicion} de ${vecinos.total}`,
            onAnterior: vecinos.anterior && (() => onAbrir(vecinos.anterior)),
            onSiguiente: vecinos.siguiente && (() => onAbrir(vecinos.siguiente)),
          } : undefined}
          onClose={() => onAbrir(null)}
        />
      )}
    </div>
  );
}
