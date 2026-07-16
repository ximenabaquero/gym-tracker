// Genera los datos del catálogo (v2) a partir del dataset
// https://github.com/hasaneyldrm/exercises-dataset (1.324 ejercicios):
//
//   public/catalogo-indice.v2.json   — lo que necesitan buscador/autocompletado
//                                      [{ id, name, nameEs?, bodyPart, target, equipment, mediaId }]
//   public/catalogo-detalles.v2.json — pasos e info secundaria, solo al abrir un detalle
//                                      { [id]: { pasos, secondaryMuscles } }
//
// Uso:
//   node scripts/build-catalogo.mjs               → descarga exercises.json del CDN (commit pineado)
//   node scripts/build-catalogo.mjs ruta/local.json → usa un archivo local
//
// Nombres en español: traductor por frases (nombres-es-tokens.json) con concordancia
// de género + overrides manuales (nombres-es-overrides.json). Solo emite `nameEs`
// cuando TODOS los tokens del nombre traducen (subset seguro); el resto queda en inglés.

import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

// Mismo commit que CDN_BASE en src/constants/catalogo.js
const DATASET_COMMIT = '7455efae41b330c265e7cd4b78dfa848e7ce5ebd'
const DATASET_URL = `https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@${DATASET_COMMIT}/data/exercises.json`

const __dirname = dirname(fileURLToPath(import.meta.url))
const publicDir = join(__dirname, '..', 'public')
const dicc = JSON.parse(readFileSync(join(__dirname, 'nombres-es-tokens.json'), 'utf-8'))
const overrides = JSON.parse(readFileSync(join(__dirname, 'nombres-es-overrides.json'), 'utf-8'))

// ---------- Traductor de nombres ----------

// Frases de cada categoría ordenadas por nº de palabras (matching más largo primero).
function frasesOrdenadas(mapa) {
  return Object.keys(mapa)
    .filter((k) => k !== '_comentario')
    .sort((a, b) => b.split(' ').length - a.split(' ').length)
}
const MOVIMIENTOS = frasesOrdenadas(dicc.movimientos)
const MODIFICADORES = frasesOrdenadas(dicc.modificadores)
const EQUIPO = frasesOrdenadas(dicc.equipo)

// Busca la frase más larga de `frases` presente como subsecuencia contigua de tokens.
function matchFrase(tokens, frases) {
  for (const frase of frases) {
    const fTokens = frase.split(' ')
    for (let i = 0; i + fTokens.length <= tokens.length; i++) {
      if (fTokens.every((t, j) => tokens[i + j] === t)) return { frase, i, len: fTokens.length }
    }
  }
  return null
}

function traducirNombre(nameOriginal) {
  let name = nameOriginal.toLowerCase().trim()

  // Overrides manuales primero
  if (overrides[name]) return overrides[name]

  // Sufijos que se conservan: versión ("v. 2") y modelo ("(male)"/"(female)")
  let sufijo = ''
  const mVersion = name.match(/\s+v\. ?(\d+)$/)
  if (mVersion) {
    sufijo = ` v. ${mVersion[1]}`
    name = name.slice(0, mVersion.index)
  }
  const mGenero = name.match(/\s*\((male|female)\)$/)
  if (mGenero) {
    sufijo = ` ${dicc.genero[`(${mGenero[1]})`]}` + sufijo
    name = name.slice(0, mGenero.index)
  }

  let tokens = name.split(/\s+/).filter(Boolean)

  // 1. Movimiento (obligatorio)
  const mov = matchFrase(tokens, MOVIMIENTOS)
  if (!mov) return null
  const [movES, genero] = dicc.movimientos[mov.frase]
  tokens.splice(mov.i, mov.len)

  // 2. El resto: modificadores y equipo, todos deben traducir
  const partesMod = []
  const partesEquipo = []
  while (tokens.length) {
    const eq = matchFrase(tokens, EQUIPO)
    const mod = matchFrase(tokens, MODIFICADORES)
    // preferir el match que empieza antes; a igualdad, el más largo
    let usar = null
    if (eq && (!mod || eq.i < mod.i || (eq.i === mod.i && eq.len >= mod.len))) usar = { ...eq, tipo: 'equipo' }
    else if (mod) usar = { ...mod, tipo: 'mod' }
    if (!usar || usar.i !== 0) return null // token desconocido al inicio → no traducir
    if (usar.tipo === 'equipo') {
      const t = dicc.equipo[usar.frase]
      if (t) partesEquipo.push(t)
    } else {
      const t = dicc.modificadores[usar.frase]
      partesMod.push(Array.isArray(t) ? (genero === 'f' ? t[1] : t[0]) : t)
    }
    tokens.splice(usar.i, usar.len)
  }

  const resultado = [movES, ...partesMod, ...partesEquipo].join(' ') + sufijo
  return resultado.charAt(0).toUpperCase() + resultado.slice(1)
}

