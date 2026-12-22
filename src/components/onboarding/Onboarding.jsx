import { useState, useRef } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { RUTINA_DEFAULT } from "../../constants/rutina.js";
import { rutinaVacia, PLANTILLAS } from "../../constants/plantillas.js";
import { parseArchivoRutina } from "../../utils/rutinaIO.js";
import { rutinaDesdeMapa } from "../../utils/esquemaV2.js";
import styles from "./Onboarding.module.css";

export default function Onboarding() {
  const { setNombre, setOnboarded, iniciarConRutina, mostrarToast, restaurarRespaldo } = useGym();
  const [nombreInput, setNombreInput] = useState("");
  const [verPlantillas, setVerPlantillas] = useState(false);
  const fileRef = useRef(null);
  const respaldoRef = useRef(null);

  function finalizar(rutina, editar) {
    const n = nombreInput.trim();
    setNombre(n || "XIME");
    iniciarConRutina(rutina, { editar });
    setOnboarded(true);
  }

  async function onArchivo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { rutina, total, saltadas } = await parseArchivoRutina(file);
      finalizar(rutina, true);
      mostrarToast(`Importados ${total} ejercicios${saltadas ? ` · ${saltadas} omitidas` : ""} — revisa y guarda ✓`);
    } catch (err) {
      mostrarToast(err?.message || "No se pudo leer el archivo");
    } finally {
      e.target.value = "";
    }
  }

  // Teléfono nuevo o datos del navegador borrados: aquí no hay nada que sobrescribir, así
  // que no hace falta confirmar.
  async function onRespaldo(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await restaurarRespaldo(file);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>gym tracker</p>
        <h1 className={styles.title}>¡Hola! 💪</h1>
        <p className={styles.sub}>Configura tu app en un momento.</p>

        <label className={styles.label} htmlFor="ob-nombre">¿Cómo te llamas?</label>
        <input
          id="ob-nombre"
          className={styles.input}
          value={nombreInput}
          onChange={(ev) => setNombreInput(ev.target.value)}
          placeholder="Tu nombre (opcional)"
          maxLength={20}
        />

        <p className={styles.label} style={{ marginTop: 22 }}>¿Cómo quieres empezar?</p>
        <div className={styles.opts}>
          <button className={styles.opt} onClick={() => finalizar(rutinaDesdeMapa(rutinaVacia()), true)}>
            <span className={styles.icon}>✏️</span>
            <span className={styles.optText}><b>Empezar de cero</b><small>Arma tu propia rutina</small></span>
          </button>

          <button className={styles.opt} onClick={() => setVerPlantillas((v) => !v)} aria-expanded={verPlantillas}>
            <span className={styles.icon}>📋</span>
            <span className={styles.optText}><b>Usar una plantilla</b><small>Full Body · Push/Pull/Legs · Upper/Lower</small></span>
            <span className={styles.chevron}>{verPlantillas ? "▾" : "▸"}</span>
          </button>
          {verPlantillas && PLANTILLAS.map((p) => (
            <button key={p.id} className={styles.subopt} onClick={() => finalizar(rutinaDesdeMapa(p.rutina), true)}>
              <b>{p.nombre}</b><small>{p.descripcion}</small>
            </button>
          ))}

          <button className={styles.opt} onClick={() => fileRef.current?.click()}>
            <span className={styles.icon}>⬆️</span>
            <span className={styles.optText}><b>Importar CSV/Excel</b><small>Desde tu archivo</small></span>
          </button>

          <button className={styles.opt} onClick={() => respaldoRef.current?.click()}>
            <span className={styles.icon}>💾</span>
            <span className={styles.optText}><b>Restaurar una copia</b><small>Recupera tu rutina y tu historial</small></span>
          </button>

          <button className={styles.opt} onClick={() => finalizar(rutinaDesdeMapa(RUTINA_DEFAULT), false)}>
            <span className={styles.icon}>👀</span>
            <span className={styles.optText}><b>Ver rutina de ejemplo</b><small>Explora con datos de muestra</small></span>
          </button>

          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={onArchivo} style={{ display: "none" }} />
          <input ref={respaldoRef} type="file" accept=".json,application/json" onChange={onRespaldo} style={{ display: "none" }} aria-label="Restaurar copia de seguridad" />
        </div>
      </div>
    </div>
  );
}
