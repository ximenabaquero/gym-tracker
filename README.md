# XIME Gym Tracker

PWA en React + Vite para trackear entrenamientos semana a semana. Todo funciona en el navegador
(`localStorage`), sin conexión. Con una cuenta, opcional, los entrenamientos se sincronizan entre
dispositivos y se guardan fotos de progreso, en Supabase.
UI en español, mobile-first, tema claro/oscuro. Ver [`CLAUDE.md`](CLAUDE.md) para la arquitectura.

## Comandos

- `npm run dev` — servidor de desarrollo.
- `npm run build` / `npm run preview` — build de producción (PWA) / servir el build.
- `npm test` — tests unitarios (Vitest).
- `npm run lint` — ESLint.
- `npm run generate-icons` — regenera los PNG del PWA (incluido el maskable) desde `public/icon.svg`.
- `npm run build-catalogo` — regenera el catálogo de ejercicios.
- `npm run build-fuentes` — re-descarga las fuentes auto-hospedadas (`public/fonts/`).

## Modelo de datos (`schemaVersion: 2`)

Todo el entrenamiento vive en un solo documento de `localStorage`, `gym_tracker_state`. El contrato
está en [`src/utils/esquemaV2.js`](src/utils/esquemaV2.js) y está pensado para sincronizarse: UUID
creados en el cliente, `updatedAt` en cada fila y borrado lógico con `deletedAt`.

```
Estado          { schemaVersion, userSettings, routines[], sessions[] }
userSettings    { schemaVersion, weeklyGoalDays, weeklyGoalHistory, defaultRestSeconds,
                  defaultWeightStep, unit, updatedAt }
Routine         { id, name, isActive, days[], updatedAt, deletedAt }
  day           { id, weekday, label, color, exercises[] }
  RoutineExercise { id, exerciseKey, libraryId, name, order, targetSets, targetReps, warmupSets,
                    restSeconds, weightStep, supersetGroupId }
WorkoutSession  { id, routineId, routineDayId, dayNameSnapshot, weekday, color, workoutDate, weekKey,
                  startedAt, completedAt, lastSetAt, status, notes, exercises[], updatedAt, deletedAt }
  SessionExercise { id, exerciseKey, libraryId, nameSnapshot, order, supersetGroupId, notes, sets[],
                    updatedAt, deletedAt }
    WorkoutSet  { id, setIndex, setType, weight, reps, targetReps, rir, completed, completedAt,
                  updatedAt, deletedAt }
```

- **La rutina es la plantilla; la sesión, la foto.** Cada sesión lleva copiado lo que tocaba ese día.
  Editar la rutina cambia, como mucho, la sesión de hoy (sin quitarle nada ya anotado); las de días
  anteriores no se tocan. A mano sí se pueden corregir.
- **`exerciseKey`** (`ej_…`) une cada ejercicio con su historial. No cambia al renombrarlo, moverlo,
  exportarlo ni importarlo.
- **Estado de la sesión:** `in_progress` al anotar lo primero, `completed` con todas las series
  hechas, `abandoned` si acaba el día sin completarla. Los pesos de una abandonada sí cuentan para
  los récords.
- **`reps: null`** = las que tocaban (`targetReps`); el volumen que las usa se enseña con "≈".
  **`rir: 0`** es válido: al fallo.
- **`weekKey`** es el lunes de la semana de `workoutDate` (`YYYY-MM-DD`, calendario local). Los pesos
  están en kg.
- **Meta semanal:** por defecto, los días que se entrena. Se cambia en Rutina. `weeklyGoalHistory`
  recuerda desde cuándo vale cada una, así que las semanas anteriores no se recalculan.

### Cómo se guarda

En disco va comprimido ([`src/utils/compactoV2.js`](src/utils/compactoV2.js)). Dos años con cinco días
por semana ocupan unos 640.000 caracteres, frente a 1,4 millones con los dos formatos anteriores. En
memoria y en las copias descargadas va el contrato completo.

