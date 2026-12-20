import { useState, useRef } from "react";
import { useGym } from "../../context/GymContext.jsx";
import { useProgreso, POSES } from "../../hooks/useProgreso.js";
import { getCurrentWeekKey } from "../../utils/fecha.js";
import Comparador from "./Comparador.jsx";

const card = {
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: 18, padding: 20, boxShadow: "var(--shadow-sm)",
};
const inputStyle = {
  width: "100%", background: "var(--surface-hi)", border: "1px solid var(--border-hi)",
  borderRadius: 12, color: "var(--text-1)", padding: "13px 14px",
  fontSize: 16, fontFamily: "'DM Sans', sans-serif", outline: "none", minHeight: 48,
};
const btnPrimario = {
  width: "100%", background: "var(--text-1)", color: "var(--bg)",
  border: "none", borderRadius: 12, padding: "14px", minHeight: 48,
  fontSize: 15, fontWeight: 700, fontFamily: "'DM Sans', sans-serif", cursor: "pointer",
};
const label = {
  fontFamily: "'Space Mono', monospace", fontSize: 11, letterSpacing: 1.5,
  textTransform: "uppercase", color: "var(--text-3)", marginBottom: 8, display: "block",
};

export default function ProgresoView() {
  const { mostrarToast } = useGym();
  const p = useProgreso();

  return (
    <div style={{ padding: 24, maxWidth: 600, margin: "0 auto" }}>
      <h1 style={{ fontFamily: "'Space Mono', monospace", fontSize: 26, fontWeight: 700, color: "var(--text-1)", marginBottom: 6 }}>
        Progreso 📸
      </h1>
      <p style={{ fontSize: 14, color: "var(--text-3)", marginBottom: 22 }}>
        Frente, perfil y espalda cada semana para ver tu cambio con el tiempo.
      </p>

      {!p.configurado ? (
        <SinConfigurar />
      ) : !p.sesionLista ? null : !p.usuario ? (
        <Login p={p} mostrarToast={mostrarToast} />
      ) : (
        <Galeria p={p} mostrarToast={mostrarToast} />
      )}
    </div>
  );
}

function SinConfigurar() {
  return (
    <div style={card}>
      <p style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)", marginBottom: 10 }}>
        Falta conectar Supabase ⚙️
      </p>
      <p style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.6 }}>
        Para guardar tus fotos en la nube (gratis y privadas) hay que conectar un proyecto de
        Supabase una sola vez:
      </p>
      <ol style={{ fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.8, marginTop: 10, paddingLeft: 20 }}>
        <li>Crea un proyecto gratis en <b>supabase.com</b></li>
        <li>Copia <b>.env.example</b> como <b>.env.local</b> y pega la URL y la anon key del proyecto</li>
        <li>Crea el bucket privado <b>progreso</b> con sus políticas (guía en el README/CLAUDE.md)</li>
        <li>Reinicia la app</li>
      </ol>
      <p style={{ fontSize: 12.5, color: "var(--text-3)", marginTop: 10 }}>
        El resto de la app funciona normal sin este paso.
      </p>
    </div>
  );
}

