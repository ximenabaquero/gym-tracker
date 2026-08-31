import { useState, useRef, lazy, Suspense } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { RUTINA_DEFAULT, DIAS, COLORES_PRESET } from "../../constants/rutina.js";
import { textoColor } from "../../utils/color.js";
import { parseArchivoRutina, exportarRutinaCSV, descargarPlantilla } from "../../utils/rutinaIO.js";
import { nuevoId } from "../../utils/id.js";
import { nombreES } from "../../utils/catalogo.js";
import DiaSelector from "./DiaSelector.jsx";
import EjercicioEditForm from "./EjercicioEditForm.jsx";
// El catálogo (y sus datos) solo se descargan al abrirlo.
const CatalogoModal = lazy(() => import("../catalogo/CatalogoModal.jsx"));
const EjercicioDetalle = lazy(() => import("../catalogo/EjercicioDetalle.jsx"));

const ioBtn = {
  background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
  borderRadius: 12, padding: "10px 14px", minHeight: 44,
  color: "var(--text-1)", cursor: "pointer", fontSize: 13,
  fontFamily: "'DM Sans', sans-serif", fontWeight: 500,
};
const ioBtnGhost = { ...ioBtn, background: "none", color: "var(--text-2)" };

export default function RutinaEditor() {
  const { rutinaEdit, setRutinaEdit, guardarRutina, cancelarEdicion, tema, mostrarToast, nombre, setNombre, rirActivo, setRirActivo } = useGym();
  const firstActiveDay = DIAS.find((d) => rutinaEdit[d]?.ejercicios?.length > 0) || DIAS[0];
  const [diaEdicion, setDiaEdicion] = useState(firstActiveDay);
  const [catalogoAbierto, setCatalogoAbierto] = useState(false);
  const [vincularIdx, setVincularIdx] = useState(null); // idx del ejercicio a vincular (🔗)
  const [detalleIdx, setDetalleIdx] = useState(null); // idx del ejercicio cuyo detalle se ve (📖)
  const fileRef = useRef(null);

  async function onArchivo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { rutina, total, saltadas } = await parseArchivoRutina(file);
      setRutinaEdit(rutina);
      const primerDia = DIAS.find((d) => rutina[d]?.ejercicios?.length > 0) || DIAS[0];
      setDiaEdicion(primerDia);
      mostrarToast(
        `Importados ${total} ejercicios${saltadas ? ` · ${saltadas} filas omitidas` : ""} — revisa y guarda ✓`
      );
    } catch (err) {
      mostrarToast(err?.message || "No se pudo leer el archivo");
    } finally {
      e.target.value = "";
    }
  }

  function updateEjercicio(idx, campo, valor) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      if (campo === "nombre") {
        next[diaEdicion].ejercicios[idx].nombre = valor;
      } else if (campo === "calentamiento") {
        // A diferencia de series/reps, aquí el 0 es el valor normal (sin calentamiento).
        next[diaEdicion].ejercicios[idx].calentamiento = Math.max(0, parseInt(valor) || 0);
      } else {
        next[diaEdicion].ejercicios[idx][campo] = Math.max(1, parseInt(valor) || 1);
      }
      return next;
    });
  }

  function updateDia(campo, valor) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next[diaEdicion][campo] = valor;
      return next;
    });
  }

  function addEjercicio() {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next[diaEdicion].ejercicios.push({ id: nuevoId(), nombre: "Nuevo ejercicio", series: 3, reps: 12 });
      return next;
    });
  }

  // Añade un ejercicio elegido del catálogo, con vínculo (catalogoId) para
  // poder ver su GIF e instrucciones desde "Hoy". El nombre queda editable.
  function addDesdeCatalogo(item) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next[diaEdicion].ejercicios.push({ id: nuevoId(), nombre: nombreES(item), series: 3, reps: 12, catalogoId: item.id });
      return next;
    });
    setCatalogoAbierto(false);
    mostrarToast(`Añadido: ${nombreES(item)} ✓`);
  }

  // Vincula un ejercicio ya existente al catálogo. conNombre=true (sugerencia
  // del autocompletado) también copia el nombre; false (🔗) conserva el actual.
  function vincularEjercicio(idx, item, conNombre) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const ej = next[diaEdicion].ejercicios[idx];
      ej.catalogoId = item.id;
      if (conNombre) ej.nombre = nombreES(item);
      return next;
    });
    setVincularIdx(null);
    mostrarToast(`Vinculado al catálogo ✓`);
  }

  function desvincularEjercicio(idx) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      delete next[diaEdicion].ejercicios[idx].catalogoId;
      return next;
    });
    setDetalleIdx(null);
    mostrarToast("Desvinculado del catálogo");
  }

  function removeEjercicio(idx) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      next[diaEdicion].ejercicios.splice(idx, 1);
      return next;
    });
  }

  // Sube/baja un ejercicio dentro del día (delta: -1 | +1).
  function moveEjercicio(idx, delta) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const ejs = next[diaEdicion].ejercicios;
      const j = idx + delta;
      if (j < 0 || j >= ejs.length) return prev;
      [ejs[idx], ejs[j]] = [ejs[j], ejs[idx]];
      return next;
    });
  }

  // Duplica un ejercicio (con id nuevo — historial propio) justo debajo del original.
  function duplicarEjercicio(idx) {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const ejs = next[diaEdicion].ejercicios;
      const copia = { ...ejs[idx], id: nuevoId(), nombre: ejs[idx].nombre + " (copia)" };
      ejs.splice(idx + 1, 0, copia);
      return next;
    });
  }

  function toggleDescanso() {
    setRutinaEdit((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      if (next[diaEdicion].ejercicios.length > 0) {
        next[diaEdicion]._saved = next[diaEdicion].ejercicios;
        next[diaEdicion].ejercicios = [];
      } else {
        next[diaEdicion].ejercicios = next[diaEdicion]._saved || RUTINA_DEFAULT[diaEdicion]?.ejercicios || [];
        delete next[diaEdicion]._saved;
      }
      return next;
    });
  }

  const dia = rutinaEdit[diaEdicion];
  const esDescanso = dia?.ejercicios?.length === 0;
  const color = dia?.color || "#888";
  const cTxt = textoColor(color, tema);
  const numEj = dia?.ejercicios?.length || 0;

  return (
    <div style={{ paddingBottom: 40 }}>
      <DiaSelector rutinaEdit={rutinaEdit} diaEdicion={diaEdicion} onSelect={setDiaEdicion} />

      <div style={{ padding: "20px 24px", maxWidth: 600, margin: "0 auto" }}>
        {/* Tu nombre (aparece en el header y al compartir) */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <label
            htmlFor="ajuste-nombre"
            style={{ fontSize: 11, color: "var(--text-3)", fontFamily: "'Space Mono', monospace", letterSpacing: 1, textTransform: "uppercase", whiteSpace: "nowrap" }}
          >
            Tu nombre
          </label>
          <input
            id="ajuste-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value.slice(0, 20))}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => { if (!e.target.value.trim()) setNombre("XIME"); }}
            placeholder="XIME"
            maxLength={20}
            style={{
              flex: 1, minWidth: 0, background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
              borderRadius: 10, color: "var(--text-1)", padding: "10px 12px",
              fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none",
            }}
          />
        </div>

        {/* Anotar RIR: apagado por defecto porque añade un campo a cada serie */}
        <button
          onClick={() => setRirActivo((v) => !v)}
          aria-pressed={rirActivo}
          style={{
            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
            width: "100%", marginBottom: 20, textAlign: "left", cursor: "pointer",
            background: "var(--surface)", border: "1px solid var(--border)",
            borderRadius: 12, padding: "12px 14px", minHeight: 48,
            color: "var(--text-1)", font: "inherit",
          }}
        >
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14 }}>Anotar RIR</span>
            <span style={{ display: "block", fontSize: 11.5, color: "var(--text-3)", marginTop: 2, lineHeight: 1.4 }}>
              Repeticiones en reserva: cuántas más podrías haber hecho. Añade un campo a cada serie.
            </span>
          </span>
          <span
            aria-hidden="true"
            style={{
              flexShrink: 0, width: 44, height: 26, borderRadius: 13, position: "relative",
              background: rirActivo ? "var(--pos)" : "var(--surface-hi)",
              border: "1px solid " + (rirActivo ? "var(--pos)" : "var(--border-hi)"),
              transition: "background 0.15s",
            }}
          >
            <span style={{
              position: "absolute", top: 2, left: rirActivo ? 20 : 2,
              width: 20, height: 20, borderRadius: "50%", background: "var(--surface)",
              transition: "left 0.15s", boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
            }} />
          </span>
        </button>

        {/* Importar / exportar */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => fileRef.current?.click()} style={ioBtn}>⬆ Importar CSV/Excel</button>
            <button onClick={() => exportarRutinaCSV(rutinaEdit)} style={ioBtn}>⬇ Exportar</button>
            <button onClick={descargarPlantilla} style={ioBtnGhost}>📄 Plantilla</button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={onArchivo}
              style={{ display: "none" }}
            />
          </div>
          <p style={{ fontSize: 11, color: "var(--text-3)", marginTop: 8, lineHeight: 1.5 }}>
            Sube tu rutina desde Excel o CSV. Columnas: <b>dia, ejercicio, series, reps</b> (y opcionales
            etiqueta, color). Descarga la plantilla para ver el formato.
          </p>
        </div>

        {/* Nombre del día y color */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14, gap: 12 }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 10, color: "var(--text-3)", fontFamily: "'Space Mono', monospace", letterSpacing: 2, textTransform: "uppercase", marginBottom: 4 }}>
                editando
              </p>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
                <h2 style={{ fontFamily: "'Space Mono', monospace", fontSize: 22, fontWeight: 700, color: cTxt, lineHeight: 1 }}>
                  {diaEdicion}
                </h2>
                <span style={{ fontSize: 12, color: "var(--text-3)" }}>
                  {esDescanso ? "descanso" : `${numEj} ${numEj === 1 ? "ejercicio" : "ejercicios"}`}
                </span>
              </div>
              <input
                value={dia?.label || ""}
                onChange={(e) => updateDia("label", e.target.value)}
                placeholder="Nombre del día (ej: Legs 🍑)"
                style={{
                  width: "100%", background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
                  borderRadius: 10, color: "var(--text-1)", padding: "11px 12px",
                  fontSize: 15, fontFamily: "'DM Sans', sans-serif", outline: "none",
                }}
              />
            </div>
            <button
              onClick={toggleDescanso}
              style={{
                background: esDescanso ? "var(--surface-hi)" : "transparent",
                border: "1px solid " + (esDescanso ? "var(--border-hi)" : "var(--border)"),
                borderRadius: 12, padding: "11px 16px", minHeight: 46,
                color: esDescanso ? "var(--text-1)" : "var(--text-3)",
                fontSize: 13, cursor: "pointer",
                fontFamily: "'DM Sans', sans-serif", whiteSpace: "nowrap",
              }}
            >
              {esDescanso ? "😴 descanso" : "marcar descanso"}
            </button>
          </div>
          {/* Color picker */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {COLORES_PRESET.map((c) => (
              <button
                key={c}
                onClick={() => updateDia("color", c)}
                style={{
                  width: 32, height: 32, borderRadius: "50%",
                  background: c, cursor: "pointer",
                  border: dia?.color === c ? "3px solid var(--text-1)" : "3px solid transparent",
                  outline: dia?.color === c ? "2px solid " + c + "66" : "none",
                  outlineOffset: 2,
                }}
              />
            ))}
          </div>
        </div>

        {esDescanso ? (
          <div style={{ textAlign: "center", padding: "50px 0", color: "var(--text-3)" }}>
            <p style={{ fontSize: 48, marginBottom: 12 }}>😴</p>
            <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 13, letterSpacing: 1 }}>DÍA DE DESCANSO</p>
          </div>
        ) : (
          <>
            {dia?.ejercicios?.map((ej, idx) => (
              <EjercicioEditForm
                key={ej.id || idx}
                ej={ej}
                idx={idx}
                total={dia.ejercicios.length}
                onUpdate={updateEjercicio}
                onRemove={removeEjercicio}
                onMove={moveEjercicio}
                onDuplicate={duplicarEjercicio}
                onSugerencia={(i, item) => vincularEjercicio(i, item, true)}
                onVincular={setVincularIdx}
                onVerDetalle={setDetalleIdx}
              />
            ))}
            <div style={{ display: "flex", gap: 8, marginTop: 4, marginBottom: 20 }}>
              <button
                onClick={addEjercicio}
                style={{
                  flex: 1, background: color + "12",
                  border: "1.5px dashed " + color + "66",
                  borderRadius: 14, padding: "14px",
                  color: color, cursor: "pointer",
                  fontSize: 14, fontFamily: "'DM Sans', sans-serif", fontWeight: 500,
                  minHeight: 50,
                }}
              >+ agregar</button>
              <button
                onClick={() => setCatalogoAbierto(true)}
                style={{
                  flex: 1, background: color + "12",
                  border: "1.5px dashed " + color + "66",
                  borderRadius: 14, padding: "14px",
                  color: color, cursor: "pointer",
                  fontSize: 14, fontFamily: "'DM Sans', sans-serif", fontWeight: 500,
                  minHeight: 50,
                }}
              >🔍 del catálogo</button>
            </div>
          </>
        )}

        {/* Guardar / Cancelar */}
        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
          <button
            onClick={cancelarEdicion}
            style={{
              flex: 1, background: "var(--surface)", border: "1px solid var(--border)",
              borderRadius: 14, padding: "15px",
              color: "var(--text-2)", cursor: "pointer", fontSize: 14,
              fontFamily: "'DM Sans', sans-serif",
            }}
          >cancelar</button>
          <button
            onClick={guardarRutina}
            style={{
              flex: 2, background: color, border: "none",
              borderRadius: 14, padding: "15px",
              color: "var(--on-accent)", cursor: "pointer", fontSize: 14,
              fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
              boxShadow: "0 4px 16px " + color + "44",
            }}
          >guardar rutina</button>
        </div>
      </div>

      {catalogoAbierto && (
        <Suspense fallback={null}>
          <CatalogoModal modo="seleccionar" onSelect={addDesdeCatalogo} onClose={() => setCatalogoAbierto(false)} />
        </Suspense>
      )}

      {vincularIdx !== null && (
        <Suspense fallback={null}>
          <CatalogoModal
            modo="seleccionar"
            textoInicial={dia?.ejercicios?.[vincularIdx]?.nombre || ""}
            onSelect={(item) => vincularEjercicio(vincularIdx, item, false)}
            onClose={() => setVincularIdx(null)}
          />
        </Suspense>
      )}

      {detalleIdx !== null && dia?.ejercicios?.[detalleIdx]?.catalogoId && (
        <Suspense fallback={null}>
          <EjercicioDetalle
            catalogoId={dia.ejercicios[detalleIdx].catalogoId}
            onClose={() => setDetalleIdx(null)}
            onDesvincular={() => desvincularEjercicio(detalleIdx)}
          />
        </Suspense>
      )}
    </div>
  );
}
