# XIME Gym Tracker

PWA en React + Vite para trackear entrenamientos de gimnasio semana a semana.
Todo el estado vive en el navegador (`localStorage`), no hay backend. UI en **español**,
diseño **mobile-first** (se instala como app), con tema claro/oscuro.

## Comandos
- `npm run dev` — servidor de desarrollo (Vite).
- `npm run build` — build de producción (incluye PWA/service worker).
- `npm run preview` — sirve el build.
- `npm run build-catalogo` — regenera `public/catalogo-indice.v2.json` y `catalogo-detalles.v2.json` desde el dataset.
- `npm test` — tests unitarios (Vitest; hoy cubren `utils/catalogo.js`).

## Arquitectura (`src/`)

La app estaba en un solo archivo y se componentizó. Dónde vive cada cosa:

- **`App.jsx`** — monta `GymProvider` y elige la vista según `vista` (`tracker` | `historial` | `progreso` | `editor`). La vista `progreso` se carga con `lazy()` (supabase-js va en chunk aparte).
- **`context/GymContext.jsx`** — estado global + toda la lógica de negocio. Los componentes
  consumen `useGym()` en vez de recibir props. Aquí están: `rutina`, `registros`, `semana`,
  `diaActivo`, pesos/series/notas, timer, toast, streak y las acciones (`toggleSerie`,
  `guardarRutina`, `compartir`, etc.).
- **`constants/`** — `rutina.js` (RUTINA_DEFAULT, DIAS, COLORES_PRESET) y `layout.js` (TABBAR_H).
- **`utils/`** — lógica **pura** y testeable, sin React:
  - `fecha.js` — semana actual (empieza lunes), días, semanas anteriores.
  - `registros.js` — claves de `registros`, progreso, 1RM (Epley), volumen, streak.
  - `resumen.js` — texto del resumen semanal + compartir.
- **`hooks/`** — `useLocalStorage`, `useTimer` (descanso), `useToast`, `useCatalogo` (catálogo de ejercicios, cache en memoria).
- **`components/`**
  - `layout/` — `Header`, `TabBar`, `Toast`, `TimerPanel`.
  - `tracker/` — vista "Hoy": `TrackerView` → `DiaNav`, `DiaHeader`, `CelebracionDia`,
    `EjercicioCard` → `SerieRow`, `NotasDia`, `ResumenSemanal`.
  - `historial/` — `HistorialView` + `Sparkline`.
  - `progreso/` — `ProgresoView` (fotos de progreso semanales en Supabase) + `Comparador`.
  - `editor/` — `RutinaEditor` → `DiaSelector`, `EjercicioEditForm`.
  - `catalogo/` — `CatalogoModal` (buscador/explorador de ejercicios) y `EjercicioDetalle`
    (GIF + instrucciones). Se cargan con `lazy()`; se renderizan por portal a `#app-root`.

## Estilos
- **`styles/theme.css`** — variables de tema (`.theme-dark` / `.theme-light`), keyframes y
  clases globales reutilizables (`.serie-circle`, `.ejercicio-card`, `.peso-input`, `.icon-btn`,
  `.chip-btn`, etc.). Se importa una vez en `App.jsx`.
- **`*.module.css`** junto a algunos componentes (`Header`, `TabBar`, `TimerPanel`, `Toast`)
  para su layout estático.
- Los estilos **derivados de datos** (color del día, ancho de barra de progreso, sombras con
  color) se quedan **inline** porque dependen del estado.

## Modelo de datos (`localStorage`)

Esquema **versionado** (`gym_schema_version`); las migraciones corren en cadena al arrancar
(`utils/migraciones.js`, invocado desde `main.jsx`). Ver el detalle en el [README](README.md).

- `gym_rutina` — objeto por día `{ label, color, ejercicios: [{ id, nombre, series, reps, catalogoId? }] }`.
  `id` (`ej_…`) es **estable** (no se pierde el historial al renombrar/mover). `catalogoId`
  (opcional) vincula el ejercicio al catálogo para ver su GIF/instrucciones.
- `gym_registros` — mapa plano, **por id inmutable** (fuente de verdad del entrenamiento):
  - `${semana}_${ejId}_${serie}_check` → `true`
  - `${semana}_${ejId}_${serie}_peso`  → string (kg)
  - `${semana}_${dia}_nota` → string  (las notas siguen siendo por día)
  - `semana` es la clave del lunes en ISO (`YYYY-MM-DD`), calendario **local**.
- `gym_data_v3` — **modelo de sesiones** `{ sesiones, series }` (`utils/sesiones.js`). En la Fase 1
  es una **vista derivada** de `(rutina, registros)`: `GymContext` la re-materializa y persiste en
  cada carga; el tracker sigue escribiendo en `gym_registros`. Fase 2 invertirá esto.
- `gym_theme` (`"dark"`|`"light"`), `gym_timer_auto` y `gym_sonido` (`true`/`false`), `gym_onboarded`,
  `gym_nombre`.
- Respaldos: `gym_backup_v1`, `gym_backup_v2`, `gym_backup_pre_import`, `gym_migracion_error`.

