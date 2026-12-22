# XIME Gym Tracker

PWA en React + Vite para trackear entrenamientos de gimnasio semana a semana.
Todo funciona en el navegador (`localStorage`), sin conexión; con una cuenta, opcional, se sincroniza
con Supabase. UI en **español**,
diseño **mobile-first** (se instala como app), con tema claro/oscuro.

## Comandos
- `npm run dev` — servidor de desarrollo (Vite).
- `npm run build` — build de producción (incluye PWA/service worker).
- `npm run preview` — sirve el build.
- `npm run build-catalogo` — regenera `public/catalogo-indice.v2.json` y `catalogo-detalles.v2.json` desde el dataset.
- `npm run build-fuentes` — re-descarga DM Sans y Space Mono a `public/fonts/` y regenera `src/styles/fuentes.css`.
- `npm test` — tests unitarios (Vitest). Si hay worktrees en `.claude/`, también recoge sus tests:
  `npm test -- --dir src` corre solo los de este código.
- `npm run lint` — ESLint (config plana en `eslint.config.js`). Lo importante son las
  reglas de `react-hooks`; debe quedar en cero.
- `npm run generate-icons` — regenera los PNG del PWA desde `public/icon.svg`.

## Arquitectura (`src/`)

La app estaba en un solo archivo y se componentizó. Dónde vive cada cosa:

- **`App.jsx`** — monta `ErrorBoundary` > `GymProvider` y elige la vista según `vista` (`tracker` | `historial` | `progreso` | `editor`). La vista `progreso` se carga con `lazy()` (supabase-js va en chunk aparte).
- **`context/GymContext.jsx`** — estado global + toda la lógica de negocio. Los componentes
  consumen `useGym()` en vez de recibir props. Aquí están: `estado` (el documento v2 entero),
  `rutina` (la activa), `dias` (la semana elegida lista para pintar), `ajustes`, `semana`,
  `diaActivo`, toast, streak y las acciones (`toggleSerie`, `guardarRutina`, `compartir`, etc.).
  La hora (`ahora`) se calcula fuera del updater y se pasa: las escrituras son deterministas.
  Expone **tres** contextos desde un solo provider: `useGym()` (datos y acciones),
  `useDescanso()` (la cuenta atrás del timer) y `useNube()` (cuenta y sincronización). Están
  separados porque el timer tickea 4 veces por segundo y, junto, re-renderizaba el árbol entero
  durante cada descanso; la nube cambia con cada subida. Quien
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
  - `esquemaV2.js` — **el contrato de datos** (`schemaVersion: 2`): fábricas (`crearRutina`,
    `crearSesion`, `crearSerie`…), `normalizarEstado` y `rutinaDesdeMapa` (las plantillas siguen
    escritas como mapa por día). Si añades un campo, va aquí y en `compactoV2.js`.
  - `almacen.js` — **todo lo que lee o escribe un entrenamiento pasa por aquí.** Habla en términos
    del dominio (`conPeso`, `conNota`, `sinSemana`…); ni el contexto ni los componentes recorren
    `sessions`. La pieza central es la **vista de un día** (`vistaDeDia` / `vistaDeSemana`): la
    sesión tal como quedó o, si no la hay, lo que tocaría según la rutina. Las pantallas pintan la
    vista sin saber de cuál sale. Las escrituras son puras y devuelven el MISMO estado si no
    cambia nada; reciben `ctx = { semana, dia, fechaHoy, ahora, enVivo }`.
  - `sesionActiva.js` — ciclo de vida de una sesión: crearla al anotar lo primero, completarla,
    cerrarla como `abandoned` al cambiar de día y hacer que siga a la rutina **solo si es de hoy
    en adelante**. Es lo que garantiza que editar la rutina no toque el historial.
  - `racha.js` — racha y meta semanal. `userSettings.weeklyGoalHistory` guarda desde qué semana
    vale cada meta: cambiarla **no** recalcula las semanas anteriores.
  - `persistenciaV2.js` — leer y guardar en `localStorage`, con la migración segura (copia →
    migrar → escribir → releer y comparar → borrar lo antiguo). `compactoV2.js` — cómo se escribe.
  - `migrateV1ToV2.js` — de cualquier formato anterior a v2. Pura, determinista e idempotente.
  - `fecha.js` — semana actual (empieza lunes), días, semanas anteriores.
  - `peso.js` — `leerPeso` / `normalizarPeso`. **No uses `parseFloat` con un peso tecleado**: un
    teclado en español escribe "62,5" y `parseFloat` devuelve 62. Se guarda siempre con punto,
    pero puede haber pesos con coma de antes, así que la lectura también la acepta.
  - `jornada.js` — qué día se trata como HOY. La PWA se retoma días después sin recargar, así que
    `hoy` y `semanaActualKey` se refrescan con la app abierta (`hooks/useJornada.js`); **no los
    calcules una sola vez al montar**. No cambia de día si se marcó una serie hace menos de una
    hora: un entreno que cruza la medianoche se queda entero en su día.
  - `rutinaEdicion.js` — el borrador del editor: añadir, marcar descanso, detectar cambios sin
    guardar, `prepararParaGuardar` (garantiza una clave en cada ejercicio) y `conRutinaActiva`, que
    la pone en el estado y actualiza la sesión de hoy.
  - `rutinaIO.js` — importar/exportar CSV y Excel. La exportación lleva `id` y `catalogoId`; al
    importar se reutilizan y, si el archivo no los trae, se busca el ejercicio por nombre en la
    rutina guardada. Una clave nueva dejaría su historial huérfano. En el archivo, la columna `id`
    es la `exerciseKey` y `catalogoId` el `libraryId`: los nombres no cambian para que sigan
    valiendo los archivos ya exportados.
  - `guia.js` — la guía de hoy: cruza los ejercicios del día con el catálogo (`guiaDelDia`) y dice
    cuál va antes y después (`vecinosDeGuia`). `resumenSeries` da el texto "3 × 8 reps + 1 cal.".
  - `registros.js`, `sesiones.js`, `compacto.js`, `migraciones.js` — **solo leen los formatos
    antiguos** (v1 a v4) para `migrateV1ToV2.js`. La app ya no escribe en ellos; no los uses para
    nada nuevo.
  - `records.js` — récords personales (PR). El récord es el **mejor peso** de cada
    ejercicio, calculado sobre `almacen.indiceMaxPesos` (`{semana → {exerciseKey → maxPeso}}`, en una
    pasada: no lo llames dentro de un bucle), el mismo que alimenta las
    sparklines: así el "85 kg max" de una barra y su récord nunca se contradicen. Eso
    implica contar cualquier serie con peso anotado, marcada o no (el criterio que la app
    ya mostraba). Va por `exerciseKey`, así que renombrar o mover el ejercicio conserva su récord;
    igualar la marca **no** es récord, y la primera vez que se registra un ejercicio tampoco.
  - `progresion.js` — progresión completa de UN ejercicio (`progresionEjercicio`), para el
    detalle que se abre desde el historial. Filtra por `exerciseKey` en una pasada, bajo demanda:
    no es para llamarlo dentro de una lista (para eso está `indiceMaxPesos`).
  - `resumen.js` — texto del resumen semanal + compartir (incluye los récords de la semana).
- **`hooks/`** — `useCampoDiferido` (**los campos de peso, reps y notas se editan en local y
  solo confirman al salir del campo o tras una pausa**; actualizar el estado global en cada
  tecla re-renderiza la app entera y recalcula índice, racha y récords — medido, costaba
  617 ms por pulsación con un año de historial en un móvil de gama media, y ahora 36 ms.
  Si añades un input que escriba en la sesión, úsalo),
  `useEstado` (el estado v2 y su guardado; `fallo` = lo que se ve NO está guardado, lo enseña
  `AvisoGuardado`), `useSincronizacion` (cuándo se sincroniza; ver "Sincronización"),
  `useLocalStorage` (preferencias), `useJornada`, `useTimer` (descanso), `useToast`, `useCatalogo` (catálogo de
  ejercicios, cache en memoria), `useOverlay` (Escape + botón atrás de Android + foco atrapado
  + scroll bloqueado; lo usan los modales a pantalla completa).
