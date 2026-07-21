# XIME Gym Tracker

PWA en React + Vite para trackear entrenamientos semana a semana. Todo el estado vive en el
navegador (`localStorage`); no hay backend (salvo las fotos de progreso, opcionales, en Supabase).
UI en español, mobile-first, tema claro/oscuro. Ver [`CLAUDE.md`](CLAUDE.md) para la arquitectura.

## Comandos

- `npm run dev` — servidor de desarrollo.
- `npm run build` / `npm run preview` — build de producción (PWA) / servir el build.
- `npm test` — tests unitarios (Vitest).
- `npm run build-catalogo` — regenera el catálogo de ejercicios.

## Modelo de datos y versionado

Los datos persistidos tienen una **versión de esquema** (`gym_schema_version`). Al arrancar,
`correrMigraciones()` ([`src/utils/migraciones.js`](src/utils/migraciones.js)) corre —una vez,
síncrono, antes del render en [`src/main.jsx`](src/main.jsx)— las migraciones pendientes **en
cadena** hasta `SCHEMA_VERSION`. Cada migración respalda los datos previos **antes** de tocar nada
y es idempotente (el gate de versión corta si ya está al día).

### Claves de `localStorage`

- `gym_rutina` — rutina por día: `{ [DIA]: { label, color, ejercicios: [{ id, nombre, series, reps, catalogoId? }] } }`.
  El `id` (`ej_…`) es **estable**: renombrar o mover un ejercicio no rompe su historial.
- `gym_registros` — **historial plano** (fuente de verdad del entrenamiento):
  - `${semana}_${ejId}_${serie}_check` → `true`
  - `${semana}_${ejId}_${serie}_peso` → string (kg)
  - `${semana}_${dia}_nota` → string
  - `semana` = lunes ISO (`YYYY-MM-DD`), calendario **local**. Usa `claveRegistro`/`claveNota` de
    [`src/utils/registros.js`](src/utils/registros.js) para no romper el formato.
- `gym_data_v3` — **modelo de sesiones** (ver abajo).
- Preferencias: `gym_theme`, `gym_timer_auto`, `gym_sonido`, `gym_onboarded`, `gym_nombre`.
- Respaldos/diagnóstico: `gym_backup_v1`, `gym_backup_v2`, `gym_backup_pre_import`,
  `gym_migracion_error`, `<clave>_corrupto`.

### Historial de migraciones

- **v1 → v2**: claves de registros por **nombre** → por **id** de ejercicio inmutable
  (`${semana}_${dia}_${nombre}_…` → `${semana}_${ejId}_…`); fix de prefijos de semana en domingo
  (bug de `toISOString` en zonas UTC+); backfill de `id`. Crudos v1 en `gym_backup_v1`.
- **v2 → v3**: materializa el **modelo de sesiones** en `gym_data_v3`. Paso **no destructivo**: solo
  **lee** `gym_rutina`/`gym_registros` y **escribe** `gym_data_v3`; ante un fallo el historial queda
  intacto y la app sigue en v2. Crudos v2 en `gym_backup_v2`.

## Modelo de sesiones (`gym_data_v3`)

`gym_data_v3 = { sesiones: WorkoutSession[], series: WorkoutSet[] }`. Lógica pura en
[`src/utils/sesiones.js`](src/utils/sesiones.js) (`materializarSesiones`, `metaEjercicio`,
selectores `sesionesDeSemana`/`setsDeSesion`).

```
WorkoutSession { id, routineDayId, routineDayLabel, weekKey, startedAt, finishedAt, status, notes, legacy }
WorkoutSet     { id, sessionId, routineExerciseId, exerciseNameSnapshot, setNumber, weightKg,
                 reps, repsSource, targetRepsSnapshot, rir, type, completed, completedAt,
                 orphaned, legacy, conflicto? }
```

**Fase 1 (actual):** `gym_data_v3` es una **vista derivada** de `(rutina, registros)`. La migración
lo siembra y `GymContext` lo re-materializa (con debounce, solo si cambió) y persiste. Tiene
**consistencia eventual ≤400 ms**: `gym_registros` (la fuente de verdad) se escribe síncrono y v3
puede quedar hasta ~400 ms atrasado; al desmontar se cancela el timer a propósito (sin flush, para
evitar escrituras obsoletas) y se repara en el siguiente montaje — no hay pérdida de datos.
Garantías del modelo (`materializarSesiones` es pura y determinista):

- **IDs deterministas**, no aleatorios: `set_legacy_${weekKey}_${ejId}_${setNumber}` y
  `ses_legacy_${weekKey}_${routineDayId}` (huérfanos: `ses_legacy_${weekKey}_orphan`). Dos
  materializaciones de los mismos datos son profundamente iguales (ids y orden incluidos).
- **`completed`** sale solo de la clave `_check`. Peso escrito sin completar ⇒ `completed:false`
  (la serie **sí** se materializa). Check sin peso ⇒ `completed:true`, `weightKg:null`.
- **`reps` real vs objetivo**: v2 no guardó reps reales, así que `reps:null` y `repsSource:null`;
  las repeticiones objetivo de la rutina van en `targetRepsSnapshot` (nunca en `reps`). Para volumen
  histórico estimado hay `volumenEstimadoLegado()`, marcado explícitamente como estimado.
- **Snapshots congelados**: la firma es `materializarSesiones({ rutina, registros, previo })`; con el
  documento `previo`, renombrar o mover un ejercicio **no** reescribe sus sesiones anteriores
  (se conservan `exerciseNameSnapshot`, `routineDayId/Label`, `sessionId`, `targetRepsSnapshot`).
- **Nada se pierde**: los ejercicios borrados se materializan como sesión `orphan` (`orphaned:true`);
  las claves ilegibles y los conflictos de id van a `diagnostico` (`{ clavesNoReconocidas, conflictos,
  orfanadas, incompletas }`); y todo sigue intacto en `gym_registros`.

**Fase 2 (siguiente):** el tracker escribirá `WorkoutSet`s directamente (reps/RIR reales, marcas de
tiempo, sesión activa/reanudable) y las sesiones pasarán a ser la fuente canónica.

## Respaldo / restauración

`exportarRespaldo()` descarga un JSON `{ app, schemaVersion, exportedAt, rutina, registros, prefs }`.
`restaurarRespaldo(file)` valida (`validarRespaldo`), normaliza respaldos viejos al vuelo
(`normalizarRespaldo`, migra v1), guarda un rollback en `gym_backup_pre_import` y reescribe los
datos; las sesiones se **reconstruyen** desde los `registros` restaurados (no se confía en un
`gym_data_v3` externo). Ver [`src/utils/respaldo.js`](src/utils/respaldo.js).
