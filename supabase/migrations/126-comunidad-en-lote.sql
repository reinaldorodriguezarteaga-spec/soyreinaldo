-- 126 · Lo que pronostica la afición, para toda una jornada de una vez
-- (15-dic-2026). Misma lógica que lq_pronostico_comunidad (migración 056):
-- los totales 1-X-2 siempre; el marcador más repetido solo desde el saque.
-- Así la pestaña Marcadores pinta la tendencia en cada tarjeta con UNA
-- llamada por jornada en vez de una por partido.

create or replace function public.lq_pronostico_comunidad_lote(p_match_ids int[])
  returns table(match_id int, total int, local int, empate int, visitante int, marcador text, marcador_n int)
  language sql stable security definer set search_path to 'public'
as $$
  with ids as (
    select distinct unnest(p_match_ids[1:60]) as id
  ),
  p as (
    select x.match_id, x.score_home, x.score_away
    from public.lq_predictions x join ids on ids.id = x.match_id
  ),
  tops as (
    select distinct on (match_id) match_id, score_home || '-' || score_away as m, n
    from (
      select match_id, score_home, score_away, count(*)::int as n
      from p group by match_id, score_home, score_away
    ) g
    order by match_id, n desc, score_home + score_away, score_home desc
  )
  select
    ids.id,
    count(p.match_id)::int,
    count(*) filter (where p.score_home > p.score_away)::int,
    count(*) filter (where p.score_home = p.score_away)::int,
    count(*) filter (where p.score_home < p.score_away)::int,
    case when coalesce(m.kickoff_at <= now(), false) then t.m end,
    case when coalesce(m.kickoff_at <= now(), false) then t.n end
  from ids
  left join p on p.match_id = ids.id
  left join public.lq_matches m on m.id = ids.id
  left join tops t on t.match_id = ids.id
  group by ids.id, m.kickoff_at, t.m, t.n;
$$;
grant execute on function public.lq_pronostico_comunidad_lote(int[]) to anon, authenticated;
