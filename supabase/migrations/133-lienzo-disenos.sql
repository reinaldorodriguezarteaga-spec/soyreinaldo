-- Lienzo (app de diseño, com.soyreinaldo.lienzo) guarda en la nube los
-- diseños y plantillas de quien entra con su cuenta de SoyReinaldo.
--
-- · lienzo_disenos: un registro por diseño. `id` es el id local del diseño
--   en la app; `datos` lleva las capas, con las fotos citadas como «lz:<hash>»
--   (la foto vive una sola vez en el almacenamiento, aunque salga en varios
--   diseños). `actualizado` son milisegundos de la app: gana el más reciente.
--   Borrar un diseño lo marca `borrado` (para que el borrado llegue a los
--   otros móviles) y vacía `datos`.
-- · Almacenamiento «lienzo» (privado): <user_id>/<hash> para fotos y
--   <user_id>/v/<id> para vídeos. Cada usuario solo ve su carpeta.
-- Al borrar la cuenta, la fila se va por ON DELETE CASCADE y la carpeta la
-- vacía /api/lienzo/cuenta antes de borrar al usuario.

create table if not exists public.lienzo_disenos (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  nombre text not null default '' check (char_length(nombre) <= 200),
  tpl boolean not null default false,
  borrado boolean not null default false,
  actualizado bigint not null,
  datos jsonb not null default '{}'::jsonb check (pg_column_size(datos) < 3000000),
  creado timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.lienzo_disenos enable row level security;

create policy "lienzo_disenos: leer los míos" on public.lienzo_disenos
  for select to authenticated using (user_id = (select auth.uid()));
create policy "lienzo_disenos: crear los míos" on public.lienzo_disenos
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "lienzo_disenos: cambiar los míos" on public.lienzo_disenos
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "lienzo_disenos: borrar los míos" on public.lienzo_disenos
  for delete to authenticated using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- 50 MB por archivo (fotos y vídeos cortos); sin lista de tipos: las capas pueden
-- traer jpeg, png, webp, svg o los vídeos que graba cada móvil.
values ('lienzo', 'lienzo', false, 52428800, null)
on conflict (id) do nothing;

create policy "lienzo: leer mi carpeta" on storage.objects
  for select to authenticated
  using (bucket_id = 'lienzo' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "lienzo: subir a mi carpeta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lienzo' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "lienzo: cambiar en mi carpeta" on storage.objects
  for update to authenticated
  using (bucket_id = 'lienzo' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "lienzo: borrar de mi carpeta" on storage.objects
  for delete to authenticated
  using (bucket_id = 'lienzo' and (storage.foldername(name))[1] = (select auth.uid())::text);
