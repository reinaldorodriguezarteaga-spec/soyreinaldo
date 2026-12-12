-- 123 · Borrador automático de análisis tras cada partido del Barça (12-dic-2026)
--
-- Decisión del dueño: al acabar cada partido del Barça, Nemotron 3 Ultra
-- redacta un BORRADOR con su voz en /admin/analisis. Nunca se publica solo.
--
-- ⚠️ La parte del cron (abajo) se aplica DESPUÉS de desplegar
-- /api/cron/borrador-cronica; si no, llamaría a un 404.

-- Un registro por partido: evita repetir el borrador y lleva la cuenta del
-- gasto y de los fallos (se reintenta hasta 3 veces).
create table if not exists public.cronicas_ia (
  fixture_id bigint primary key,
  article_id uuid references public.articles (id) on delete set null,
  created_at timestamptz not null default now(),
  intentos int not null default 0,
  dolares numeric(10, 5) not null default 0,
  error text
);
alter table public.cronicas_ia enable row level security;
-- Sin políticas: solo la service-role (el cron) lee y escribe.
