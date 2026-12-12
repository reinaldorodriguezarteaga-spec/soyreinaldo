-- 122 · Chat «Pregúntale a Reinaldo» (12-dic-2026)
--
-- Burbuja de chat con Nemotron 3 Ultra (Vercel AI Gateway) que responde con
-- los datos de la web. Decisiones del dueño:
--   · Sin sesión, 3 preguntas al día; con sesión, 30.
--   · Tope de gasto: 1 $ al día. Al llegar, el chat se apaga hasta mañana.
--
-- Todo lo escribe y lee el servidor con la service-role: RLS activa y sin
-- políticas, así que `anon` y `authenticated` no ven nada de esto.

-- Preguntas por persona y día. `quien` es `u:<uuid>` con sesión o
-- `ip:<sha256 de la IP con sal>` sin ella: nunca la IP en claro.
create table if not exists public.chat_uso (
  dia date not null default (now() at time zone 'Europe/Madrid')::date,
  quien text not null,
  preguntas int not null default 0,
  primary key (dia, quien)
);
alter table public.chat_uso enable row level security;

-- Gasto del día en dólares (precio de lista del modelo × tokens).
create table if not exists public.chat_gasto (
  dia date primary key default (now() at time zone 'Europe/Madrid')::date,
  dolares numeric(10, 5) not null default 0,
  preguntas int not null default 0
);
alter table public.chat_gasto enable row level security;

-- Lo que pregunta la gente, SIN quién lo pregunta: sirve para sacar ideas
-- de vídeos y ver qué datos le faltan al chat. Se borra a los 90 días.
create table if not exists public.chat_preguntas (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  texto text not null,
  con_sesion boolean not null,
  herramientas text[] not null default '{}',
  dolares numeric(10, 5) not null default 0
);
alter table public.chat_preguntas enable row level security;
create index if not exists chat_preguntas_created_at on public.chat_preguntas (created_at desc);

-- Reserva una pregunta: comprueba el tope del día y el límite de la persona
-- y, si caben, suma una. Todo en una transacción para que dos pestañas a la
-- vez no se cuelen por el hueco. Devuelve 'ok', 'limite' o 'tope'.
create or replace function public.chat_reservar(p_quien text, p_limite int, p_tope numeric)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dia date := (now() at time zone 'Europe/Madrid')::date;
  v_gasto numeric;
  v_usadas int;
begin
  select dolares into v_gasto from chat_gasto where dia = v_dia;
  if coalesce(v_gasto, 0) >= p_tope then
    return 'tope';
  end if;

  insert into chat_uso (dia, quien, preguntas)
  values (v_dia, p_quien, 1)
  on conflict (dia, quien) do update
    set preguntas = chat_uso.preguntas + 1
    where chat_uso.preguntas < p_limite
  returning preguntas into v_usadas;

  if v_usadas is null then
    return 'limite';
  end if;
  return 'ok';
end;
$$;

-- Apunta lo que costó una respuesta y la pregunta (anónima).
create or replace function public.chat_apuntar(
  p_texto text,
  p_con_sesion boolean,
  p_herramientas text[],
  p_dolares numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dia date := (now() at time zone 'Europe/Madrid')::date;
begin
  insert into chat_gasto (dia, dolares, preguntas)
  values (v_dia, p_dolares, 1)
  on conflict (dia) do update
    set dolares = chat_gasto.dolares + excluded.dolares,
        preguntas = chat_gasto.preguntas + 1;

  insert into chat_preguntas (texto, con_sesion, herramientas, dolares)
  values (left(p_texto, 500), p_con_sesion, coalesce(p_herramientas, '{}'), p_dolares);

  delete from chat_preguntas where created_at < now() - interval '90 days';
  delete from chat_uso where dia < v_dia - 7;
end;
$$;

revoke all on function public.chat_reservar(text, int, numeric) from public, anon, authenticated;
revoke all on function public.chat_apuntar(text, boolean, text[], numeric) from public, anon, authenticated;
grant execute on function public.chat_reservar(text, int, numeric) to service_role;
grant execute on function public.chat_apuntar(text, boolean, text[], numeric) to service_role;

-- Buscador de análisis para el chat: CUALQUIERA de las palabras (el modelo
-- busca «opinión Fermín López Barça» y con todas a la vez no salía nada),
-- ordenado por relevancia, con el título pesando más que el cuerpo.
-- security invoker: la RLS de `articles` sigue escondiendo los borradores.
create or replace function public.buscar_articulos(p_texto text, p_limite int default 5)
returns table (slug text, title text, excerpt text, published_at timestamptz)
language sql
stable
security invoker
set search_path = public
as $$
  with q as (
    select nullif(replace(plainto_tsquery('spanish', p_texto)::text, '&', '|'), '')::tsquery as consulta
  ),
  docs as (
    select a.slug, a.title, a.excerpt, a.published_at,
      setweight(to_tsvector('spanish', coalesce(a.title, '')), 'A') ||
      setweight(to_tsvector('spanish', coalesce(a.excerpt, '')), 'B') ||
      to_tsvector('spanish', coalesce(a.body, '')) as doc
    from articles a
    where a.published_at is not null
  )
  select d.slug, d.title, d.excerpt, d.published_at
  from docs d, q
  where q.consulta is not null and d.doc @@ q.consulta
  order by ts_rank(d.doc, q.consulta) desc, d.published_at desc
  limit least(greatest(p_limite, 1), 10);
$$;
grant execute on function public.buscar_articulos(text, int) to anon, authenticated;
