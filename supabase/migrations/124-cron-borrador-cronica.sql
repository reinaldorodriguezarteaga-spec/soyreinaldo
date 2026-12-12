-- 124 · Cron del borrador automático (ver 123).
-- ⚠️ Aplicar DESPUÉS de desplegar /api/cron/borrador-cronica.
--
-- Corre en Vercel (no en el VPS de Hetzner): allí el AI Gateway autentica
-- solo (OIDC) y está la clave de Resend para avisar al dueño. Cada 30 min;
-- casi siempre no hay partido pendiente y la función acaba en milisegundos.

select cron.unschedule('borrador-cronica') where exists (
  select 1 from cron.job where jobname = 'borrador-cronica');
select cron.schedule(
  'borrador-cronica',
  '17,47 * * * *',
  $job$
    select net.http_get(
      url := 'https://www.soyreinaldo.com/api/cron/borrador-cronica',
      headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret),
      timeout_milliseconds := 55000
    )
    from vault.decrypted_secrets s
    where s.name = 'ingest_cron_secret';
  $job$
);
