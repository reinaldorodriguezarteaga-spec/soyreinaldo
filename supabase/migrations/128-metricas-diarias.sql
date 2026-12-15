create table public.metricas_diarias (
  dia date not null,
  evento text not null,
  n int not null default 0,
  primary key (dia, evento)
);
alter table public.metricas_diarias enable row level security;
revoke all on public.metricas_diarias from public, anon, authenticated;

create function public.contar_evento(p_evento text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_evento is null or p_evento not in (
    'pronostico_guardado', 'continuar_clic', 'completar_clic',
    'compartir_jornada', 'compartir_historia', 'compartir_partido',
    'invitar_liga', 'clave_leida'
  ) then
    raise exception 'Evento no permitido' using errcode = '22023';
  end if;
  insert into public.metricas_diarias as m (dia, evento, n)
  values ((now() at time zone 'Europe/Madrid')::date, p_evento, 1)
  on conflict (dia, evento) do update set n = m.n + 1;
end;
$$;
revoke all on function public.contar_evento(text) from public;
grant execute on function public.contar_evento(text) to anon, authenticated;

create view public.metricas_semana with (security_invoker = true) as
select dia, evento, n from public.metricas_diarias
where dia between (now() at time zone 'Europe/Madrid')::date - 27
              and (now() at time zone 'Europe/Madrid')::date;
revoke all on public.metricas_semana from public, anon, authenticated, service_role;
grant select on public.metricas_diarias, public.metricas_semana to service_role;
