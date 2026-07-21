import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { correrMigraciones } from './utils/migraciones.js'
import App from './App.jsx'

// Migraciones de esquema de localStorage: síncronas y ANTES de renderizar,
// porque los initializers de useLocalStorage leen en el primer render.
correrMigraciones()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
