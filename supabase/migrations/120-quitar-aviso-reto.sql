-- Fuera el aviso diario del reto (1-dic-2026). Su pg_cron se desprogramó el
-- 26-nov a petición del dueño («la gente no quiere tantas notificaciones») y
-- la ruta /api/cron/reto-del-dia se borra en este mismo cambio. Sigue el aviso
-- de la racha a las 18:00 UTC (migración 090).
select cron.unschedule('reto-del-dia') where exists (select 1 from cron.job where jobname = 'reto-del-dia');
drop function if exists public.juegos_aviso_reto(int);
