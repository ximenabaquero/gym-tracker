# XIME Gym Tracker

PWA en React + Vite para trackear entrenamientos de gimnasio semana a semana.
Todo el estado vive en el navegador (`localStorage`), no hay backend. UI en **español**,
diseño **mobile-first** (se instala como app), con tema claro/oscuro.

## Comandos
- `npm run dev` — servidor de desarrollo (Vite).
- `npm run build` — build de producción (incluye PWA/service worker).
- `npm run preview` — sirve el build.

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
- **`hooks/`** — `useLocalStorage`, `useTimer` (descanso), `useToast`.
- **`components/`**
  - `layout/` — `Header`, `TabBar`, `Toast`, `TimerPanel`.
  - `tracker/` — vista "Hoy": `TrackerView` → `DiaNav`, `DiaHeader`, `CelebracionDia`,
    `EjercicioCard` → `SerieRow`, `NotasDia`, `ResumenSemanal`.
  - `historial/` — `HistorialView` + `Sparkline`.
  - `progreso/` — `ProgresoView` (fotos de progreso semanales en Supabase) + `Comparador`.
  - `editor/` — `RutinaEditor` → `DiaSelector`, `EjercicioEditForm`.

## Estilos
- **`styles/theme.css`** — variables de tema (`.theme-dark` / `.theme-light`), keyframes y
  clases globales reutilizables (`.serie-circle`, `.ejercicio-card`, `.peso-input`, `.icon-btn`,
  `.chip-btn`, etc.). Se importa una vez en `App.jsx`.
- **`*.module.css`** junto a algunos componentes (`Header`, `TabBar`, `TimerPanel`, `Toast`)
  para su layout estático.
- Los estilos **derivados de datos** (color del día, ancho de barra de progreso, sombras con
  color) se quedan **inline** porque dependen del estado.

## Modelo de datos (`localStorage`)
- `gym_rutina` — objeto por día `{ label, color, ejercicios: [{ nombre, series, reps }] }`.
- `gym_registros` — mapa plano de claves:
  - `${semana}_${dia}_${ejercicio}_${serie}_check` → `true`
  - `${semana}_${dia}_${ejercicio}_${serie}_peso`  → string (kg)
  - `${semana}_${dia}_nota` → string
  - `semana` es la clave del lunes en ISO (`YYYY-MM-DD`).
- `gym_theme` (`"dark"`|`"light"`) y `gym_timer_enabled` (`true`/`false`).

Usa siempre `claveRegistro(semana, dia, ej, serie, tipo)` de `utils/registros.js` para no
romper el formato de las claves.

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

## Convenciones
- La UI se escribe en español.
- No cambiar el formato de las claves de `localStorage` sin una migración (hay datos reales).
- Lógica pura → `utils/`; efectos → `hooks/`; estado compartido → `GymContext`.
- Mantener el look actual salvo que se pida un rediseño explícito.
