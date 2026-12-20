# XIME Gym Tracker

PWA en React + Vite para trackear entrenamientos de gimnasio semana a semana.
Todo el estado vive en el navegador (`localStorage`), no hay backend. UI en **español**,
diseño **mobile-first** (se instala como app), con tema claro/oscuro.

## Comandos
- `npm run dev` — servidor de desarrollo (Vite).
- `npm run build` — build de producción (incluye PWA/service worker).
- `npm run preview` — sirve el build.
- `npm run build-catalogo` — regenera `public/catalogo-indice.v2.json` y `catalogo-detalles.v2.json` desde el dataset.
- `npm run build-fuentes` — re-descarga DM Sans y Space Mono a `public/fonts/` y regenera `src/styles/fuentes.css`.
- `npm test` — tests unitarios (Vitest: `catalogo`, `fecha`, `registros`, `sesiones`,
  `migraciones`, `color`, `respaldo`, `fotosProgreso`, `imagen`, `almacenamientoPersistente`…).
- `npm run lint` — ESLint (config plana en `eslint.config.js`). Lo importante son las
  reglas de `react-hooks`; debe quedar en cero.
- `npm run generate-icons` — regenera los PNG del PWA desde `public/icon.svg`.

## Arquitectura (`src/`)

La app estaba en un solo archivo y se componentizó. Dónde vive cada cosa:

- **`App.jsx`** — monta `ErrorBoundary` > `GymProvider` y elige la vista según `vista` (`tracker` | `historial` | `progreso` | `editor`). La vista `progreso` se carga con `lazy()` (supabase-js va en chunk aparte).
- **`context/GymContext.jsx`** — estado global + toda la lógica de negocio. Los componentes
  consumen `useGym()` en vez de recibir props. Aquí están: `rutina`, `registros`, `semana`,
  `diaActivo`, pesos/series/notas, toast, streak y las acciones (`toggleSerie`,
  `guardarRutina`, `compartir`, etc.).
  Expone **dos** contextos desde un solo provider: `useGym()` (datos y acciones) y
  `useDescanso()` (la cuenta atrás del timer). Están separados porque el timer tickea 4
  veces por segundo y, junto, re-renderizaba el árbol entero durante cada descanso. Quien
  solo necesita saber si hay un descanso abierto usa `hayDescanso` (booleano, en `useGym`).
  El valor del contexto va memoizado y las acciones son `useCallback`: **si añades algo al
  contexto, memoízalo también** o la optimización se pierde.
  Los efectos (arrancar el descanso, vibrar, hacer scroll) van **fuera** de los updaters de
  `setState`: React puede invocarlos dos veces y el timer arrancaría por duplicado.
