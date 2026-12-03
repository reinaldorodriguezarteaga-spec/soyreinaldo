-- =============================================================================
-- Avisos a la carta por tipo + aviso del directo de Reinaldo (3-dic-2026, 1.4)
-- =============================================================================
-- Hasta ahora solo se elegía, equipo a equipo, «todo / solo el final / nada»
-- (migración 110). Ahora cada usuario apaga además los TIPOS de aviso que no
-- quiere, para todos sus equipos y dispositivos a la vez:
--   inicio, gol, final        → partidos de sus equipos favoritos
--   dia_partido               → «Hoy juega tu equipo» (por la mañana)
--   recordatorios             → recordatorio de Adivina el marcador
--   resumen                   → sus puntos al cerrar la jornada
--   racha                     → racha de los juegos
--   menciones                 → le mencionan en el chat
--   directo                   → Reinaldo empieza un directo en YouTube
--
-- Se guarda lo APAGADO: sin fila, recibe todo (lo de siempre). Así nadie que ya
-- tenía avisos deja de recibirlos por desplegar esto.
--
-- `directo_avisos` apunta cada directo ya avisado: un aviso por directo, aunque
-- el cron lo vea en vivo durante horas o se ejecute dos veces a la vez.
--
-- Idempotente.
-- =============================================================================

create table if not exists public.avisos_preferencias (
  user_id uuid primary key references auth.users (id) on delete cascade,
  apagados text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.avisos_preferencias drop constraint if exists avisos_preferencias_tipos_check;
alter table public.avisos_preferencias add constraint avisos_preferencias_tipos_check
  check (apagados <@ array['inicio', 'gol', 'final', 'dia_partido', 'recordatorios', 'resumen',
                           'racha', 'menciones', 'directo']::text[]);

alter table public.avisos_preferencias enable row level security;
drop policy if exists avisos_preferencias_own on public.avisos_preferencias;
create policy avisos_preferencias_own on public.avisos_preferencias
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ¿Este usuario quiere este tipo de aviso?
create or replace function public.usuario_quiere_aviso(p_user uuid, p_tipo text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.avisos_preferencias a
    where a.user_id = p_user and p_tipo = any (a.apagados)
  );
$$;
revoke all on function public.usuario_quiere_aviso(uuid, text) from public, anon, authenticated;
grant execute on function public.usuario_quiere_aviso(uuid, text) to service_role;

-- Los destinos por equipo (migración 110) respetan también el tipo.
create or replace function public.push_targets_for_team(p_team_id text, p_evento text default 'gol')
returns table (endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = public
as $$
  select distinct s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  join public.user_favorites f on f.user_id = s.user_id
  where f.kind = 'team' and f.ref_id = p_team_id
    and public.favorito_quiere(f.avisos, p_evento)
    and public.usuario_quiere_aviso(f.user_id, p_evento);
$$;

create or replace function public.apns_targets_for_team(p_team_id text, p_evento text default 'gol')
returns table (token text, entorno text)
language sql
stable
security definer
set search_path = public
as $$
  select d.token, d.entorno
  from public.push_dispositivos d
  join public.user_favorites f on f.user_id = d.user_id
  where f.kind = 'team' and f.ref_id = p_team_id and d.plataforma = 'ios'
    and public.favorito_quiere(f.avisos, p_evento)
    and public.usuario_quiere_aviso(f.user_id, p_evento);
$$;

create or replace function public.fcm_targets_for_team(p_team_id text, p_evento text default 'gol')
returns table (token text)
language sql
stable
security definer
set search_path = public
as $$
  select d.token
  from public.push_dispositivos d
  join public.user_favorites f on f.user_id = d.user_id
  where f.kind = 'team' and f.ref_id = p_team_id and d.plataforma = 'android'
    and public.favorito_quiere(f.avisos, p_evento)
    and public.usuario_quiere_aviso(f.user_id, p_evento);
$$;

-- Directos ya avisados (solo el servidor).
create table if not exists public.directo_avisos (
  video_id text primary key,
  titulo text,
  enviados int,
  created_at timestamptz not null default now()
);
alter table public.directo_avisos enable row level security;

-- Cada 2 minutos: ¿ha empezado un directo? La ruta mira la página /live del
-- canal (caché de 60 s) y no llama a API-Football.
select cron.unschedule('aviso-directo') where exists (select 1 from cron.job where jobname = 'aviso-directo');
select cron.schedule(
  'aviso-directo',
  '*/2 * * * *',
  $job$
    select net.http_get(
      url := 'https://www.soyreinaldo.com/api/cron/aviso-directo',
      headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret),
      timeout_milliseconds := 30000
    )
    from vault.decrypted_secrets s
    where s.name = 'ingest_cron_secret';
  $job$
);
