import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useGym } from "../../context/GymContext.jsx";
import { useCatalogo } from "../../hooks/useCatalogo.js";
import { useOverlay } from "../../hooks/useOverlay.js";
import { GRUPOS_ES, EQUIPO_ES } from "../../constants/catalogo.js";
import { diaDeRutina } from "../../utils/esquemaV2.js";
import { filtrarCatalogo, musculoES, equipoES, nombreES } from "../../utils/catalogo.js";
import EjercicioDetalle from "./EjercicioDetalle.jsx";
import GuiaHoy from "./GuiaHoy.jsx";
import Thumb from "./Thumb.jsx";
import styles from "./CatalogoModal.module.css";

const PAGINA = 50;

// Catálogo de 1.324 ejercicios. modo="seleccionar" (desde el editor: tap en una
// fila elige el ejercicio) o modo="explorar" (tap abre el detalle). Al explorar hay dos
// pestañas: "Hoy" (los ejercicios de hoy y cómo se hacen; se abre en ella si hoy se entrena)
// y "Todos".
// textoInicial prellena la búsqueda (flujo "vincular ejercicio existente").
export default function CatalogoModal({ modo = "explorar", onSelect, onClose, textoInicial = "" }) {
  const { rutina, hoy, vincularAlCatalogo } = useGym();
  const { lista, cargando, error, reintentar } = useCatalogo();
  const explorando = modo === "explorar";
  const [pestana, setPestana] = useState(explorando && diaDeRutina(rutina, hoy)?.exercises.length ? "hoy" : "todos");
  const [guiaAbierta, setGuiaAbierta] = useState(null); // exerciseKey del ejercicio de hoy que se está viendo
  const [vinculando, setVinculando] = useState(null); // ejercicio de hoy al que se le busca guía
  const [texto, setTexto] = useState(textoInicial);
  const [grupo, setGrupo] = useState("");
  const [equipo, setEquipo] = useState("");
  const [detalle, setDetalle] = useState(null);
  // Escape, botón atrás de Android, foco atrapado y scroll del fondo bloqueado.
  const overlayRef = useOverlay(onClose);

  // La paginación se guarda JUNTO al filtro al que pertenece: al cambiar la búsqueda
  // vuelve sola a la primera página, sin un efecto que provoque un render de más (ni
  // un instante mostrando "cargar más" heredado de la búsqueda anterior).
  const claveFiltro = JSON.stringify([texto, grupo, equipo]);
  const [pagina, setPagina] = useState({ clave: claveFiltro, max: PAGINA });
  const maxVisibles = pagina.clave === claveFiltro ? pagina.max : PAGINA;
  const verMas = () => setPagina({ clave: claveFiltro, max: maxVisibles + PAGINA });

  const resultados = useMemo(
    () => (lista ? filtrarCatalogo(lista, { texto, grupo, equipo }) : []),
    [lista, texto, grupo, equipo]
  );
  const visibles = resultados.slice(0, maxVisibles);

  // Portal al div raíz del tema: escapa de los stacking contexts de Header/cards
  // (si no, la TabBar se dibuja encima) sin perder las variables CSS del tema.
  return createPortal(
    <div
      ref={overlayRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={modo === "seleccionar" ? "Elegir ejercicio del catálogo" : "Catálogo de ejercicios"}
      tabIndex={-1}
    >
      <div className={styles.header}>
        <p className={styles.titulo}>{modo === "seleccionar" ? "Elegir ejercicio" : "Catálogo"}</p>
        <button className="icon-btn" onClick={onClose} aria-label="Cerrar catálogo">✕</button>
      </div>

      {explorando && (
        <div className={styles.pestanas} role="tablist" aria-label="Qué ejercicios ver">
          {[["hoy", "Hoy"], ["todos", "Todos"]].map(([id, texto]) => (
            <button
              key={id}
              role="tab"
              aria-selected={pestana === id}
              className={styles.pestana}
              onClick={() => setPestana(id)}
            >
              {texto}
            </button>
          ))}
        </div>
      )}

      {pestana === "hoy" ? (
        <GuiaHoy
          abierto={guiaAbierta}
          onAbrir={setGuiaAbierta}
          onVincular={setVinculando}
          onVerTodo={() => setPestana("todos")}
        />
      ) : (
      <>
      <div className={styles.filtros}>
        <input
          className={styles.busqueda}
          type="text"
          inputMode="search"
          placeholder="Buscar (ej. sentadilla, squat, glúteos…)"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Buscar ejercicio"
        />
        <div className={styles.chipsRow}>
          {Object.entries(GRUPOS_ES).map(([key, label]) => {
            const activo = grupo === key;
            return (
              <button
                key={key}
                className="chip-btn"
                onClick={() => setGrupo(activo ? "" : key)}
                style={{
                  color: activo ? "var(--text-1)" : "var(--text-3)",
                  borderColor: activo ? "var(--text-3)" : "var(--border-hi)",
                  fontWeight: activo ? 700 : 400,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        <select
          className={styles.selectEquipo}
          value={equipo}
          onChange={(e) => setEquipo(e.target.value)}
          aria-label="Filtrar por equipo"
        >
          <option value="">Todo el equipo</option>
          {Object.entries(EQUIPO_ES).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </div>

      <div className={styles.lista}>
        {cargando && <p className={styles.estado}>Cargando catálogo…</p>}
        {error && (
          <div className={styles.estado}>
            <p>No se pudo cargar el catálogo. ¿Sin conexión?</p>
            <button className="chip-btn" style={{ marginTop: 12, color: "var(--text-1)" }} onClick={reintentar}>
              Reintentar
            </button>
          </div>
        )}
        {lista && visibles.length === 0 && <p className={styles.estado}>Sin resultados. Prueba otro término o quita filtros.</p>}
        {visibles.map((ej) => (
          <div key={ej.id} className={styles.fila}>
            <button
              className={styles.filaBtn}
              onClick={() => (modo === "seleccionar" ? onSelect?.(ej) : setDetalle(ej))}
            >
              <Thumb ej={ej} />
              <span className={styles.filaTexto}>
                <span className={styles.filaNombre}>{nombreES(ej)}</span>
                <span className={styles.filaSub}>
                  {ej.nameEs ? `${ej.name} · ` : ""}{musculoES(ej.target)} · {equipoES(ej.equipment)}
                </span>
              </span>
            </button>
            {modo === "seleccionar" && (
              <button
                className="icon-btn"
                aria-label={`Ver detalle de ${nombreES(ej)}`}
                onClick={() => setDetalle(ej)}
              >
                ⓘ
              </button>
            )}
          </div>
        ))}
        {resultados.length > maxVisibles && (
          <button
            className="chip-btn"
            style={{ margin: "8px auto 0", padding: "10px 18px", color: "var(--text-2)" }}
            onClick={verMas}
          >
            cargar más ({resultados.length - maxVisibles} restantes)
          </button>
        )}
      </div>
      </>
      )}

      {vinculando && (
        <CatalogoModal
          modo="seleccionar"
          textoInicial={vinculando.name}
          onSelect={(item) => {
            vincularAlCatalogo(vinculando.exerciseKey, item.id);
            setVinculando(null);
            setGuiaAbierta(vinculando.exerciseKey); // se tocó para ver cómo se hace: se enseña ya
          }}
          onClose={() => setVinculando(null)}
        />
      )}

      {detalle && (
        <EjercicioDetalle
          ejercicio={detalle}
          onClose={() => setDetalle(null)}
          onUsar={
            modo === "seleccionar"
              ? () => {
                  setDetalle(null);
                  onSelect?.(detalle);
                }
              : undefined
          }
        />
      )}
    </div>,
    document.getElementById("app-root") || document.body
  );
}
