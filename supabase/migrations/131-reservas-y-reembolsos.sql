alter table public.consultations add column refunded_at timestamptz;

-- PostgreSQL exige recrear la función para cambiar el tipo de retorno.
drop function public.registrar_reserva_cal(text, text, timestamptz);
create function public.registrar_reserva_cal(p_uid text, p_sesion text, p_inicio timestamptz)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  compra public.consultations%rowtype;
begin
  -- Serializa creación y cancelación del mismo UID, incluso sin sesión.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_uid, 0));
  if p_inicio is null then
    insert into public.cal_cancelaciones(uid) values (p_uid) on conflict do nothing;
    update public.consultations
    set booked_at = null, scheduled_at = null, cal_booking_uid = null
    where cal_booking_uid = p_uid;
    return 'cancelada';
  end if;
  if exists (select 1 from public.cal_cancelaciones where uid = p_uid) then
    return 'cancelada';
  end if;
  if exists (select 1 from public.consultations where cal_booking_uid = p_uid) then
    return 'repetida';
  end if;

  -- Dos UID distintos pueden competir por la misma compra.
  select * into compra from public.consultations
  where stripe_checkout_session_id = p_sesion for update;
  if not found then return 'sin_compra'; end if;
  if compra.refunded_at is not null then return 'cancelada'; end if;
  if compra.booked_at is not null or compra.cal_booking_uid is not null then
    return 'otra_reserva';
  end if;
  update public.consultations
  set booked_at = now(), scheduled_at = p_inicio, cal_booking_uid = p_uid
  where stripe_checkout_session_id = p_sesion;
  return 'vinculada';
end;
$$;
revoke all on function public.registrar_reserva_cal(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.registrar_reserva_cal(text, text, timestamptz) to service_role;
