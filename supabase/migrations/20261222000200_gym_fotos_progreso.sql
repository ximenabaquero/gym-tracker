-- Fotos de progreso: bucket PRIVADO `progreso` y sus cuatro reglas (las mismas que describe
-- CLAUDE.md). Los archivos van en `{user_id}/{lunes}_{pose}.jpg`. Idempotente.
--
-- Si el bucket ya existía, se asegura de que sea privado: con uno público, cualquiera con la
-- dirección vería las fotos y las reglas de abajo no servirían de nada.

insert into storage.buckets (id, name, public)
values ('progreso', 'progreso', false)
on conflict (id) do update set public = false;

drop policy if exists "progreso select propio" on storage.objects;
create policy "progreso select propio" on storage.objects for select to authenticated
  using (bucket_id = 'progreso' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "progreso insert propio" on storage.objects;
create policy "progreso insert propio" on storage.objects for insert to authenticated
  with check (bucket_id = 'progreso' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "progreso update propio" on storage.objects;
create policy "progreso update propio" on storage.objects for update to authenticated
  using (bucket_id = 'progreso' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "progreso delete propio" on storage.objects;
create policy "progreso delete propio" on storage.objects for delete to authenticated
  using (bucket_id = 'progreso' and (storage.foldername(name))[1] = (select auth.uid())::text);
