// Peticiones a Supabase con límite de tiempo, clasificación de errores y reintentos.
//
// Nada de src/services/sync/ lanza por un fallo de red o del servidor: devuelve
// { ok, reason, error }. `reason` puede ser:
//   "offline" | "network" | "timeout" | "server"  → pasajero, reintentar más tarde
//   "no-client" | "no-user" | "no-state"          → falta algo para poder sincronizar
//   "auth"        → la sesión caducó, hay que volver a entrar
//   "permission"  → el servidor no deja escribir (RLS o permisos de la tabla)
//   "setup"       → falta aplicar supabase/migrations/ en el proyecto
//   "rejected"    → otro rechazo del servidor (ver `error`)

export const POR_DEFECTO = {
  batchSize: 200,     // filas por upsert
  pageSize: 1000,     // filas por página al descargar (Supabase puede dar menos)
  timeoutMs: 15_000,  // por petición
  retries: 2,         // reintentos por petición, además del primer intento
  retryDelayMs: 800,  // se duplica en cada reintento
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  isOnline: () => globalThis.navigator?.onLine !== false,
};

const PASAJEROS = new Set(["network", "timeout", "server"]);

function clasificar({ error, status, timeout }) {
  if (timeout) return "timeout";
  const code = String(error.code ?? "");
  if (/^2[23]/.test(code)) return "row"; // dato inválido o clave foránea: culpa de una fila
  if (/^40/.test(code) && code.length === 5) return "server"; // interbloqueo entre transacciones
  if (status === 401 || code.startsWith("PGRST30")) return "auth";
  if (status === 403 || code === "42501") return "permission";
  if (status === 404 || code === "42P01" || code.startsWith("PGRST20")) return "setup";
  if (!status) return "network";
  if (status === 408 || status === 429 || status >= 500) return "server";
  return "rejected";
}

async function pedir(crearConsulta, { timeoutMs }) {
  const control = new AbortController();
  let reloj;
  const limite = new Promise((resolve) => {
    reloj = setTimeout(() => {
      resolve({ error: { message: `Sin respuesta en ${timeoutMs} ms` }, timeout: true });
      control.abort();
    }, timeoutMs);
  });
  try {
    let consulta = crearConsulta().abortSignal(control.signal);
    // supabase-js reintenta los GET por su cuenta: sumado a lo de aquí, serían 4 × 3.
    if (consulta.retry) consulta = consulta.retry(false);
    return await Promise.race([consulta, limite]);
  } catch (error) {
    return { error, status: 0 };
  } finally {
    clearTimeout(reloj);
  }
}

// Repetir una petición es seguro: el upsert va por id y el servidor ignora lo idéntico, así
// que da igual que la anterior llegara a aplicarse y solo se perdiera la respuesta.
export async function conReintentos(crearConsulta, opts) {
  for (let intento = 0; ; intento++) {
    const r = await pedir(crearConsulta, opts);
    if (!r.error) return { data: r.data, error: null, reason: null };
    const reason = clasificar(r);
    if (!PASAJEROS.has(reason) || intento >= opts.retries) return { error: r.error, reason };
    await opts.sleep(opts.retryDelayMs * 2 ** intento);
  }
}

export function impedimento(client, userId, opts) {
  if (!client) return "no-client";
  if (!userId) return "no-user";
  return opts.isOnline() ? null : "offline";
}