function Login({ p, mostrarToast }) {
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [fase, setFase] = useState("email"); // "email" | "codigo"
  const [ocupado, setOcupado] = useState(false);

  async function enviar() {
    if (!email.includes("@")) { mostrarToast("Escribe tu correo"); return; }
    setOcupado(true);
    try {
      await p.enviarCodigo(email.trim());
      setFase("codigo");
      mostrarToast("Te enviamos un código al correo 📩");
    } catch (e) { mostrarToast(e.message); }
    finally { setOcupado(false); }
  }

  async function verificar() {
    if (codigo.trim().length < 6) { mostrarToast("El código tiene 6 dígitos"); return; }
    setOcupado(true);
    try {
      await p.verificarCodigo(email.trim(), codigo);
      mostrarToast("¡Dentro! 🎉");
    } catch (e) { mostrarToast(e.message); }
    finally { setOcupado(false); }
  }

  return (
    <div style={card}>
      <p style={{ fontSize: 15, fontWeight: 700, color: "var(--text-1)", marginBottom: 6 }}>
        Inicia sesión para tus fotos 🔒
      </p>
      <p style={{ fontSize: 13.5, color: "var(--text-3)", marginBottom: 16, lineHeight: 1.5 }}>
        Solo la primera vez: te enviamos un código al correo y tu sesión queda guardada.
        Tus fotos son privadas.
      </p>
      {fase === "email" ? (
        <>
          <label style={label} htmlFor="prog-email">Tu correo</label>
          <input
            id="prog-email" type="email" inputMode="email" autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@correo.com" style={inputStyle}
            onKeyDown={(e) => e.key === "Enter" && enviar()}
          />
          <button onClick={enviar} disabled={ocupado} style={{ ...btnPrimario, marginTop: 12, opacity: ocupado ? 0.6 : 1 }}>
            {ocupado ? "Enviando…" : "Enviarme el código →"}
          </button>
        </>
      ) : (
        <>
          <label style={label} htmlFor="prog-codigo">Código de 6 dígitos (enviado a {email})</label>
          <input
            id="prog-codigo" type="text" inputMode="numeric" autoComplete="one-time-code"
            value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            style={{ ...inputStyle, fontFamily: "'Space Mono', monospace", letterSpacing: 6, textAlign: "center", fontSize: 20 }}
            onKeyDown={(e) => e.key === "Enter" && verificar()}
          />
          <button onClick={verificar} disabled={ocupado} style={{ ...btnPrimario, marginTop: 12, opacity: ocupado ? 0.6 : 1 }}>
            {ocupado ? "Verificando…" : "Entrar"}
          </button>
          <button
            onClick={() => { setFase("email"); setCodigo(""); }}
            style={{ background: "none", border: "none", color: "var(--text-3)", fontSize: 13, marginTop: 12, cursor: "pointer", width: "100%", padding: 8 }}
          >
            ← usar otro correo o pedir otro código
          </button>
        </>
      )}
    </div>
  );
}

function AvisoErrorCarga({ p, hayFotos }) {
  return (
    <div role="alert" style={{ ...card, border: "1px solid var(--neg)", padding: 16, marginBottom: 16 }}>
      <p style={{ fontSize: 14.5, fontWeight: 700, color: "var(--text-1)", marginBottom: 4 }}>
        {hayFotos ? "No se pudieron actualizar tus fotos" : "No se pudieron cargar tus fotos"}
      </p>
      <p style={{ fontSize: 13, color: "var(--text-2)", lineHeight: 1.5, marginBottom: 12 }}>
        {p.errorCarga}. Tus fotos siguen guardadas en la nube
        {hayFotos ? "; estás viendo las de la última carga." : "."}
      </p>
      <button
        onClick={p.reintentar}
        disabled={p.cargando}
        style={{ ...btnPrimario, minHeight: 44, padding: 10, opacity: p.cargando ? 0.6 : 1 }}
      >
        {p.cargando ? "Reintentando…" : "↻ Reintentar"}
      </button>
    </div>
  );
}

