-- Mínimo común de tres votos. Solo se publica una moda única repetida.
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
    select match_id, max(m) as m, max(n) as n
    from (
      select match_id, score_home || '-' || score_away as m, count(*)::int as n,
             rank() over (partition by match_id order by count(*) desc) as puesto
      from p group by match_id, score_home, score_away
    ) g
    where puesto = 1 and n >= 2
    group by match_id having count(*) = 1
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
  group by ids.id, m.kickoff_at, t.m, t.n
  having count(p.match_id) >= 3;
$$;
grant execute on function public.lq_pronostico_comunidad_lote(int[]) to anon, authenticated;

create or replace function public.lq_pronostico_comunidad(p_match_id int)
  returns table(total int, local int, empate int, visitante int, marcador text, marcador_n int)
  language sql stable security definer set search_path to 'public'
as $$
  select c.total, c.local, c.empate, c.visitante, c.marcador, c.marcador_n
  from public.lq_pronostico_comunidad_lote(array[p_match_id]) c;
$$;
grant execute on function public.lq_pronostico_comunidad(int) to anon, authenticated;
