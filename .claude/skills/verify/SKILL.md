---
name: verify
description: Cómo construir, servir y manejar XIME Gym Tracker end-to-end con Playwright para verificar cambios en la app real.
---

# Verificar XIME Gym Tracker

## Build + servir

```powershell
npm run build            # dist/ + sw.js (workbox)
npm run preview          # sirve dist en http://localhost:4173 (correr en background)
```

## Manejar con Playwright

Playwright está instalado **global** (no en el repo). En un script `.mjs` suelto, importar por path:

```js
import { chromium } from 'file:///C:/Users/sarax/AppData/Roaming/npm/node_modules/playwright/index.mjs';
```

- Viewport móvil: `{ width: 390, height: 844 }` (la app es mobile-first).
- **Saltar onboarding**: `page.addInitScript(() => localStorage.setItem('gym_onboarded', 'true'))`.
- **Tema**: `gym_theme` se guarda **raw** (`'light'` / `'dark'`, SIN comillas JSON). Escribir
  `JSON.stringify('light')` deja la app sin clase de tema (todo transparente) — es un artefacto
  del test, no un bug.
- La vista "Hoy" muestra el día actual; para ver un ejercicio de otro día, clic en el chip de
  `DiaNav`: `page.locator('button.dia-btn', { hasText: 'MAR' })`.
- Tabs por nombre accesible: botones `Hoy`, `Historial`, `Progreso`, `Rutina`.
- El catálogo se abre con `Abrir catálogo de ejercicios` (Header) o `del catálogo` (editor);
  el buscador es `getByLabel('Buscar ejercicio')`.

## Flujos que vale la pena manejar

1. Editor → añadir ejercicio (manual o del catálogo) → guardar → registrar peso en "Hoy" →
   renombrar en el editor → confirmar que el historial se conserva (va por `exerciseKey`).
2. El estado guardado: `expandirEstado(localStorage.getItem('gym_tracker_state'))`, importando
   `src/utils/compactoV2.js` desde el script (en disco va comprimido).
3. Offline: `context.setOffline(true)` + reload — la app carga desde el SW (solo en build de
   producción/preview; el SW no corre en `npm run dev`).

## Gotchas

- El SW cachea agresivo: para probar cambios recién buildeados usar un context nuevo de
  Playwright (no reusar perfil).
- Verificar que `dist/sw.js` NO precachee `catalogo-ejercicios.v*.json` si se toca el workbox.
