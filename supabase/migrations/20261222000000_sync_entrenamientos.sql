-- XIME Gym Tracker: tablas de sincronización de entrenamientos (modelo de cliente v2).
--
-- Idempotente: se puede ejecutar varias veces seguidas sin errores ni cambios.
-- Requiere Postgres 15 o superior (el de cualquier proyecto actual de Supabase).
-- El cliente que habla con estas tablas vive en src/services/sync/.
--
-- Dos relojes distintos, a propósito:
--   updated_at  lo pone el TELÉFONO cuando se edita. Decide quién gana un conflicto.
--   synced_at   lo pone el SERVIDOR cuando la fila cambia aquí. Es el cursor de descarga.
-- Con updated_at como cursor, un teléfono que estuvo días sin conexión subiría filas con
-- fecha anterior al cursor de los demás y nadie las vería nunca.

-- El proyecto de Supabase es compartido con GridMind: todo lo de aquí empieza por gym_ y el
-- archivo no toca nada más.
--
-- Las claves van por (user_id, id), y las foráneas también:
--   - los id los crea el teléfono, y algunos salen de los datos y no del azar, así que dos
--     personas pueden tener el mismo sin que sea un error;
--   - las comprobaciones de clave foránea se saltan RLS: con solo el id se podría colgar una
--     fila propia de la sesión de otra persona.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.gym_user_settings (
  user_id              uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  weekly_goal_days     integer not null default 3 check (weekly_goal_days between 1 and 7),
  default_rest_seconds integer not null default 90,
  default_weight_step  numeric(4,2) not null default 2.50,
  unit                 text not null default 'kg' check (unit in ('kg', 'lb')),
  updated_at           timestamptz not null default now(),
  -- Fuera de la lista original: el cliente v2 lo necesita para no perder datos.
  weekly_goal_history  jsonb,
  -- Reloj del servidor (ver cabecera).
  synced_at            timestamptz not null default now()
);

create table if not exists public.gym_routines (
  id         uuid not null,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text,
  is_active  boolean not null default false,
  days       jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  synced_at  timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.gym_workout_sessions (
  id                uuid not null,
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  routine_id        uuid,
  routine_day_id    text,
  day_name_snapshot text,
  workout_date      date not null,
  week_key          text not null,
  started_at        timestamptz,
  completed_at      timestamptz,
  status            text not null default 'in_progress'
                    check (status in ('in_progress', 'completed', 'abandoned')),
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  -- Fuera de la lista original.
  weekday           text,
  color             text,
  last_set_at       timestamptz,
  synced_at         timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, routine_id) references public.gym_routines (user_id, id)
    on delete set null (routine_id)
);

create table if not exists public.gym_session_exercises (
  id                uuid not null,
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id        uuid not null,
  exercise_key      text not null,
  library_id        text,
  name_snapshot     text,
  sort_order        integer not null default 0,
  superset_group_id text,
  notes             text,
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  synced_at         timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, session_id) references public.gym_workout_sessions (user_id, id)
    on delete cascade
);

create table if not exists public.gym_workout_sets (
  id                  uuid not null,
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_exercise_id uuid not null,
  set_index           integer not null,
  set_type            text not null default 'working'
                      check (set_type in ('working', 'warmup', 'dropset')),
  weight              numeric(6,2),   -- siempre en kg
  reps                integer,        -- null = "hizo las que tocaban" (target_reps)
  rir                 numeric(3,1),   -- 0 es un valor real (al fallo), distinto de null
  completed           boolean not null default false,
  completed_at        timestamptz,
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,
  -- Fuera de la lista original.
  target_reps         integer,
  synced_at           timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, session_exercise_id) references public.gym_session_exercises (user_id, id)
    on delete cascade
);

-- ---------------------------------------------------------------------------
-- Índices
-- ---------------------------------------------------------------------------

