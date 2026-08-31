import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')
const publicDir = join(root, 'public')

const svgContent = readFileSync(join(publicDir, 'icon.svg'), 'utf-8')

const sizes = [
  { name: 'pwa-192x192.png', size: 192 },
  { name: 'pwa-512x512.png', size: 512 },
  { name: 'apple-touch-icon-180x180.png', size: 180 },
]

for (const { name, size } of sizes) {
  const resvg = new Resvg(svgContent, {
    fitTo: { mode: 'width', value: size },
  })
  const pngData = resvg.render()
  const pngBuffer = pngData.asPng()
  writeFileSync(join(publicDir, name), pngBuffer)
  console.log(`✓ Generated ${name} (${size}x${size})`)
}

// --- Icono maskable ---
// Android recorta el icono con su propia máscara (círculo, squircle…). Para eso hace
// falta un icono OPACO y con el contenido dentro de la "zona segura" (el 80% central):
// con fondo transparente, como estaba, queda una silueta oscura flotando dentro de otra
// forma. Por eso el maskable es un archivo aparte del icono normal, que sí puede
// llevar transparencia y aprovechar todo el lienzo.
const FONDO_MASKABLE = '#0a0a0f' // el mismo background_color del manifest
const ZONA_SEGURA = 0.8

const interior = svgContent.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
const margen = (512 * (1 - ZONA_SEGURA)) / 2
const svgMaskable = `<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="${FONDO_MASKABLE}"/>
  <g transform="translate(${margen} ${margen}) scale(${ZONA_SEGURA})">${interior}</g>
</svg>`

const maskable = new Resvg(svgMaskable, { fitTo: { mode: 'width', value: 512 } }).render().asPng()
writeFileSync(join(publicDir, 'maskable-icon-512x512.png'), maskable)
console.log('✓ Generated maskable-icon-512x512.png (512x512, fondo opaco + zona segura)')

console.log('\nDone! PNG icons are ready in public/')