function Galeria({ p, mostrarToast }) {
  const fileRef = useRef(null);
  const [borrando, setBorrando] = useState(null); // archivo pendiente de confirmar
  const [pose, setPose] = useState(POSES[0].id);
  const semanaActual = getCurrentWeekKey();
  const fotos = p.fotos.filter((f) => f.pose === pose);
  const fotoDeEstaSemana = fotos.find((f) => f.semana === semanaActual);
  const poseLabel = POSES.find((x) => x.id === pose).label.toLowerCase();

  async function onArchivo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await p.subirFoto(file, semanaActual, pose);
      mostrarToast(fotoDeEstaSemana ? `Foto de ${poseLabel} actualizada ✓` : "¡Foto guardada! 📸");
    } catch (err) { mostrarToast(err.message); }
    finally { e.target.value = ""; }
  }

  async function confirmarBorrar(archivo) {
    try {
      await p.borrarFoto(archivo);
      setBorrando(null);
      mostrarToast("Foto eliminada");
    } catch (err) { mostrarToast(err.message); }
  }

  return (
    <>
      {/* Pose: cada una tiene su línea de tiempo y su comparador */}
      <div role="tablist" aria-label="Pose" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 12 }}>
        {POSES.map((x) => {
          const activa = x.id === pose;
          const hecha = p.fotos.some((f) => f.pose === x.id && f.semana === semanaActual);
          return (
            <button
              key={x.id} role="tab" aria-selected={activa}
              onClick={() => { setPose(x.id); setBorrando(null); }}
              style={{
                minHeight: 44, borderRadius: 12, cursor: "pointer",
                fontSize: 14, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
                background: activa ? "var(--surface-hi)" : "transparent",
                border: activa ? "1px solid var(--border-hi)" : "1px solid var(--border)",
                color: activa ? "var(--text-1)" : "var(--text-3)",
              }}
            >
              {x.label}{hecha && <span style={{ color: "var(--pos)" }}> ✓</span>}
            </button>
          );
        })}
      </div>

      {/* Subir la foto de esta semana */}
      <button
        onClick={() => fileRef.current?.click()}
        disabled={p.subiendo}
        style={{ ...btnPrimario, opacity: p.subiendo ? 0.6 : 1, marginBottom: 20 }}
      >
        {p.subiendo ? "Subiendo…" : fotoDeEstaSemana ? `📸 Reemplazar ${poseLabel} de esta semana` : `📸 Foto de ${poseLabel} de esta semana`}
      </button>
      {/* Sin `capture`: con él, Android e iOS abren directo la cámara trasera y no dejan
          elegir una foto ya tomada (temporizador, espejo, otra persona). Sin él, el
          sistema ofrece cámara o galería. */}
      <input
        ref={fileRef} type="file" accept="image/*"
        onChange={onArchivo} style={{ display: "none" }} aria-label="Subir foto de progreso"
      />

      {p.errorCarga && <AvisoErrorCarga p={p} hayFotos={p.fotos.length > 0} />}

      {/* Línea de tiempo. "Aún no hay fotos" solo tras una carga que terminó bien:
          un fallo de red no puede parecer una galería vacía. */}
      {p.errorCarga && p.fotos.length === 0 ? null : !p.listo ? (
        <p style={{ fontSize: 13, color: "var(--text-3)", textAlign: "center", padding: 20 }}>Cargando…</p>
      ) : fotos.length === 0 ? (
        <div style={{ ...card, textAlign: "center", padding: "36px 20px" }}>
          <div style={{ fontSize: 44, marginBottom: 10 }}>🌱</div>
          <p style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.6 }}>
            Aún no hay fotos de {poseLabel}. Sube la primera esta semana<br />y en un mes verás el cambio.
          </p>
        </div>
      ) : (
        <>
          <p style={{ fontFamily: "'Space Mono', monospace", fontSize: 12, letterSpacing: 2, color: "var(--text-3)", textTransform: "uppercase", marginBottom: 12 }}>
            Tu línea de tiempo · {fotos.length} {fotos.length === 1 ? "foto" : "fotos"}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {[...fotos].reverse().map((f) => (
              <div key={f.archivo} style={{ position: "relative" }}>
                <img
                  src={f.url}
                  alt={`${poseLabel}, semana del ${f.semana}`}
                  style={{
                    width: "100%", aspectRatio: "3/4", objectFit: "cover",
                    borderRadius: 12, border: f.semana === semanaActual ? "2px solid var(--pos)" : "1px solid var(--border)",
                    background: "var(--surface-hi)", display: "block",
                  }}
                />
                <span style={{
                  position: "absolute", left: 6, bottom: 6, fontSize: 9.5,
                  fontFamily: "'Space Mono', monospace", color: "#fff",
                  background: "rgba(0,0,0,0.55)", borderRadius: 6, padding: "2px 6px",
                }}>
                  {f.semana.slice(5)}
                </span>
                {borrando === f.archivo ? (
                  <button
                    onClick={() => confirmarBorrar(f.archivo)}
                    aria-label={`Confirmar eliminar foto del ${f.semana}`}
                    style={{
                      position: "absolute", right: 4, top: 4, background: "var(--neg)",
                      border: "none", borderRadius: 8, color: "#fff", fontSize: 10,
                      padding: "5px 7px", cursor: "pointer", fontWeight: 700,
                    }}
                  >¿borrar?</button>
                ) : (
                  <button
                    onClick={() => setBorrando(f.archivo)}
                    aria-label={`Eliminar foto del ${f.semana}`}
                    style={{
                      position: "absolute", right: 4, top: 4, background: "rgba(0,0,0,0.55)",
                      border: "none", borderRadius: 8, color: "#fff", fontSize: 11,
                      padding: "4px 7px", cursor: "pointer",
                    }}
                  >✕</button>
                )}
              </div>
            ))}
          </div>

          <Comparador fotos={fotos} />
        </>
      )}

      {/* Sesión */}
      <div style={{ textAlign: "center", marginTop: 28 }}>
        <button
          onClick={p.salir}
          style={{ background: "none", border: "none", color: "var(--text-faint)", fontSize: 12, letterSpacing: 1, cursor: "pointer", padding: "6px 10px", fontFamily: "'Space Mono', monospace" }}
        >
          cerrar sesión ({p.usuario.email})
        </button>
      </div>
    </>
  );
}
