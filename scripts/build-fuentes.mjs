// Descarga DM Sans y Space Mono de Google Fonts y las deja AUTO-HOSPEDADAS en
// `public/fonts/`, generando `src/styles/fuentes.css`.
//
// Por qué no un @import a fonts.googleapis.com:
//   · offline la PWA se quedaba SIN las fuentes (no están en el precache y no hay
//     regla de runtimeCaching para fonts.gstatic.com) — justo en el gimnasio, que
//     es donde peor anda la señal;
//   · un @import dentro del CSS es una cascada bloqueante: el navegador tiene que
//     bajar y parsear nuestro CSS ANTES de empezar siquiera a pedir la fuente.
//
// Ambas familias son SIL Open Font License, así que redistribuirlas está permitido.
// Solo se guardan los subconjuntos latin y latin-ext (la UI está en español).
//
// Uso: npm run build-fuentes

import { mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dirFuentes = join(root, "public", "fonts");

const CSS_URL =
  "https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,300;0,500;0,700;1,300&family=Space+Mono:wght@700&display=swap";
// Con UA de navegador moderno Google devuelve woff2 (con el UA por defecto daría ttf).
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const SUBSETS = ["latin", "latin-ext"];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const css = await fetch(CSS_URL, { headers: { "User-Agent": UA } }).then((r) => {
  if (!r.ok) throw new Error(`Google Fonts respondió ${r.status}`);
  return r.text();
});

// Cada @font-face viene precedido de un comentario con su subconjunto: /* latin */
const bloques = [];
const re = /\/\* ([a-z-]+) \*\/\s*(@font-face \{[^}]*\})/g;
let m;
while ((m = re.exec(css))) bloques.push({ subset: m[1], bloque: m[2] });

const usados = bloques.filter((b) => SUBSETS.includes(b.subset));
if (!usados.length) throw new Error("No se reconoció ningún @font-face en la respuesta de Google Fonts");

// DM Sans es una fuente VARIABLE: los pesos 300/500/700 apuntan al MISMO archivo.
// Por eso el nombre se decide por (familia, estilo, subconjunto), no por peso, y
// se deduplica por URL — si no, se descargarían tres copias del mismo woff2.
const archivoPorUrl = new Map();
for (const { subset, bloque } of usados) {
  const url = /url\((https:[^)]+)\)/.exec(bloque)[1];
  if (archivoPorUrl.has(url)) continue;
  const familia = /font-family: '([^']+)'/.exec(bloque)[1];
  const estilo = /font-style: ([^;]+);/.exec(bloque)[1].trim();
  const sufijo = estilo === "italic" ? "-italic" : "";
  archivoPorUrl.set(url, `${slug(familia)}-${subset}${sufijo}.woff2`);
}

mkdirSync(dirFuentes, { recursive: true });
let total = 0;
for (const [url, archivo] of archivoPorUrl) {
  const buf = Buffer.from(await fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${archivo}: HTTP ${r.status}`);
    return r.arrayBuffer();
  }));
  writeFileSync(join(dirFuentes, archivo), buf);
  total += buf.length;
  console.log(`✓ ${archivo} (${(buf.length / 1024).toFixed(1)} KB)`);
}

const salida = usados
  .map(({ subset, bloque }) => {
    const url = /url\((https:[^)]+)\)/.exec(bloque)[1];
    const familia = /font-family: '([^']+)'/.exec(bloque)[1];
    const peso = /font-weight: ([^;]+);/.exec(bloque)[1].trim();
    const estilo = /font-style: ([^;]+);/.exec(bloque)[1].trim();
    return (
      `/* ${familia} · ${peso} · ${estilo} · ${subset} */\n` +
      bloque.replace(/url\(https:[^)]+\)/, `url("/fonts/${archivoPorUrl.get(url)}")`)
    );
  })
  .join("\n\n");

writeFileSync(
  join(root, "src", "styles", "fuentes.css"),
  "/* GENERADO por scripts/build-fuentes.mjs — no editar a mano.\n" +
    "   Fuentes auto-hospedadas en public/fonts (SIL Open Font License).\n" +
    "   Regenerar con: npm run build-fuentes */\n\n" +
    salida +
    "\n"
);

console.log(`\n${archivoPorUrl.size} archivos · ${(total / 1024).toFixed(1)} KB en total`);
console.log("→ public/fonts/ y src/styles/fuentes.css actualizados");