- **`components/`**
  - `layout/` — `Header`, `TabBar`, `Toast`, `TimerPanel`, `AvisoGuardado`, `ErrorBoundary`.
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
  - `nube/` — `IniciarSesion` (código por correo; en Progreso y en la bienvenida, con `lazy()`) y
    `EstadoNube` (si los entrenamientos están guardados en la cuenta y, si no, por qué).
  - `editor/` — `RutinaEditor` → `DiaSelector`, `EjercicioEditForm`, `RespaldoPanel` (copia de
    seguridad), `MetaSemanal` (días por semana de la racha) y `SalirSinGuardar` (al cambiar de pestaña con cambios pendientes; la decisión de
    preguntar está en `irAVista`). Un día vacío ofrece agregar: así se empieza una rutina de cero.
  - `pantallas.test.jsx` — comprueba que esas acciones están en pantalla, no solo programadas.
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

Un solo documento, `gym_tracker_state`, con `schemaVersion: 2` (contrato completo en
`utils/esquemaV2.js`; explicación en el [README](README.md)):

`{ schemaVersion, userSettings, routines: [Routine], sessions: [WorkoutSession] }`

- **`Routine`** es la plantilla viva: `days[]` (siempre los 7) con `exercises[]`. **`WorkoutSession`**
  es la foto de un entrenamiento, con los nombres, las series y las reps que tocaban ese día.
- **`exerciseKey`** (`ej_…`) es lo que une un ejercicio con su historial. Es estable: renombrar,
  mover, exportar o importar no la cambia. `id` es el UUID de cada fila y **no** sirve para eso.
- **`reps: null` significa "hice las que tocaban"** (`targetReps`), y es lo que hace que un volumen
  sea estimado (≈). **`rir: 0` es un valor válido** (al fallo); sin anotar es `null`.
- `setType: "warmup"` no suma volumen ni 1RM; sí cuenta para el progreso del día. No hay excepción en
  récords ni sparklines: el máximo lo pone la serie de trabajo.
- `workoutDate` se fija al empezar y `weekKey` es el lunes de esa semana, en calendario **local**. Un
  entreno que cruza la medianoche se queda en su día.
- `startedAt`, `completedAt` y `lastSetAt` **solo se escriben entrenando de verdad** (semana actual y
  día de hoy): rellenar un día pasado no debe fabricar una duración.
- **Nada se borra: se marca con `deletedAt`** y se actualiza `updatedAt`, para poder sincronizar. Al
  recorrer filas a mano hay que filtrar las borradas (`vivos`).
- En disco va **comprimido** (`compactoV2.js`): no leas `gym_tracker_state` con `JSON.parse`, usa
  `cargarEstado` o `expandirEstado`. En memoria y en las copias descargadas va el contrato entero.
- La versión 2 se reconoce **por el contenido** (`esEstadoV2`), no por el número: las copias antiguas
  llevan `schemaVersion` 1 a 4 con otro formato.

Al arrancar, `main.jsx` pide **almacenamiento persistente** (`utils/almacenamientoPersistente.js`,
`navigator.storage.persist()`): concedido, el navegador no borra el historial cuando le falta
espacio. Es silencioso (sin soporte o negado, la app sigue igual) y no se vuelve a pedir si ya
está concedido, porque Firefox pregunta a la persona en cada llamada. Chrome lo concede según su
criterio (app instalada, uso frecuente). Complementa al respaldo, no lo sustituye.

Aparte, en claves propias:

- `gym_theme` (`"dark"`|`"light"`), `gym_timer_auto` y `gym_sonido` (`true`/`false`), `gym_onboarded`,
  `gym_nombre`, `gym_rir` (anotar RIR; **apagado por defecto**, se activa en el editor).
- Sincronización: `gym_sync_cuenta` (con qué cuenta), `gym_sync_cursor_<cuenta>` (hasta dónde se ha
  descargado) y `gym_sync_outbox` (qué falta por subir).
- Respaldos/diagnóstico: `gym_tracker_backup_v1_<timestamp>` (lo que había antes de pasar a v2,
  intacto), `gym_backup_pre_import`, `gym_backup_pre_sync` (antes de la primera mezcla con una cuenta), `gym_tracker_state_corrupto`, `gym_migracion_error`,
  `gym_error_ultimo`; y de versiones anteriores, `gym_backup_v1` y `gym_backup_v2`.

## Sincronización (Supabase)