create index if not exists gym_user_settings_user_updated_idx     on public.gym_user_settings     (user_id, updated_at desc);
create index if not exists gym_routines_user_updated_idx          on public.gym_routines          (user_id, updated_at desc);
create index if not exists gym_workout_sessions_user_updated_idx  on public.gym_workout_sessions  (user_id, updated_at desc);
create index if not exists gym_session_exercises_user_updated_idx on public.gym_session_exercises (user_id, updated_at desc);
create index if not exists gym_workout_sets_user_updated_idx      on public.gym_workout_sets      (user_id, updated_at desc);

create index if not exists gym_workout_sessions_user_date_idx     on public.gym_workout_sessions  (user_id, workout_date desc);
create index if not exists gym_session_exercises_user_key_idx     on public.gym_session_exercises (user_id, exercise_key, session_id);

-- Descarga incremental: filtra por synced_at y pagina por (synced_at, id).
create index if not exists gym_routines_user_synced_idx           on public.gym_routines          (user_id, synced_at, id);
create index if not exists gym_workout_sessions_user_synced_idx   on public.gym_workout_sessions  (user_id, synced_at, id);
create index if not exists gym_session_exercises_user_synced_idx  on public.gym_session_exercises (user_id, synced_at, id);
create index if not exists gym_workout_sets_user_synced_idx       on public.gym_workout_sets      (user_id, synced_at, id);

-- Claves foráneas: sin índice, cada borrado en cascada recorrería la tabla hija entera.
create index if not exists gym_workout_sessions_routine_idx       on public.gym_workout_sessions  (user_id, routine_id);
create index if not exists gym_session_exercises_session_idx      on public.gym_session_exercises (user_id, session_id);
create index if not exists gym_workout_sets_exercise_idx          on public.gym_workout_sets      (user_id, session_exercise_id);

-- ---------------------------------------------------------------------------
-- Last-Write-Wins en el servidor
-- ---------------------------------------------------------------------------

-- Un upsert simple deja que una edición vieja, subida tarde, pise a una más nueva. Este
-- trigger descarta la fila (devuelve null: ni error ni cambio) cuando no debe ganar:
--   1. La que llega es más vieja que la guardada.
--   2. Misma fecha: una fila viva no resucita a una borrada.
--   3. Es idéntica: un reintento no debe mover synced_at, o los demás la re-descargarían.
-- Misma fecha y distinto contenido se ACEPTA: el desempate lo hace el cliente (mergeState)
-- con una regla simétrica, y el dispositivo ganador vuelve a subir su versión.
create or replace function public.gym_sync_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Las escrituras de una misma usuaria van en fila hasta confirmarse. Sin esto, una
  -- transacción podría sellar synced_at antes que otra y confirmarse después: quien
  -- descargara entre medias avanzaría su cursor y no vería nunca la rezagada.
  perform pg_advisory_xact_lock(hashtext('gym_sync'), hashtext(new.user_id::text));

  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return null;
    end if;

    if new.updated_at = old.updated_at
       and to_jsonb(old) ->> 'deleted_at' is not null
       and to_jsonb(new) ->> 'deleted_at' is null then
      return null;
    end if;

    new.synced_at := old.synced_at;
    if new is not distinct from old then
      return null;
    end if;
  end if;

  -- En milisegundos: es la precisión de las fechas de JavaScript, y el cursor va y vuelve.
  new.synced_at := date_trunc('milliseconds', clock_timestamp());
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers, permisos y RLS (iguales en las cinco tablas)
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'gym_user_settings', 'gym_routines', 'gym_workout_sessions', 'gym_session_exercises', 'gym_workout_sets'
  ] loop
    execute format(
      'create or replace trigger gym_sync_before_write before insert or update on public.%I
         for each row execute function public.gym_sync_before_write()', t);

    execute format('alter table public.%I enable row level security', t);

    -- (select auth.uid()) se evalúa una vez por consulta y no una vez por fila.
    execute format('drop policy if exists "solo lo propio" on public.%I', t);
    execute format(
      'create policy "solo lo propio" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', t);

    -- Explícitos: no dependen de los permisos por defecto del proyecto.
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;
