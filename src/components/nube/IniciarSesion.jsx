import { useState } from "react";
import { enviarCodigo, verificarCodigo } from "../../lib/cuenta.js";
import styles from "./Nube.module.css";

// Entrar con un código enviado al correo. Al entrar, los entrenamientos se sincronizan solos
// (hooks/useSincronizacion.js). Se carga con lazy(): trae supabase-js.
export default function IniciarSesion({ mostrarToast }) {
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [fase, setFase] = useState("email"); // "email" | "codigo"
  const [ocupado, setOcupado] = useState(false);

  async function enviar() {
    if (!email.includes("@")) { mostrarToast("Escribe tu correo"); return; }
    setOcupado(true);
    try {
      await enviarCodigo(email.trim());
      setFase("codigo");
      mostrarToast("Te enviamos un código al correo 📩");
    } catch (e) { mostrarToast(e.message); }
    finally { setOcupado(false); }
  }

  async function verificar() {
    if (codigo.trim().length < 6) { mostrarToast("El código tiene 6 dígitos"); return; }
    setOcupado(true);
    try {
      await verificarCodigo(email.trim(), codigo);
      mostrarToast("¡Dentro! 🎉");
    } catch (e) { mostrarToast(e.message); }
    finally { setOcupado(false); }
  }

  return (
    <div className={styles.tarjeta}>
      <p className={styles.titulo}>Inicia sesión 🔒</p>
      <p className={styles.texto}>
        Te enviamos un código al correo y tu sesión queda guardada. Tus entrenamientos y tus fotos
        se guardan en tu cuenta y solo tú los ves.
      </p>
      {fase === "email" ? (
        <>
          <label className={styles.etiqueta} htmlFor="nube-email">Tu correo</label>
          <input
            id="nube-email" className={styles.campo} type="email" inputMode="email" autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com"
            onKeyDown={(e) => e.key === "Enter" && enviar()}
          />
          <button className={styles.primario} onClick={enviar} disabled={ocupado}>
            {ocupado ? "Enviando…" : "Enviarme el código →"}
          </button>
        </>
      ) : (
        <>
          <label className={styles.etiqueta} htmlFor="nube-codigo">Código de 6 dígitos (enviado a {email})</label>
          <input
            id="nube-codigo" className={`${styles.campo} ${styles.codigo}`} type="text" inputMode="numeric"
            autoComplete="one-time-code" placeholder="123456" value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => e.key === "Enter" && verificar()}
          />
          <button className={styles.primario} onClick={verificar} disabled={ocupado}>
            {ocupado ? "Verificando…" : "Entrar"}
          </button>
          <button className={styles.enlace} onClick={() => { setFase("email"); setCodigo(""); }}>
            ← usar otro correo o pedir otro código
          </button>
        </>
      )}
    </div>
  );
}
