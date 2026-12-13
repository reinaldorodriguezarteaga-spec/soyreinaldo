-- Tres mejoras del 13-dic-2026 (pedido del dueño):
--  1. Partidas del reto del día SIN cuenta: hasta hoy solo se guardaban las
--     de quien tiene sesión (juego_resultados), así que no sabíamos cuánta
--     gente juega de verdad. Un contador por día y juego, sin ningún dato de
--     la persona. Escribe solo el servidor (service role).
--  2. Nota de Reinaldo: sus notas son las que pone con su cuenta en «Nota de
--     la afición» (notas_aficion, migración 083). Se enseñan aparte y dejan
--     de contar en la media de la afición, para poder compararlas.
--  3. Insignias de los juegos: «el mejor del día» necesita los resultados de
--     todos, así que va por función (solo service role).

-- ── 1. Partidas sin cuenta ──
create table if not exists public.juego_partidas_anonimas (
  dia int not null check (dia > 0),
  juego text not null check (char_length(juego) between 2 and 20),
  partidas int not null default 0 check (partidas >= 0),
  primary key (dia, juego)
);
alter table public.juego_partidas_anonimas enable row level security;
-- Sin políticas: ni anon ni authenticated leen ni escriben.

create or replace function public.juego_contar_anonima(p_juego text, p_dia int)
returns void language sql security definer set search_path = public as $$
  insert into public.juego_partidas_anonimas (dia, juego, partidas)
  values (p_dia, p_juego, 1)
  on conflict (dia, juego) do update set partidas = public.juego_partidas_anonimas.partidas + 1;
$$;
revoke all on function public.juego_contar_anonima(text, int) from public, anon, authenticated;

-- ── 2. Nota de Reinaldo ──
create or replace function public.notas_aficion_partido(p_fixture int)
returns table(player_id int, media numeric, votos int)
language sql stable security definer set search_path = public as $$
  select player_id, round(avg(nota)::numeric, 1), count(*)::int
  from public.notas_aficion
  where fixture_id = p_fixture
    and user_id <> public.lq_anfitrion_id()
  group by player_id;
$$;
grant execute on function public.notas_aficion_partido(int) to anon, authenticated;

create or replace function public.notas_anfitrion_partido(p_fixture int)
returns table(player_id int, nota smallint)
language sql stable security definer set search_path = public as $$
  select player_id, nota
  from public.notas_aficion
  where fixture_id = p_fixture
    and user_id = public.lq_anfitrion_id();
$$;
grant execute on function public.notas_anfitrion_partido(int) to anon, authenticated;

-- ── 3. Insignias: retos del día en los que nadie sacó más puntos ──
-- Solo días ya cerrados (antes de p_hoy), con puntos y con al menos otra
-- persona en ese reto (ganar solo no cuenta). Los empates cuentan.
create or replace function public.juegos_dias_ganados(p_user uuid, p_hoy int)
returns int language sql stable security definer set search_path = public as $$
  with mios as (
    select juego, dia, puntos from public.juego_resultados
    where user_id = p_user and puntos > 0 and dia < p_hoy
  ),
  retos as (
    select r.juego, r.dia, max(r.puntos) as maximo, count(*) as n
    from public.juego_resultados r
    join mios m on m.juego = r.juego and m.dia = r.dia
    group by r.juego, r.dia
  )
  select count(*)::int
  from mios m
  join retos s on s.juego = m.juego and s.dia = m.dia
  where m.puntos = s.maximo and s.n >= 2;
$$;
revoke all on function public.juegos_dias_ganados(uuid, int) from public, anon, authenticated;