- **`constants/`** — `rutina.js` (RUTINA_DEFAULT, DIAS, COLORES_PRESET) y `layout.js` (TABBAR_H).
- **`utils/`** — lógica **pura** y testeable, sin React:
  - `formato.js` — `fmtPeso`, `fmtVolumen` y `fmtDuracion`. El **"≈" del volumen no es decorativo**:
    aparece solo cuando alguna serie tuvo que usar las reps de la rutina en vez de unas
    anotadas. No lo pongas a mano en la UI; sale de aquí.
  - `almacen.js` — **la única capa que sabe cómo está guardado el entrenamiento.** Habla en
    términos del dominio (`pesoDeSerie`, `conNota`, `sinSemana`…), nunca de claves. Ni el
    contexto ni los componentes construyen una clave: si necesitas leer o escribir
    entrenamientos, **importa de aquí**. Las escrituras son puras (devuelven un `datos`
    nuevo), para poder usarlas dentro de un updater de `setState`. El parámetro `datos` es
    OPACO a propósito: hoy es el mapa plano, en la Fase 4 será el documento de sesiones, y
    ese cambio se reduce a reescribir el interior de este archivo.
  - `fecha.js` — semana actual (empieza lunes), días, semanas anteriores.
  - `registros.js` — formato plano: claves, progreso, 1RM (Epley), volumen, streak,
    `indexarMaxPesos` (índice `{semana → {ejId → maxPeso}}` en **una** pasada; el historial
    lo memoiza por `registros`, no lo llames por ejercicio dentro de un bucle).
  - `records.js` — récords personales (PR). El récord es el **mejor peso** de cada
    ejercicio, calculado sobre el índice de `indexarMaxPesos`, el mismo que alimenta las
    sparklines: así el "85 kg max" de una barra y su récord nunca se contradicen. Eso
    implica contar cualquier serie con peso anotado, marcada o no (el criterio que la app
    ya mostraba). Va por `ejId`, así que renombrar o mover el ejercicio conserva su récord;
    igualar la marca **no** es récord, y la primera vez que se registra un ejercicio tampoco.
  - `compacto.js` — serialización **compacta** de `gym_data_v3` (formato v4). El modelo en
    memoria NO cambia: solo los bytes que se escriben. `expandirDoc(comprimirDoc(doc))`
    devuelve el documento idéntico, y `leerDoc` acepta también el formato verboso anterior.
  - `progresion.js` — progresión completa de UN ejercicio (`progresionEjercicio`), para el
    detalle que se abre desde el historial. Filtra por `ejId` en una pasada, bajo demanda:
    no es para llamarlo dentro de una lista (para eso está `indexarMaxPesos`).
  - `resumen.js` — texto del resumen semanal + compartir (incluye los récords de la semana).
- **`hooks/`** — `useCampoDiferido` (**los campos de peso, reps y notas se editan en local y
  solo confirman al salir del campo o tras una pausa**; actualizar el estado global en cada
  tecla re-renderiza la app entera y recalcula índice, racha y récords — medido, costaba
  617 ms por pulsación con un año de historial en un móvil de gama media, y ahora 36 ms.
  Si añades un input que escriba en `registros`, úsalo),
  `useLocalStorage`, `useTimer` (descanso), `useToast`, `useCatalogo` (catálogo de
  ejercicios, cache en memoria), `useOverlay` (Escape + botón atrás de Android + foco atrapado
  + scroll bloqueado; lo usan los modales a pantalla completa).
- **`components/`**
  - `layout/` — `Header`, `TabBar`, `Toast`, `TimerPanel`, `ErrorBoundary`.
    El `ErrorBoundary` envuelve a `GymProvider` en `App.jsx` (para cubrir también los
    fallos del provider) y **no usa `useGym()` a propósito**: lee `localStorage` directo,
    así puede descargar un respaldo de emergencia aunque lo roto sea el estado. Deja el
    error en `gym_error_ultimo`.
  - `tracker/` — vista "Hoy": `TrackerView` → `DiaNav`, `DiaHeader`, `CelebracionDia`,
    `EjercicioCard` → `SerieRow`, `NotasDia`, `ResumenSemanal`.
  - `historial/` — `HistorialView` + `Sparkline` + `EjercicioHistorial` (detalle a pantalla
    completa de un ejercicio, **sin el tope de 8 semanas** de la vista principal; se abre
    tocando una fila de progresión o de récord y se carga con `lazy()`).
  - `progreso/` — `ProgresoView` (fotos de progreso semanales en Supabase) + `Comparador`.
  - `editor/` — `RutinaEditor` → `DiaSelector`, `EjercicioEditForm`.
  - `catalogo/` — `CatalogoModal` (buscador/explorador de ejercicios) y `EjercicioDetalle`
    (GIF + instrucciones). Se cargan con `lazy()`; se renderizan por portal a `#app-root`.

## Estilos
- **`styles/fuentes.css`** — **generado** por `npm run build-fuentes`, no editar a mano.
  `@font-face` de DM Sans y Space Mono **auto-hospedadas** en `public/fonts/` (SIL OFL,
  subconjuntos latin y latin-ext). No volver a un `@import` de fonts.googleapis.com: dejaba
  la PWA sin fuentes offline y añadía una cascada bloqueante. Entran al precache del SW por
  el `globPatterns` de woff2, y `index.html` precarga los dos del primer pintado.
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

