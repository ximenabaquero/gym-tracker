// Lógica pura del catálogo de ejercicios: URLs de media, indexado, búsqueda con
// ranking y traducciones de labels.
import { CDN_BASE, GRUPOS_ES, EQUIPO_ES, MUSCULOS_ES, ALIAS_BUSQUEDA } from "../constants/catalogo.js";

// Minúsculas y sin acentos, para comparar búsquedas en español.
export function normalizar(s) {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

// La media sigue el patrón {id}-{mediaId}; el script del catálogo persiste
// `image`/`gifUrl` explícitos solo para las excepciones.
export function urlImagen(ej) {
  return ej.image ? `${CDN_BASE}/${ej.image}` : `${CDN_BASE}/images/${ej.id}-${ej.mediaId}.jpg`;
}

export function urlGif(ej) {
  return ej.gifUrl ? `${CDN_BASE}/${ej.gifUrl}` : `${CDN_BASE}/videos/${ej.id}-${ej.mediaId}.gif`;
}

// Nombre para mostrar: español si el dataset lo trae traducido.
export function nombreES(ej) {
  return ej.nameEs || ej.name;
}

export function musculoES(m) {
  return MUSCULOS_ES[m] || m;
}

export function equipoES(e) {
  return EQUIPO_ES[e] || e;
}

export function grupoES(g) {
  return GRUPOS_ES[g] || g;
}

const partirPalabras = (s) => s.split(/[^a-z0-9]+/).filter(Boolean);

// Precomputa los textos de búsqueda de cada ejercicio:
// _palabrasNombre (nombre ES + EN, para el ranking alto) y _palabrasResto
// (músculos/equipo/grupo traducidos, para matches de relleno).
export function indexarCatalogo(lista) {
  return lista.map((ej) => ({
    ...ej,
    _nombre: normalizar(nombreES(ej)),
    _primeraPalabra: partirPalabras(normalizar(nombreES(ej)))[0] || "",
    _palabrasNombre: partirPalabras(normalizar(`${ej.nameEs || ""} ${ej.name}`)),
    _palabrasResto: partirPalabras(
      normalizar(
        [
          ej.target,
          musculoES(ej.target),
          ej.equipment,
          equipoES(ej.equipment),
          grupoES(ej.bodyPart),
        ].join(" ")
      )
    ),
  }));
}

// Variantes de un token de búsqueda: tal cual + singularizado ("sentadillas" →
// "sentadilla", "extensiones" → "extension") + traducción de ALIAS_BUSQUEDA.
function variantesToken(token) {
  const v = new Set([token]);
  if (token.length >= 4 && token.endsWith("s")) v.add(token.slice(0, -1));
  if (token.length >= 5 && token.endsWith("es")) v.add(token.slice(0, -2));
  for (const t of [...v]) {
    const alias = ALIAS_BUSQUEDA[t];
    // Palabras cortas del alias ("up" de "pull-up") matchearían demasiado.
    if (alias) partirPalabras(normalizar(alias)).filter((p) => p.length >= 3).forEach((p) => v.add(p));
  }
  return [...v];
}

// Prepara la query: normaliza, aplica alias de frase completa ("peso muerto" →
// también "deadlift") y devuelve los tokens con sus variantes.
function prepararBusqueda(texto) {
  let q = normalizar(texto).trim();
  if (!q) return [];
  for (const [es, en] of Object.entries(ALIAS_BUSQUEDA)) {
    const esNorm = normalizar(es);
    if (esNorm.includes(" ") && q.includes(esNorm)) q += " " + normalizar(en);
  }
  return partirPalabras(q).map(variantesToken);
}

// Puntúa un ejercicio contra los tokens (cada token debe matchear en alguna
// variante): primera palabra del nombre (4) > prefijo de palabra del nombre (3)
// > contenido en el nombre (2) > músculos/equipo (1). Sin match → -1.
function puntuar(ej, tokens) {
  let score = 0;
  for (const variantes of tokens) {
    let s = 0;
    for (const v of variantes) {
      if (ej._primeraPalabra.startsWith(v)) { s = 4; break; }
      if (s < 3 && ej._palabrasNombre.some((p) => p.startsWith(v))) s = 3;
      else if (s < 2 && ej._nombre.includes(v)) s = 2;
      else if (s < 1 && ej._palabrasResto.some((p) => p.startsWith(v) || p.includes(v))) s = 1;
    }
    if (s === 0) return -1;
    score += s;
  }
  // A igualdad de match, los ejercicios con nombre en español (los comunes,
  // traducidos) van antes que las variantes exóticas en inglés.
  return score + (ej.nameEs ? 0.5 : 0);
}

export function filtrarCatalogo(lista, { texto = "", grupo = "", equipo = "" } = {}) {
  const tokens = prepararBusqueda(texto);
  const base = lista.filter((ej) => {
    if (grupo && ej.bodyPart !== grupo) return false;
    if (equipo && ej.equipment !== equipo) return false;
    return true;
  });
  if (!tokens.length) return base;
  return base
    .map((ej) => [puntuar(ej, tokens), ej])
    .filter(([s]) => s > 0)
    .sort(
      (a, b) =>
        b[0] - a[0] || // mejor puntaje
        a[1]._nombre.length - b[1]._nombre.length || // nombre más corto = variante más básica
        a[1]._nombre.localeCompare(b[1]._nombre)
    )
    .map(([, ej]) => ej);
}