-- Al cambiar la fecha, Cal.com crea otra cita (UID nuevo) y dice cuál era la anterior.
-- No trae la sesión de pago: la compra se localiza por el UID anterior.
create function public.cambiar_reserva_cal(p_anterior text, p_uid text, p_inicio timestamptz)
returns text language plpgsql security invoker set search_path = '' as $$
begin
  -- Mismos cerrojos que registrar_reserva_cal, siempre en el mismo orden.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(p_anterior, p_uid), 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(greatest(p_anterior, p_uid), 0));

  if exists (select 1 from public.consultations where cal_booking_uid = p_uid) and p_uid <> p_anterior then
    return 'repetida';
  end if;
  -- La cita nueva ya se canceló: el aviso del cambio llega tarde y la compra queda libre.
  if exists (select 1 from public.cal_cancelaciones where uid = p_uid) then
    update public.consultations
    set booked_at = null, scheduled_at = null, cal_booking_uid = null
    where cal_booking_uid = p_anterior;
    return 'cancelada';
  end if;
  update public.consultations
  set scheduled_at = p_inicio, cal_booking_uid = p_uid
  where cal_booking_uid = p_anterior;
  if found then return 'cambiada'; end if;
  -- Si la anterior constaba como cancelada, pudo perderse el enlace con el pago: hay que revisarlo.
  if exists (select 1 from public.cal_cancelaciones where uid = p_anterior) then
    return 'sin_compra';
  end if;
  -- Citas creadas fuera de la web.
  return 'ajena';
end;
$$;
revoke all on function public.cambiar_reserva_cal(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.cambiar_reserva_cal(text, text, timestamptz) to service_role;
