import { useState, useEffect, useCallback, useRef } from "react";
import { supabase, BUCKET_PROGRESO } from "../lib/supabase.js";
import { comprimirImagen } from "../utils/imagen.js";
import {
  POSES, VIGENCIA_URLS, planificarFirmas, hayFirmasPorRenovar, traducirError,
} from "../utils/fotosProgreso.js";

export { POSES };

// Estado y acciones de la pestaña Progreso: sesión (código por correo, PWA-friendly)
// y fotos semanales en Supabase Storage (`{user_id}/{weekKey}_{pose}.jpg`, bucket privado).
// Las fotos de antes de haber poses (`{weekKey}.jpg`) se leen como "frente".
export function useProgreso() {
  const configurado = !!supabase;
  const [usuario, setUsuario] = useState(null);
  const [sesionLista, setSesionLista] = useState(!configurado);
  const [fotos, setFotos] = useState([]); // [{ semana, pose, archivo, url }] ordenadas asc
  const [listo, setListo] = useState(false); // ¿terminó bien al menos una carga?
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState(null); // texto, o null si la última carga fue bien
  const [subiendo, setSubiendo] = useState(false);
  const firmasRef = useRef(new Map()); // ruta → { url, version, firmadaEn }
  const cargaRef = useRef(0); // id de la carga más reciente: una respuesta vieja no pisa a una nueva
  const errorRef = useRef(false);

  // La carga depende del ID, no del objeto `usuario`: Supabase entrega un objeto nuevo en
  // cada renovación del token (~1 h) y eso volvía a listar y descargar toda la galería.
  const uid = usuario?.id ?? null;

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

  // Nunca lanza: un fallo queda en `errorCarga` y las fotos ya cargadas se conservan.
  // Antes el error se descartaba y, sin conexión, la pestaña decía "Aún no hay fotos":
  // parecía que se habían perdido todas.
  const cargarFotos = useCallback(async () => {
    const id = ++cargaRef.current;
    if (!configurado || !uid) {
      firmasRef.current.clear();
      errorRef.current = false;
      setFotos([]); setListo(false); setErrorCarga(null);
      return;
    }
    setCargando(true);
    try {
      const { data: archivos, error } = await supabase.storage
        .from(BUCKET_PROGRESO)
        .list(uid, { limit: 500, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;

      const cache = firmasRef.current;
      const { fotos: base, porFirmar } = planificarFirmas(archivos, cache, `${uid}/`, Date.now());

      if (porFirmar.length) {
        const { data: firmadas, error: e2 } = await supabase.storage
          .from(BUCKET_PROGRESO)
          .createSignedUrls(porFirmar, VIGENCIA_URLS);
        if (e2) throw e2;
        const firmadaEn = Date.now();
        const versiones = new Map(base.map((f) => [f.ruta, f.version]));
        const porRuta = new Map((firmadas || []).map((d, i) => [d.path ?? porFirmar[i], d.signedUrl]));
        for (const ruta of porFirmar) {
          const url = porRuta.get(ruta);
          if (url) cache.set(ruta, { url, version: versiones.get(ruta), firmadaEn });
          else cache.delete(ruta);
        }
      }
      // Fuera de la caché lo que ya no está en el bucket (borrado desde otro dispositivo).
      const vivas = new Set(base.map((f) => f.ruta));
      for (const ruta of cache.keys()) if (!vivas.has(ruta)) cache.delete(ruta);

      if (id !== cargaRef.current) return;
      errorRef.current = false;
      setFotos(base
        .map(({ semana, pose, archivo, ruta }) => ({ semana, pose, archivo, url: cache.get(ruta)?.url ?? null }))
        .filter((f) => f.url));
      setListo(true);
      setErrorCarga(null);
    } catch (e) {
      if (id !== cargaRef.current) return;
      errorRef.current = true;
      setErrorCarga(traducirError(e?.message));
    } finally {
      if (id === cargaRef.current) setCargando(false);
    }
  }, [configurado, uid]);

  // La primera carga sí arranca con un setCargando(true) síncrono: es el precio de
  // tener un indicador de carga honesto, y son unos pocos renders extra al abrir la
  // pestaña (no en el camino caliente del entrenamiento).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { cargarFotos(); }, [cargarFotos]);

  // Las URLs firmadas CADUCAN. Sin renovarlas, dejar la pestaña abierta más de una
  // hora —o volver a ella al día siguiente— mostraba la galería con las fotos rotas.
  // Se renuevan a mitad de vida (solo las que la alcanzaron) mientras la app está a la
  // vista o al volver a primer plano. Al volver también se reintenta una carga fallida.
  useEffect(() => {
    if (!configurado || !uid) return;
    const refrescar = () => {
      if (document.visibilityState !== "visible") return;
      if (errorRef.current || hayFirmasPorRenovar(firmasRef.current, Date.now())) cargarFotos();
    };
    const intervalo = setInterval(refrescar, 60 * 1000);
    document.addEventListener("visibilitychange", refrescar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, [configurado, uid, cargarFotos]);

  // --- Auth por código de un solo uso enviado al correo ---
  async function enviarCodigo(email) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    });
    if (error) throw new Error(traducirError(error.message));
  }

  async function verificarCodigo(email, codigo) {
    const { error } = await supabase.auth.verifyOtp({ email, token: codigo.trim(), type: "email" });
    if (error) throw new Error(traducirError(error.message));
  }

  const salir = () => supabase.auth.signOut();

  // --- Fotos ---
  async function subirFoto(file, weekKey, pose) {
    setSubiendo(true);
    try {
      const blob = await comprimirImagen(file);
      const { error } = await supabase.storage
        .from(BUCKET_PROGRESO)
        .upload(`${uid}/${weekKey}_${pose}.jpg`, blob, { contentType: "image/jpeg", upsert: true });
      if (error) throw new Error(traducirError(error.message));
      // La nueva de frente sustituye a la antigua sin pose, si la había.
      if (pose === "frente") {
        await supabase.storage.from(BUCKET_PROGRESO).remove([`${uid}/${weekKey}.jpg`]);
      }
      // La subida ya está hecha: si recargar la lista falla, lo dice `errorCarga`
      // (cargarFotos no lanza), no un toast de "no se pudo subir".
      await cargarFotos();
    } finally {
      setSubiendo(false);
    }
  }

  async function borrarFoto(archivo) {
    const { error } = await supabase.storage
      .from(BUCKET_PROGRESO)
      .remove([`${uid}/${archivo}`]);
    if (error) throw new Error(traducirError(error.message));
    await cargarFotos();
  }

  return {
    configurado, usuario, sesionLista,
    enviarCodigo, verificarCodigo, salir,
    fotos, listo, cargando, errorCarga, reintentar: cargarFotos,
    subiendo, subirFoto, borrarFoto,
  };
}