Otras claves:

- Preferencias: `gym_theme`, `gym_timer_auto`, `gym_sonido`, `gym_onboarded`, `gym_nombre`, `gym_rir`.
- Sincronización: `gym_sync_cuenta`, `gym_sync_cursor_<cuenta>`, `gym_sync_outbox`.
- Respaldos y diagnóstico: `gym_tracker_backup_v1_<timestamp>`, `gym_backup_pre_import`,
  `gym_backup_pre_sync`, `gym_tracker_state_corrupto`, `gym_migracion_error`, `gym_error_ultimo`; y de versiones
  anteriores, `gym_backup_v1` y `gym_backup_v2`.

### Migración desde los formatos anteriores

[`src/utils/migrateV1ToV2.js`](src/utils/migrateV1ToV2.js) convierte cualquier formato anterior
(`gym_rutina` + `gym_registros` + `gym_data_v3`, esquemas 1 a 4). Es pura, determinista e idempotente:
los UUID de lo migrado salen de los propios datos. La lanza
[`src/utils/persistenciaV2.js`](src/utils/persistenciaV2.js) al abrir la app, en este orden:

1. copia intacta de las claves antiguas en `gym_tracker_backup_v1_<timestamp>`;
2. migrar;
3. escribir;
4. releer y comparar con lo migrado;
5. solo entonces, borrar las claves antiguas.

Si algo falla o no cabe, las claves antiguas se quedan como estaban, la app avisa y lo reintenta en el
siguiente guardado. `registros.js`, `sesiones.js`, `compacto.js` y `migraciones.js` se conservan solo
para poder leer esos datos.

## Sincronización (opcional)

Se entra con un código enviado al correo, en **Progreso** o en **Ya tengo cuenta** (bienvenida). Desde
ahí la app sube lo que cambia y baja lo de los demás dispositivos, sin botones. Sin conexión se sigue
entrenando igual: los cambios esperan en una cola y se suben al volver.

Para activarla en un proyecto de Supabase:

1. **Tablas y reglas:** ejecutar en el editor SQL los tres archivos de
   [`supabase/migrations`](supabase/migrations), en orden. Se pueden ejecutar más de una vez.
2. **Correo:** en Auth, las plantillas "Magic Link" y "Confirm signup" tienen que incluir
   `{{ .Token }}`, y la dirección de la app debe estar en las Redirect URLs.
3. **Variables:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (la clave pública) en Vercel o en
   `.env.local`. Vite las lee al construir: hay que volver a desplegar.

Todas las tablas empiezan por `gym_`, así que el proyecto puede compartirse con otra app. Cada fila
solo la ve su dueña (RLS). Si dos dispositivos cambian lo mismo, gana la edición más reciente.
`gym_week_summaries` es un resumen por semana para que lo lea otra app; se calcula en el teléfono.

El código está en [`src/services/sync/`](src/services/sync).

## Respaldo / restauración

En la app: pestaña **Rutina → Copia de seguridad** (descargar y restaurar), **Restaurar una copia**
en la bienvenida (teléfono nuevo) y el aviso que sale cuando no se pudo guardar.

`exportarRespaldo()` descarga un JSON `{ app, schemaVersion, exportedAt, userSettings, routines,
sessions, prefs }`. `restaurarRespaldo(file)` valida (`validarRespaldo`), convierte
(`normalizarRespaldo`), guarda lo que había en `gym_backup_pre_import` y lo sustituye; con una cuenta,
pone la copia encima y conserva los entrenamientos que no trae (`conCopiaEncima`). Las copias de
versiones anteriores (`{ rutina, registros }`) siguen sirviendo: pasan por `migrateV1ToV2`. Las dos se
distinguen por su contenido, no por `schemaVersion`. Ver
[`src/utils/respaldo.js`](src/utils/respaldo.js).
