// Pide al navegador que NO borre los datos de esta app cuando le falte espacio.
//
// Todo el historial vive en localStorage: si el navegador "limpia" el sitio por falta
// de espacio, se pierde. Con almacenamiento persistente concedido, solo se borra si la
// persona lo hace a mano. No sustituye al respaldo: lo complementa.
//
// Silencioso a propósito: sin soporte, con la petición negada o con un error, la app
// sigue igual. Si ya está concedido no se vuelve a pedir (Firefox pregunta a la persona
// cada vez que se llama a persist()).
//
// Devuelve true/false (concedido o no) o null si el navegador no lo soporta o falló.
export async function pedirAlmacenamientoPersistente(storage = globalThis.navigator?.storage) {
  if (typeof storage?.persist !== "function" || typeof storage?.persisted !== "function") return null;
  try {
    if (await storage.persisted()) return true;
    return await storage.persist();
  } catch {
    return null;
  }
}
