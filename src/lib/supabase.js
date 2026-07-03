// Cliente de Supabase para las fotos de progreso.
// Si las env vars no están configuradas, exporta null y la pestaña Progreso
// muestra la guía de configuración (el resto de la app no depende de esto).
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && anonKey ? createClient(url, anonKey) : null;

export const BUCKET_PROGRESO = "progreso";
