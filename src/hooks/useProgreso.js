import { useState, useEffect, useCallback } from "react";
import { supabase, BUCKET_PROGRESO } from "../lib/supabase.js";
import { comprimirImagen } from "../utils/imagen.js";

// Estado y acciones de la pestaña Progreso: sesión (código por correo, PWA-friendly)
// y fotos semanales en Supabase Storage (`{user_id}/{weekKey}.jpg`, bucket privado).
export function useProgreso() {
  const configurado = !!supabase;
  const [usuario, setUsuario] = useState(null);
  const [sesionLista, setSesionLista] = useState(!configurado);
  const [fotos, setFotos] = useState([]); // [{ semana, url }] ordenadas asc
  const [cargando, setCargando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);

  // Mantener la sesión (persiste en localStorage del propio supabase-js).
  useEffect(() => {
    if (!configurado) return;
    supabase.auth.getSession().then(({ data }) => {
      setUsuario(data.session?.user ?? null);
      setSesionLista(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => {
      setUsuario(session?.user ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, [configurado]);

  const cargarFotos = useCallback(async () => {
    if (!configurado || !usuario) { setFotos([]); return; }
    setCargando(true);
    try {
      const { data: archivos, error } = await supabase.storage
        .from(BUCKET_PROGRESO)
        .list(usuario.id, { limit: 500, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      const jpgs = (archivos || []).filter((a) => a.name.endsWith(".jpg"));
      if (!jpgs.length) { setFotos([]); return; }
      const rutas = jpgs.map((a) => `${usuario.id}/${a.name}`);
      const { data: firmadas, error: e2 } = await supabase.storage
        .from(BUCKET_PROGRESO)
        .createSignedUrls(rutas, 60 * 60); // 1h
      if (e2) throw e2;
      setFotos(jpgs.map((a, i) => ({
        semana: a.name.replace(".jpg", ""),
        url: firmadas[i]?.signedUrl || null,
      })).filter((f) => f.url));
    } finally {
      setCargando(false);
    }
  }, [configurado, usuario]);

  useEffect(() => { cargarFotos().catch(() => {}); }, [cargarFotos]);

  // --- Auth por código de un solo uso enviado al correo ---
  async function enviarCodigo(email) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    });
    if (error) throw new Error(traducir(error.message));
  }

  async function verificarCodigo(email, codigo) {
    const { error } = await supabase.auth.verifyOtp({ email, token: codigo.trim(), type: "email" });
    if (error) throw new Error(traducir(error.message));
  }

  const salir = () => supabase.auth.signOut();

  // --- Fotos ---
  async function subirFoto(file, weekKey) {
    setSubiendo(true);
    try {
      const blob = await comprimirImagen(file);
      const { error } = await supabase.storage
        .from(BUCKET_PROGRESO)
        .upload(`${usuario.id}/${weekKey}.jpg`, blob, { contentType: "image/jpeg", upsert: true });
      if (error) throw new Error(traducir(error.message));
      await cargarFotos();
    } finally {
      setSubiendo(false);
    }
  }

  async function borrarFoto(weekKey) {
    const { error } = await supabase.storage
      .from(BUCKET_PROGRESO)
      .remove([`${usuario.id}/${weekKey}.jpg`]);
    if (error) throw new Error(traducir(error.message));
    await cargarFotos();
  }

  return {
    configurado, usuario, sesionLista,
    enviarCodigo, verificarCodigo, salir,
    fotos, cargando, subiendo, subirFoto, borrarFoto,
  };
}

// Mensajes de error de Supabase más comunes, en español.
function traducir(msg = "") {
  const m = msg.toLowerCase();
  if (m.includes("rate limit")) return "Demasiados intentos, espera un minuto e inténtalo de nuevo";
  if (m.includes("expired") || m.includes("invalid") && m.includes("otp")) return "Código incorrecto o vencido, pide uno nuevo";
  if (m.includes("invalid email")) return "Ese correo no parece válido";
  if (m.includes("not found") && m.includes("bucket")) return "Falta crear el bucket 'progreso' en Supabase";
  if (m.includes("row-level security") || m.includes("policy")) return "Faltan las políticas de acceso del bucket (RLS)";
  return msg || "Algo salió mal, inténtalo de nuevo";
}