// ---------- Carga y reducción ----------

let raw
if (process.argv[2]) {
  console.log(`Leyendo ${process.argv[2]}…`)
  raw = readFileSync(process.argv[2], 'utf-8')
} else {
  console.log(`Descargando ${DATASET_URL}…`)
  const res = await fetch(DATASET_URL)
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar el dataset`)
  raw = await res.text()
}

const ejercicios = JSON.parse(raw)
console.log(`${ejercicios.length} ejercicios en el dataset`)

let sinPatron = 0
let sinEspanol = 0
let conNameEs = 0

const indice = []
const detalles = {}

for (const e of ejercicios) {
  const item = {
    id: e.id,
    name: e.name,
    bodyPart: e.body_part,
    target: e.target,
    equipment: e.equipment,
    mediaId: e.media_id,
  }
  const nameEs = traducirNombre(e.name)
  if (nameEs) {
    item.nameEs = nameEs
    conNameEs++
  }
  // Si la media no sigue el patrón estándar, persistir las rutas explícitas.
  if (e.image !== `images/${e.id}-${e.media_id}.jpg` || e.gif_url !== `videos/${e.id}-${e.media_id}.gif`) {
    sinPatron++
    item.image = e.image
    item.gifUrl = e.gif_url
  }
  indice.push(item)

  const pasos = e.instruction_steps?.es || []
  if (!pasos.length) sinEspanol++
  detalles[e.id] = { pasos, secondaryMuscles: e.secondary_muscles || [] }
}

const indicePath = join(publicDir, 'catalogo-indice.v2.json')
const detallesPath = join(publicDir, 'catalogo-detalles.v2.json')
writeFileSync(indicePath, JSON.stringify(indice))
writeFileSync(detallesPath, JSON.stringify(detalles))

// El v1 (todo junto) ya no se usa
const v1 = join(publicDir, 'catalogo-ejercicios.v1.json')
if (existsSync(v1)) {
  unlinkSync(v1)
  console.log('✗ eliminado catalogo-ejercicios.v1.json (reemplazado por v2)')
}

const kb = (p) => Math.round(Buffer.byteLength(readFileSync(p)) / 1024)
console.log(`✓ ${indicePath} (${kb(indicePath)} KB, ${indice.length} ejercicios)`)
console.log(`✓ ${detallesPath} (${kb(detallesPath)} KB)`)
console.log(`  nombres en español: ${conNameEs}/${ejercicios.length} (${Math.round((conNameEs / ejercicios.length) * 100)}%)`)
console.log(`  media fuera de patrón: ${sinPatron} · sin instrucciones en español: ${sinEspanol}`)

// Muestra de traducciones para revisar calidad
console.log('\nMuestra de traducciones:')
indice.filter((i) => i.nameEs).slice(0, 25).forEach((i) => console.log(`  ${i.name}  →  ${i.nameEs}`))

// Tokens no cubiertos más frecuentes (insumo para iterar el diccionario)
const freq = {}
for (const e of ejercicios) {
  if (indice.find((i) => i.id === e.id)?.nameEs) continue
  e.name.toLowerCase().split(/[\s]+/).filter(Boolean).forEach((t) => (freq[t] = (freq[t] || 0) + 1))
}
const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 30)
console.log('\nTokens más frecuentes en nombres SIN traducir:')
console.log('  ' + top.map(([t, n]) => `${t}:${n}`).join(' '))
