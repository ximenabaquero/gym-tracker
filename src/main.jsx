import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'

// La caché de media del catálogo pasó a 'catalogo-media-v2' (ver vite.config.js): la
// anterior solo tiene respuestas opacas, que ya no sirven y ocupan cuota. Se borra una vez;
// si no existe, no hace nada.
if ('caches' in window) caches.delete('catalogo-media').catch(() => {})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
