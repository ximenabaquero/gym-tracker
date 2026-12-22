-- Resumen de cada semana de entrenamiento. Lo ESCRIBE el gym tracker
-- (src/services/sync/weekSummary.js) y lo LEE GridMind. Idempotente.
--
-- Cómo leerlo:
--   - Hay fila para cada semana con sesiones y para la semana en la que se abrió el gym
--     tracker. Si falta una semana, son cero días.
--   - streak_weeks es la racha contada HASTA esa semana, y una semana a medias no la rompe.
--     Si la semana actual no tiene fila, la racha sale de la anterior, y solo si cumplió la
--     meta: cardinality(completed_dates) >= goal_days. Si no, es 0.
--   - last_completed_at puede ser null aunque haya días completados: al rellenar un día pasado
--     no se sabe la hora. Entonces vale la última fecha de completed_dates.

create table if not exists public.gym_week_summaries (
  user_id           uuid not null default auth.uid()
                      references auth.users (id) on delete cascade,
  week_key          date not null,                    -- lunes de la semana, calendario local
  goal_days         smallint not null check (goal_days between 1 and 7), -- la meta de ESA semana
  completed_dates   date[] not null default '{}'      -- fechas con una sesión completada
                      check (cardinality(completed_dates) <= 7),
  started_dates     date[] not null default '{}'      -- con alguna serie hecha y sin completar
                      check (cardinality(started_dates) <= 7),
  volume_kg         numeric(10, 1) not null default 0 check (volume_kg >= 0),
  volume_estimated  boolean not null default false,   -- alguna serie usó las reps previstas («≈»)
  streak_weeks      smallint not null default 0 check (streak_weeks >= 0),
  records           jsonb not null default '[]',      -- [{ name, weightKg, previousKg }], de más a menos peso
  last_completed_at timestamptz,
  updated_at        timestamptz not null default now(),
  primary key (user_id, week_key)
);

alter table public.gym_week_summaries enable row level security;

drop policy if exists "gym_week_summaries_owner" on public.gym_week_summaries;
create policy "gym_week_summaries_owner" on public.gym_week_summaries
  for all to authenticated
  using      ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.gym_week_summaries to authenticated;
revoke all on public.gym_week_summaries from anon;