Al arrancar, `main.jsx` pide **almacenamiento persistente** (`utils/almacenamientoPersistente.js`,
`navigator.storage.persist()`): concedido, el navegador no borra el historial cuando le falta
espacio. Es silencioso (sin soporte o negado, la app sigue igual) y no se vuelve a pedir si ya
está concedido, porque Firefox pregunta a la persona en cada llamada. Chrome lo concede según su
criterio (app instalada, uso frecuente). Complementa al respaldo, no lo sustituye.

- `gym_rutina` — objeto por día `{ label, color, ejercicios: [{ id, nombre, series, reps, calentamiento?, catalogoId? }] }`.
  `calentamiento` (opcional, entero) = cuántas de las PRIMERAS series son de calentamiento.
  Es propiedad de la rutina y no de cada día, para no pedir un toque más durante el entreno.
  No suman volumen ni entran en el 1RM; sí cuentan para el progreso del día (hay que hacerlas)
  y **no afectan a récords ni sparklines**, porque el máximo lo pone la serie de trabajo.
  `id` (`ej_…`) es **estable** (no se pierde el historial al renombrar/mover). `catalogoId`
  (opcional) vincula el ejercicio al catálogo para ver su GIF/instrucciones.
- `gym_registros` — mapa plano, **por id inmutable** (fuente de verdad del entrenamiento):
  - `${semana}_${ejId}_${serie}_check` → `true`
  - `${semana}_${ejId}_${serie}_peso`  → string (kg)
  - `${semana}_${ejId}_${serie}_reps`  → string (repeticiones REALES). Solo existe si
    difieren de las de la rutina: su **ausencia significa "hice las que tocaban"**. Por eso
    el historial anterior sigue siendo válido y su volumen es **estimado**.
  - `${semana}_${ejId}_${serie}_rir`   → string "0"–"10" (repeticiones en reserva).
    **El "0" es un valor válido** (llegaste al fallo), así que no vale la validación de
    `reps`, que descarta el cero. Solo se anota si la usuaria activa `gym_rir`.
  - `${semana}_${dia}_nota` → string  (las notas siguen siendo por día)
  - `${semana}_${dia}_inicio` / `_fin` → epoch ms como string. Duración de la sesión.
    **Solo se escriben cuando de verdad estás entrenando** (semana actual y día de hoy):
    rellenar un día pasado no debe fabricar una duración.
  - `semana` es la clave del lunes en ISO (`YYYY-MM-DD`), calendario **local**.
- `gym_data_v3` — **modelo de sesiones** `{ sesiones, series }` (`utils/sesiones.js`). En la Fase 1
  es una **vista derivada** de `(rutina, registros)`: `GymContext` la re-materializa y persiste en
  cada carga; el tracker sigue escribiendo en `gym_registros`. Fase 2 invertirá esto.
  Se guarda en **formato compacto** (`utils/compacto.js`, campo `v: 4`): el modelo verboso ocupaba
  5,5× el historial plano y con dos años de datos la app se pasaba de la cuota de `localStorage`.
  La CLAVE sigue llamándose `gym_data_v3`; lo que se versiona dentro es el FORMATO.
- `gym_theme` (`"dark"`|`"light"`), `gym_timer_auto` y `gym_sonido` (`true`/`false`), `gym_onboarded`,
  `gym_nombre`, `gym_rir` (anotar RIR; **apagado por defecto**, se activa en el editor).
- Respaldos/diagnóstico: `gym_backup_v1`, `gym_backup_v2`, `gym_backup_pre_import`,
  `gym_migracion_error`, `gym_error_ultimo`.

Usa siempre `claveRegistro(semana, ejId, serie, tipo)` / `claveNota(semana, dia)` de
`utils/registros.js` para no romper el formato de las claves.

## Fotos de progreso (Supabase)

