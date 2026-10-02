import { useState, useEffect, useCallback, useRef } from "react";
import { supabase, BUCKET_PROGRESO } from "../lib/supabase.js";
import { comprimirImagen } from "../utils/imagen.js";

// Cuánto valen las URLs firmadas y cada cuánto se renuevan (a la mitad de su vida).
const VIGENCIA_URLS = 60 * 60; // segundos
const REFRESCO_URLS = (VIGENCIA_URLS / 2) * 1000; // ms

// Estado y acciones de la pestaña Progreso: sesión (código por correo, PWA-friendly)
// y fotos semanales en Supabase Storage (`{user_id}/{weekKey}_{pose}.jpg`, bucket privado).
// Las fotos de antes de haber poses (`{weekKey}.jpg`) se leen como "frente".
export const POSES = [
  { id: "frente", label: "Frente" },
  { id: "perfil", label: "Perfil" },
  { id: "espalda", label: "Espalda" },
];

function leerNombre(nombre) {
  const m = nombre.match(/^(\d{4}-\d{2}-\d{2})(?:_(\w+))?\.jpg$/);
  return m && { semana: m[1], pose: m[2] || "frente" };
}

export function useProgreso() {
  const configurado = !!supabase;
  const [usuario, setUsuario] = useState(null);
  const [sesionLista, setSesionLista] = useState(!configurado);
  const [fotos, setFotos] = useState([]); // [{ semana, url }] ordenadas asc
  const [cargando, setCargando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const firmadasEnRef = useRef(0); // cuándo se firmaron las URLs actuales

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
      const jpgs = (archivos || []).filter((a) => leerNombre(a.name));
      if (!jpgs.length) { firmadasEnRef.current = Date.now(); setFotos([]); return; }
      const rutas = jpgs.map((a) => `${usuario.id}/${a.name}`);
      const { data: firmadas, error: e2 } = await supabase.storage
        .from(BUCKET_PROGRESO)
        .createSignedUrls(rutas, VIGENCIA_URLS);
      if (e2) throw e2;
      firmadasEnRef.current = Date.now();
      setFotos(jpgs.map((a, i) => ({
        ...leerNombre(a.name),
        archivo: a.name,
        url: firmadas[i]?.signedUrl || null,
      })).filter((f) => f.url));
    } finally {
      setCargando(false);
    }
  }, [configurado, usuario]);

  // La primera carga sí arranca con un setCargando(true) síncrono: es el precio de
  // tener un indicador de carga honesto, y son unos pocos renders extra al abrir la
  // pestaña (no en el camino caliente del entrenamiento).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { cargarFotos().catch(() => {}); }, [cargarFotos]);

  // Las URLs firmadas CADUCAN. Sin renovarlas, dejar la pestaña abierta más de una
  // hora —o volver a ella al día siguiente— mostraba la galería con las fotos rotas.
  // Se renuevan a mitad de vida, al volver a primer plano o mientras la app está a la
  // vista (si está en segundo plano no hace falta: al volver se comprueba).
  useEffect(() => {
    if (!configurado || !usuario) return;
    const tocaRefrescar = () =>
      document.visibilityState === "visible" && Date.now() - firmadasEnRef.current > REFRESCO_URLS;
    const refrescar = () => { if (tocaRefrescar()) cargarFotos().catch(() => {}); };
    const id = setInterval(refrescar, 60 * 1000);
    document.addEventListener("visibilitychange", refrescar);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, [configurado, usuario, cargarFotos]);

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
  async function subirFoto(file, weekKey, pose) {
    setSubiendo(true);
    try {
      const blob = await comprimirImagen(file);
      const { error } = await supabase.storage
        .from(BUCKET_PROGRESO)
        .upload(`${usuario.id}/${weekKey}_${pose}.jpg`, blob, { contentType: "image/jpeg", upsert: true });
      if (error) throw new Error(traducir(error.message));
      // La nueva de frente sustituye a la antigua sin pose, si la había.
      if (pose === "frente") {
        await supabase.storage.from(BUCKET_PROGRESO).remove([`${usuario.id}/${weekKey}.jpg`]);
      }
      await cargarFotos();
    } finally {
      setSubiendo(false);
    }
  }

  async function borrarFoto(archivo) {
    const { error } = await supabase.storage
      .from(BUCKET_PROGRESO)
      .remove([`${usuario.id}/${archivo}`]);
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
