create table public.claves_partido (
  fixture_id int primary key,
  texto text not null check (char_length(texto) between 20 and 600),
  autor uuid not null,
  publicado_at timestamptz not null default now(),
  editado_at timestamptz
);
alter table public.claves_partido enable row level security;
revoke all on public.claves_partido from public, anon, authenticated;
grant select on public.claves_partido to anon, authenticated;
grant insert, update, delete on public.claves_partido to authenticated;

create policy "Lectura pública de claves" on public.claves_partido
  for select to anon, authenticated using (true);
create policy "Solo administra el equipo del sitio" on public.claves_partido
  for all to authenticated using (public.is_admin())
  with check (public.is_admin() and autor = (select auth.uid()));