El teléfono manda: la app funciona entera sin cuenta ni conexión, y la nube es una copia que se mezcla.
SQL en `supabase/migrations/` (tablas `gym_*`, repetible); código en `services/sync/`, sin React:
`sincronizador.js` (el ciclo: bajar → mezclar → encolar → subir → resumen semanal), `syncEngine.js`
(bajar, mezclar y subir), `cambios.js` (qué cambió entre dos estados), `mismoDia.js`, `outbox.js` (la
cola), `mappers.js` (estado ↔ filas) y `weekSummary.js` (`gym_week_summaries`, que lee GridMind).

- **Las acciones no saben que existe.** Qué subir sale de comparar referencias entre el estado anterior
  y el nuevo: por eso las escrituras tienen que seguir siendo inmutables y devolver el MISMO objeto si
  no cambia nada. Una mutación en el sitio no se subiría nunca.
- **Dos relojes.** `updatedAt` (teléfono) decide quién gana; `synced_at` (servidor) dice qué falta por
  bajar. `setEstado` pasa por `conFechasCrecientes`: con el reloj atrasado, una edición perdería contra
  lo que sustituye. Lo que llega de la nube entra por `aplicarRemoto`, nunca por `setEstado`.
- **El cursor avanza solo cuando lo descargado ya está escrito** en el teléfono; si no, se perdería.
- **Una cuenta por teléfono.** Si entra otra, no se mezcla nada hasta que lo confirme (`other-account`).
- **El mismo día anotado en dos teléfonos** se une en una sesión (`unirMismoDia`), con el mismo
  resultado en los dos: ids y fechas salen de los datos, nunca del momento.
- **En pausa con el editor de rutina abierto**: guardar el borrador pisaría la rutina que llegara.
- **Cerrar sesión es `scope: "local"`** (`lib/cuenta.js`): el proyecto de Supabase se comparte con otra app.
- **Si añades un campo** al esquema: `esquemaV2.js`, `compactoV2.js`, `mappers.js` y una migración SQL nueva.
- `supabase-js` va en un chunk aparte y solo se descarga con una sesión guardada o al ir a iniciarla: no
  lo importes desde el provider.

## Fotos de progreso (Supabase)

La pestaña **Progreso** guarda tres fotos por semana (frente, perfil, espalda) en Supabase Storage. Piezas: `lib/supabase.js` (cliente; `null` si no
hay config), `lib/cuenta.js` (entrar con código por correo y salir), `hooks/useProgreso.js` (fotos con signed URLs),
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
  las sesiones; los antiguos sin `_{pose}` cuentan como frente). Sin tabla de BD; la lista sale de `storage.list()`.
- **Setup del proyecto Supabase**: los pasos están en el [README](README.md#sincronización-opcional). El
  bucket y sus políticas los crea `supabase/migrations/20261222000200_gym_fotos_progreso.sql`.

## Catálogo de ejercicios

Banco de 1.324 ejercicios del dataset [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)
(datos MIT; media © Gym Visual, servida desde CDN, **no** redistribuida en este repo). Usos:
elegir ejercicios en el editor ("🔍 del catálogo" o **autocompletado** al escribir el nombre),
vincular/desvincular un ejercicio existente (🔗/📖 en el editor), detalle con GIF + pasos en
español desde "Hoy" (botón ⓘ, solo si el ejercicio tiene `libraryId`), y explorador desde el
icono 📖 del Header. Al explorar hay dos pestañas: **Hoy** (`GuiaHoy`: los ejercicios de la rutina
de hoy, con anterior/siguiente en el detalle; se abre ahí si hoy se entrena) y **Todos**. Un ejercicio
sin `libraryId` se vincula desde la propia guía con `vincularAlCatalogo`, que escribe en la rutina
**y** en el borrador del editor, porque el catálogo se puede abrir a media edición. `RUTINA_DEFAULT` y las `PLANTILLAS` de onboarding ya vienen vinculadas.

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
  (`nombreES()`); al seleccionar se copia ese nombre y sigue siendo renombrable (el historial
  va por `exerciseKey`, y `libraryId` se conserva).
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
- No cambiar el esquema ni el formato en disco sin una migración (hay datos reales).
- Lógica pura → `utils/`; efectos → `hooks/`; estado compartido → `GymContext`.
- Mantener el look actual salvo que se pida un rediseño explícito.