La pestaña **Progreso** guarda tres fotos por semana (frente, perfil, espalda) en Supabase Storage. Es la única parte con
"backend"; todo lo demás sigue en `localStorage`. Piezas: `lib/supabase.js` (cliente; `null` si no
hay config), `hooks/useProgreso.js` (sesión OTP por correo + fotos con signed URLs),
`utils/fotosProgreso.js` (lógica pura y probada: nombres, qué URLs firmar, errores en español),
`utils/imagen.js` (compresión canvas antes de subir).

- **Un fallo de carga NO es una galería vacía.** `cargarFotos` nunca lanza: deja el error en
  `errorCarga` y conserva las fotos ya cargadas. "Aún no hay fotos" solo se muestra tras una
  carga que terminó bien (`listo`); si no, aviso con "Reintentar". Antes, sin señal en el gimnasio,
  la pestaña decía "Aún no hay fotos" y parecía que se habían perdido todas.
- **Las URLs firmadas se reutilizan** (`planificarFirmas`): una URL nueva es una URL distinta y el
  navegador re-descarga la imagen. Se firma solo lo nuevo, lo reemplazado (cambia `updated_at`) o
  lo que pasó la mitad de su vida. La caché va por RUTA completa (`{user_id}/{archivo}`), no por
  nombre: otra cuenta en el mismo navegador heredaría URLs ajenas. La carga depende de
  `usuario?.id`, no del objeto: Supabase entrega uno nuevo en cada renovación del token.
- **El input de foto no lleva `capture`**: con él, Android e iOS abren directo la cámara trasera
  y no dejan elegir de la galería.
- **`comprimirImagen` SIEMPRE devuelve la versión re-codificada**, aunque pese más que la
  original: el lienzo no copia metadatos y es lo que garantiza que una foto del cuerpo no suba
  con su EXIF (ubicación GPS incluida). No vuelvas a "usar el original si pesa menos": así era
  antes, y subía el archivo con su GPS y con su formato real bajo un nombre `.jpg`.
  Lo fija `utils/imagen.test.js`.

- **Config**: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en `.env.local` (ver `.env.example`)
  y en Vercel. Sin config, la pestaña muestra la guía y el resto de la app no se ve afectada.
- **Modelo**: bucket privado `progreso`, archivos `{user_id}/{weekKey}_{pose}.jpg` (lunes ISO, igual que
  `gym_registros`; los antiguos sin `_{pose}` cuentan como frente). Sin tabla de BD; la lista sale de `storage.list()`.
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
  - **Toda `<img>` del catálogo lleva `crossOrigin="anonymous"`** (jsDelivr responde
    `Access-Control-Allow-Origin: *`) y la caché solo guarda `statuses: [200]`. Sin CORS se
    guardaban respuestas opacas: un error del CDN quedaba cacheado 30 días y Chrome cuenta cada
    opaca como ~7 MB de cuota del origen, el mismo donde vive el historial. Si agregas otra
    `<img>` del CDN, ponle `crossOrigin` o el service worker no la guardará.
  - La caché se llama `catalogo-media-v2`: una respuesta opaca servida a una petición CORS es un
    error de red, así que la caché vieja (`catalogo-media`) rompería las imágenes. `main.jsx` la
    borra al arrancar.

## Iconos del PWA

`npm run generate-icons` genera los PNG desde `public/icon.svg` con `@resvg/resvg-js`.
El **maskable es un archivo aparte** (`maskable-icon-512x512.png`): Android recorta el
icono con su propia máscara, así que necesita fondo **opaco** y el contenido dentro del
80% central. El icono normal sí puede ser transparente y usar todo el lienzo — declarar
un mismo PNG transparente como `any maskable` dejaba el icono recortado en el móvil.

## Convenciones
- La UI se escribe en español.
- No cambiar el formato de las claves de `localStorage` sin una migración (hay datos reales).
- Lógica pura → `utils/`; efectos → `hooks/`; estado compartido → `GymContext`.
- Mantener el look actual salvo que se pida un rediseño explícito.
