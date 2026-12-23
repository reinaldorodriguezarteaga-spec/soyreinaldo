<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# soyreinaldo.com

Web de **Reinaldo Rodríguez (@SoyReinaldoR)**, creador de contenido culé.
App de fútbol multi-liga (estilo FotMob): marcadores en vivo, calendario,
clasificaciones y fichas de 10 competiciones, más quiniela, análisis propios,
asesorías de pago y donaciones.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind v4 ·
Supabase (Postgres + Auth + RLS) · Stripe · Resend · API-Football (api-sports.io v3) ·
Vercel.

⚠️ Next 16 tiene breaking changes respecto a lo que "sabes" de Next: lee
`node_modules/next/dist/docs/` antes de escribir código (ver el aviso de arriba).

## Comandos

```bash
npm run dev      # desarrollo (localhost:3000)
npm run build    # build producción
npm run lint     # eslint — el proyecto está a CERO avisos, mantenlo así
npm test         # vitest

# SQL contra Supabase (lee DATABASE_URL de .env.local):
node scripts/db.mjs file supabase/migrations/0XX-....sql
node scripts/db.mjs query "SELECT ..."
```

## Estructura

```
src/app/          rutas (App Router) + api/*/route.ts
src/components/   UI compartida
src/lib/
  sports/         api-football.ts (cliente + caché), competitions.ts (config
                  declarativa por competición), widget-data.ts (portada),
                  sports-cache.ts (caché precalculada por cron)
  quiniela-liga/  scoring.ts, baremo.ts, leagues.ts
  analisis/       queries.ts, markdown.ts
  supabase/       client.ts, server.ts, middleware.ts
supabase/migrations/   numeradas; la última manda
scripts/db.mjs    ejecutar SQL
```

## Reglas que evitan incidentes ya vividos

- **Caché (Next 16)**: `fetch` + `next.revalidate` NO cachea. Usa
  `unstable_cache` SIEMPRE para llamadas a API-Football, con el try/catch
  DENTRO (si no, un fallo dispara tormenta de reintentos).
- **Cuota de API-Football**: han pasado tres incidentes por consumo
  descontrolado. Al tocar refresco en vivo o ingestas: intervalos altos,
  reutilizar caché, nunca polling agresivo. Rutas caras protegidas por el
  escudo anti-scraping de `src/middleware.ts` (UA + desafío de cookie + rate
  limit por IP) — por eso `curl` sin User-Agent de navegador recibe un 302.
- **IDs de API-Football**: verifícalos contra la API real antes de escribirlos
  en el código. Nunca hardcodees códigos de liga de la BD: son renombrables,
  usa el id.
- **RLS activa en casi todo.** Migraciones nuevas: siguiente número de la
  serie, aplicadas con `db.mjs file`.
- **La puntuación de la quiniela sale de `lib/quiniela-liga/scoring.ts`** con
  el baremo de la liga (cada liga tiene el suyo). No la reimplementes en un
  componente: pasó, y las tarjetas mentían mientras la clasificación acertaba.
- Server Components por defecto. Stripe, service-role y API-Football, solo
  en servidor.
- Producto y commits, en **español**.

## Crons en Hetzner (desde el 10-dic-2026)

Para recortar la factura de Vercel, la mayoría de los crons ya NO corren en
Vercel: los ejecuta una **copia privada de la web** en el VPS de Hetzner
(`/opt/crons/web`, `next start` solo en `127.0.0.1:3100`, servicio
`crons-web`), con temporizadores de systemd (`cron-<nombre>.timer`) que llaman
a `/opt/crons/llamar.sh`. Si la copia local falla, `llamar.sh` cae a Vercel:
ningún cron se pierde.

- En el VPS: `directo` (15 s), `ingesta-marcadores`, `aviso-directo`,
  `cache-deportes`, `refresco-post-partido`, `fechas-lq`, `goats`,
  `dia-de-partido`, `rendimiento`, `racha-juegos`. Sus jobs de pg_cron siguen
  existiendo pero **desactivados** (`cron.alter_job(id, active := false)`).
- Siguen en pg_cron → Vercel: los que mandan correo (`boletin`,
  `recordatorio-quiniela`, `resumen-jornada`, `vigilante`; la clave de Resend
  no está en el VPS) y los de solo SQL.
- ⚠️ **Al cambiar el código de esos crons (o lo que importan), tras el merge:
  `scripts/desplegar-crons.sh`.** Si no, el VPS sigue con la versión vieja
  (`cat /opt/crons/web/REVISION`).
- Claves en `/opt/crons/web/.env.production.local` (solo las necesarias;
  Stripe lleva un valor de relleno). Registros: `journalctl -u "cron-*"`.
- Volver a Vercel un cron: `systemctl disable --now cron-<nombre>.timer` y
  reactivar su job en pg_cron.

## Chat «Pregúntale a Reinaldo» (desde el 12-dic-2026)

Burbuja en toda la web + `/pregunta`. Nemotron 3 Ultra por **Vercel AI Gateway**
(`src/lib/chat/`, `src/app/api/chat/route.ts`, migración 122).

- En Vercel autentica solo (OIDC). En local: `npx vercel env pull` a un archivo
  aparte y copiar `VERCEL_OIDC_TOKEN` a `.env.development.local` (caduca en ~12 h).
- Las herramientas **solo leen `sports_cache` y la BD**: nunca API-Football.
- Límites en Postgres (`chat_reservar`): 3 preguntas/día sin sesión, 30 con
  sesión, tope de **1 $/día** (`config.ts`). Gasto: `select * from chat_gasto`.
  Lo que pregunta la gente (anónimo, 90 días): `chat_preguntas`.
- Habla en primera persona como Reinaldo: opiniones SOLO de sus análisis
  publicados (`buscar_articulos`); si no hay, lo dice.

## Borrador automático tras cada partido del Barça (desde el 12-dic-2026)

`/api/cron/borrador-cronica` (pg_cron en Vercel cada 30 min, migraciones
123-124): Nemotron redacta un BORRADOR en `/admin/analisis` y avisa por correo.
**Nunca publica.** Goles, notas, números y tabla los monta el código
(`src/lib/cronica-ia/componer.ts`); la IA solo pone la prosa, y
lo que `revisar.ts` no encuentra en los datos va en el **correo**, junto a las
ideas para su opinión: el cuerpo sale limpio, sin nada que borrar. Ensayo sin guardar:
`?ensayo=<fixtureId>`. Registro y gasto: tabla `cronicas_ia`.

## Despliegue

Rama → PR → merge a `main` cuando el dueño lo diga → **Vercel despliega solo**.
Funciones en **`dub1`** (`vercel.json`), junto a Supabase (eu-west-1): en
`iad1`, el valor por defecto, cada consulta cruzaba el Atlántico (~300 ms).
Plan B manual: `npx --no-install vercel deploy --prod --yes` (CLI ya
autenticado). ⚠️ **UN PR por sesión con muchos commits** — GitHub suspendió la
cuenta en agosto por abrir PRs demasiado seguidos.
