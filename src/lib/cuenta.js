// Entrar y salir con un código de un solo uso enviado al correo (funciona en la PWA instalada,
// donde un enlace abriría el navegador). Lo usan Progreso y la bienvenida.
import { supabase } from "./supabase.js";
import { traducirError } from "../utils/fotosProgreso.js";

export async function enviarCodigo(email) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
  });
  if (error) throw new Error(traducirError(error.message));
}

export async function verificarCodigo(email, codigo) {
  const { error } = await supabase.auth.verifyOtp({ email, token: codigo.trim(), type: "email" });
  if (error) throw new Error(traducirError(error.message));
}

// Solo en este dispositivo. Por defecto Supabase cierra la sesión en TODOS, y el proyecto es
// compartido: salir de aquí la sacaría también de GridMind y de sus otros teléfonos.
export const cerrarSesion = () => supabase.auth.signOut({ scope: "local" });
