create or replace function public.contar_evento(p_evento text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_evento is null or p_evento not in (
    'pronostico_guardado', 'continuar_clic', 'completar_clic',
    'compartir_jornada', 'compartir_historia', 'compartir_partido',
    'invitar_liga', 'clave_leida',
    'lcp_bueno', 'lcp_mejorable', 'lcp_malo',
    'inp_bueno', 'inp_mejorable', 'inp_malo',
    'cls_bueno', 'cls_mejorable', 'cls_malo'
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

alter table public.consultations
  add column cal_booking_uid text unique,
  add column booked_at timestamptz;
alter table public.consultations enable row level security;

-- Guardamos solo el UID cancelado para que un reintento tardío de
-- BOOKING_CREATED no vuelva a bloquear un pago ya liberado.
create table public.cal_cancelaciones (uid text primary key);
alter table public.cal_cancelaciones enable row level security;
revoke all on public.cal_cancelaciones from public, anon, authenticated;

create function public.registrar_reserva_cal(p_uid text, p_sesion text, p_inicio timestamptz)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  -- Serializa creación y cancelación del mismo UID, incluso sin sesión en la cancelación.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_uid, 0));
  if p_inicio is null then
    insert into public.cal_cancelaciones(uid) values (p_uid) on conflict do nothing;
    update public.consultations
    set booked_at = null, scheduled_at = null, cal_booking_uid = null
    where cal_booking_uid = p_uid;
  elsif not exists (select 1 from public.cal_cancelaciones where uid = p_uid) then
    update public.consultations
    set booked_at = now(), scheduled_at = p_inicio, cal_booking_uid = p_uid
    where stripe_checkout_session_id = p_sesion and booked_at is null;
  end if;
end;
$$;
grant select, insert on public.cal_cancelaciones to service_role;
revoke all on function public.registrar_reserva_cal(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.registrar_reserva_cal(text, text, timestamptz) to service_role;