Usa siempre `claveRegistro(semana, ejId, serie, tipo)` / `claveNota(semana, dia)` de
`utils/registros.js` para no romper el formato de las claves.

## Fotos de progreso (Supabase)

La pestaña **Progreso** guarda una foto por semana en Supabase Storage. Es la única parte con
"backend"; todo lo demás sigue en `localStorage`. Piezas: `lib/supabase.js` (cliente; `null` si no
hay config), `hooks/useProgreso.js` (sesión OTP por correo + fotos con signed URLs),
`utils/imagen.js` (compresión canvas antes de subir).

- **Config**: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en `.env.local` (ver `.env.example`)
  y en Vercel. Sin config, la pestaña muestra la guía y el resto de la app no se ve afectada.
- **Modelo**: bucket privado `progreso`, archivos `{user_id}/{weekKey}.jpg` (lunes ISO, igual que
  `gym_registros`). Sin tabla de BD; la lista sale de `storage.list()`.
- **Setup del proyecto Supabase** (una vez): Auth → Email ON y añadir `{{ .Token }}` a la plantilla
  "Magic Link" (para el código de 6 dígitos); Storage → bucket privado `progreso`; y estas políticas:

  ```sql
  create policy "progreso select propio" on storage.objects for select to authenticated
    using (bucket_id = 'progreso' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy "progreso insert propio" on storage.objects for insert to authenticated
    with check (bucket_id = 'progreso' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy "progreso update propio" on storage.objects for update to authenticated
    using (bucket_id = 'progreso' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy "progreso delete propio" on storage.objects for delete to authenticated
    using (bucket_id = 'progreso' and (storage.foldername(name))[1] = auth.uid()::text);
  ```

## Catálogo de ejercicios

Banco de 1.324 ejercicios del dataset [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)
(datos MIT; media © Gym Visual, servida desde CDN, **no** redistribuida en este repo). Usos:
elegir ejercicios en el editor ("🔍 del catálogo" o **autocompletado** al escribir el nombre),
vincular/desvincular un ejercicio existente (🔗/📖 en el editor), detalle con GIF + pasos en
español desde "Hoy" (botón ⓘ, solo si el ejercicio tiene `catalogoId`), y explorador desde el
icono 📖 del Header. `RUTINA_DEFAULT` y las `PLANTILLAS` de onboarding ya vienen vinculadas.

- **Datos** (generados con `npm run build-catalogo`, commiteados, cargados con `fetch()` bajo
  demanda — **no** importarlos como módulo, entrarían al precache del SW):
  - `public/catalogo-indice.v2.json` (~200 KB) — id, nombres (EN + `nameEs` si existe), músculo,
    equipo, mediaId. Lo cargan buscador/autocompletado (`useCatalogo`).
  - `public/catalogo-detalles.v2.json` (~770 KB) — pasos en español + músculos secundarios por id.
    Solo se descarga al abrir un detalle (`useDetalleCatalogo`).
  - Si el dataset cambia: regenerar, subir versión (`.v3`) y actualizar las URLs en constants.
- **Nombres en español**: ~510 ejercicios traen `nameEs`, generado por el traductor por frases de
  `scripts/build-catalogo.mjs` (diccionario `scripts/nombres-es-tokens.json` con concordancia de
  género + overrides `scripts/nombres-es-overrides.json`). Solo se emite si el 100% de los tokens
  traduce; el script imprime cobertura y tokens faltantes para iterar. La UI muestra `nameEs || name`
  (`nombreES()`); al seleccionar se copia ese nombre y sigue siendo renombrable (la migración de
  historial va por `id`, y `catalogoId` se conserva).
- **Búsqueda**: `filtrarCatalogo` puntúa y ordena (primera palabra > prefijo de palabra del nombre >
  contenido en el nombre > músculo/equipo; bonus a ejercicios con `nameEs`), tolera plurales y
  acentos, y expande `ALIAS_BUSQUEDA` es→en por token. Tests en `src/utils/catalogo.test.js`.
- **Media**: GIFs/JPGs desde jsDelivr con **commit pineado** (`CDN_BASE` en `constants/catalogo.js`,
  mismo hash en el script). No cambiar a `@main`: rompería los `mediaId` guardados.
- **Piezas**: `constants/catalogo.js` (URLs, CDN, traducciones `GRUPOS_ES`/`EQUIPO_ES`/`MUSCULOS_ES`,
  `ALIAS_BUSQUEDA`), `utils/catalogo.js` (puro: normalizar, URLs, indexar, rankear),
  `hooks/useCatalogo.js` (caches a nivel de módulo, un fetch por archivo y sesión).
- **Offline**: `runtimeCaching` en `vite.config.js` — JSONs `StaleWhileRevalidate` (patrón
  `catalogo-*.v*.json`), media `CacheFirst` (150 entradas máx). Fuera del precache a propósito.

## Convenciones
- La UI se escribe en español.
- No cambiar el formato de las claves de `localStorage` sin una migración (hay datos reales).
- Lógica pura → `utils/`; efectos → `hooks/`; estado compartido → `GymContext`.
- Mantener el look actual salvo que se pida un rediseño explícito.
