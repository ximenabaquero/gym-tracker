import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { correrMigraciones } from './utils/migraciones.js'
import { pedirAlmacenamientoPersistente } from './utils/almacenamientoPersistente.js'
import App from './App.jsx'

// Migraciones de esquema de localStorage: síncronas y ANTES de renderizar,
// porque los initializers de useLocalStorage leen en el primer render.
correrMigraciones()

// La caché de media del catálogo pasó a 'catalogo-media-v2' (ver vite.config.js): la
// anterior solo tiene respuestas opacas, que ya no sirven y ocupan cuota. Se borra una vez;
// si no existe, no hace nada.
if ('caches' in window) caches.delete('catalogo-media').catch(() => {})

// Que el navegador no borre el historial (localStorage) cuando le falte espacio.
// En segundo plano y silencioso: no bloquea el arranque ni falla sin soporte.
pedirAlmacenamientoPersistente()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
