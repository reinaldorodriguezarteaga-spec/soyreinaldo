import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * ============ Escudo anti-scraping de las rutas caras ============
 *
 * Cada ficha de jugador dispara 5-6 llamadas a API-Football y cada ficha
 * de partido hasta 7. Un crawler barriéndolas agota la cuota diaria en
 * horas — pasó el 5-jul, el 23-jul y el 19-ago (19.133 fichas de jugador
 * en 6h a ~117 req/min, ignorando robots.txt Y falseando User-Agent de
 * navegador). Tres capas, todas resueltas EN EL BORDE (cero coste de
 * API-Football/Supabase para lo bloqueado):
 *
 *  1. UA de crawler/librería (o vacío) → 403 directo.
 *  2. Desafío de cookie: la primera visita recibe un 302 a la misma URL
 *     con Set-Cookie; un navegador real lo sigue con la cookie sin que el
 *     usuario note nada, un scraper sin tarro de cookies vuelve sin ella
 *     y recibe 403. Los usuarios con sesión (cookies sb-*) ni lo ven.
 *  3. Límite por IP (best-effort, memoria del edge): nadie humano abre
 *     >40 fichas por minuto.
 *
 * robots.txt ya prohíbe estas rutas (SEO intacto: nunca se indexaron por
 * diseño) — esto es para los bots que lo ignoran.
 */
const HEAVY_PATH_RE =
  /^\/(?:liga\/[^/]+\/(?:jugador|partido|equipo|comparar)|jugador)\//;

/** Rutas que SÍ queremos que Google indexe: las fichas de las competiciones
 * vivas. Se abrieron el 20-ago — hasta entonces estaban cerradas a cal y canto
 * por la cuota de API-Football, y eso dejaba fuera de Google justo el contenido
 * por el que alguien buscaría la web ("Lewandowski estadísticas", "Alavés
 * Getafe resultado"). Ahora la caché precalculada (`sports_cache`, cron cada
 * 10 min) desacopla el coste de API del tráfico, así que el rastreo sale
 * barato. `/mundial/*` se queda fuera: el torneo acabó y solo multiplicaría
 * superficie que rastrear. */
const INDEXABLE_PATH_RE =
  /^\/liga\/[^/]+\/(?:jugador|partido|equipo)\//;

/** Buscadores y crawlers de anuncios a los que abrimos esas fichas. Va por
 * User-Agent, que es falsificable: por eso siguen pasando por su propio
 * límite por IP, más estrecho que el de una persona. Un impostor que se haga
 * pasar por Googlebot gana saltarse el desafío de cookie, no barrer la web.
 *
 * mediapartners-google y adsbot-google son los crawlers de AdSense: sin
 * ellos, Google no puede leer las fichas ni para la revisión del sitio ni
 * para servir anuncios (Auto Ads) una vez aprobado. Hasta el 29-ago comían
 * 403 aquí — adsbot cae en BAD_BOT_RE por el "bot" — y para los sistemas de
 * anuncios media web no existía. */
const SEARCH_BOT_RE =
  /googlebot|bingbot|google-inspectiontool|duckduckbot|applebot(?!.*extended)|mediapartners-google|adsbot-google/i;

/** Presupuesto por minuto para buscadores. Google rastrea despacio y en
 * ráfagas cortas; 30/min le sobra y a un impostor no le da para vaciar la
 * base. */
const BOT_RATE_LIMIT = 30;

/** Bots de previsualización de enlaces (compartir un partido por WhatsApp/
 * Telegram/redes debe seguir generando su tarjetita). */
const PREVIEW_BOT_RE =
  /whatsapp|telegrambot|facebookexternalhit|twitterbot|linkedinbot|slackbot|discordbot/i;

/** Crawlers/scrapers/librerías HTTP. Incluye a googlebot/bingbot/bots de IA
 * a propósito: estas rutas están en Disallow de robots.txt, así que quien
 * llegue con ese UA o lo falsea o ignora robots.txt. */
const BAD_BOT_RE =
  /bot|crawl|spider|scrap|slurp|python|aiohttp|httpx|requests|curl|wget|libwww|okhttp|go-http|node-fetch|axios|scrapy|headless|phantom|puppeteer|playwright|selenium|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|amazonbot|ccbot|gptbot|claude|perplexity|yandex|meta-external|facebookcatalog/i;
// El atacante del 19-ago RESULTÓ SER META: 35.100 requests en 24h desde su
// ASN "Facebook, Inc." (IPs 57.141.0.x, una sola huella TLS/JA4) con
// User-Agents FALSOS de navegador — el patrón documentado de su crawler
// sigiloso de datos para IA. Sus UAs declarados (meta-externalagent/
// fetcher) quedan arriba por si algún día se identifica; su modo sigiloso
// muere en el desafío de cookie. facebookexternalhit (previsualización de
// enlaces al compartir) sigue permitido a propósito.

const CHALLENGE_COOKIE = "sr_ok";
const CHALLENGE_PARAM = "_c";

/** Límite por IP: ventana fija de 60s. Estado en memoria del edge —
 * best-effort (cada instancia cuenta lo suyo), pero un crawler desde un
 * datacenter concentra sus hits y le corta igual. */
const RATE_LIMIT = 40;
const RATE_WINDOW_MS = 60_000;
const hits = new Map<string, { n: number; t: number }>();

function rateLimited(ip: string, limit: number = RATE_LIMIT): boolean {
  const now = Date.now();
  const cur = hits.get(ip);
  if (!cur || now - cur.t > RATE_WINDOW_MS) {
    hits.set(ip, { n: 1, t: now });
    // Poda ocasional para que el Map no crezca sin límite.
    if (hits.size > 5000) {
      for (const [k, v] of hits) {
        if (now - v.t > RATE_WINDOW_MS) hits.delete(k);
      }
    }
    return false;
  }
  cur.n++;
  return cur.n > limit;
}

/** La dirección interna de Vercel. Ningún visitante real llega por aquí:
 * el 12-13 oct entraron por ella 190.000 peticiones del robot frente a
 * 17.000 de www. Se redirige al dominio de verdad (con su firewall). */
const HOST_INTERNO = "soyreinaldo.vercel.app";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (request.headers.get("host") === HOST_INTERNO) {
    const destino = new URL(request.nextUrl.pathname + request.nextUrl.search, "https://www.soyreinaldo.com");
    return NextResponse.redirect(destino, 308);
  }

  if (HEAVY_PATH_RE.test(pathname)) {
    const ua = request.headers.get("user-agent") ?? "";
    // Quién recorre las fichas. El 7-oct algo agotó la cuota diaria barriendo
    // miles de fichas y los logs no decían quién era (Vercel no guarda el
    // User-Agent). Sin IP; el UA recortado basta para distinguir buscador,
    // navegador o librería.
    if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) {
      const tipo = SEARCH_BOT_RE.test(ua)
        ? "buscador"
        : PREVIEW_BOT_RE.test(ua)
          ? "preview"
          : request.cookies.has(CHALLENGE_COOKIE)
            ? "cookie"
            : "nuevo";
      console.log(`[ficha] ${tipo} ${ua.slice(0, 90)}`);
    }

    // Capa 0-bis: buscadores en las fichas que queremos indexar. Pasan sin
    // desafío de cookie (un crawler no guarda cookies y moriría en él), pero
    // con su propio presupuesto por minuto.
    if (SEARCH_BOT_RE.test(ua) && INDEXABLE_PATH_RE.test(pathname)) {
      const botIp =
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        request.headers.get("x-real-ip") ??
        "bot";
      if (rateLimited(`bot:${botIp}`, BOT_RATE_LIMIT)) {
        return new NextResponse("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": "120" },
        });
      }
      return await updateSession(request);
    }

    // Capa 0: bots de previsualización de enlaces pasan siempre.
    if (!PREVIEW_BOT_RE.test(ua)) {
      // Capa 1: UA de crawler/librería o vacío.
      if (ua.length === 0 || BAD_BOT_RE.test(ua)) {
        return new NextResponse("Forbidden", { status: 403 });
      }

      // Capa 3 (antes que la 2 para cortar también a bots con cookies):
      // límite por IP.
      const ip =
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        request.headers.get("x-real-ip") ??
        "unknown";
      if (rateLimited(ip)) {
        return new NextResponse("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": "60" },
        });
      }

      // Capa 2: desafío de cookie — solo para visitantes sin NINGUNA
      // cookie nuestra (ni la del desafío ni sesión de Supabase).
      const hasChallengeCookie = request.cookies.has(CHALLENGE_COOKIE);
      const hasSession = request.cookies
        .getAll()
        .some((c) => c.name.startsWith("sb-"));
      if (!hasChallengeCookie && !hasSession) {
        const cameBack = request.nextUrl.searchParams.get(CHALLENGE_PARAM) === "1";
        if (cameBack) {
          // Volvió del 302 sin guardar la cookie → no es un navegador.
          return new NextResponse("Forbidden", { status: 403 });
        }
        const url = request.nextUrl.clone();
        url.searchParams.set(CHALLENGE_PARAM, "1");
        const res = NextResponse.redirect(url, 302);
        res.cookies.set(CHALLENGE_COOKIE, "1", {
          path: "/",
          maxAge: 60 * 60 * 24 * 30,
          sameSite: "lax",
          httpOnly: true,
        });
        return res;
      }
      if (hasChallengeCookie && request.nextUrl.searchParams.has(CHALLENGE_PARAM)) {
        // Pasó el desafío: limpiar el parámetro de la URL (cosmético).
        const url = request.nextUrl.clone();
        url.searchParams.delete(CHALLENGE_PARAM);
        return NextResponse.redirect(url, 302);
      }
    }
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    // Excluimos webhooks (server-to-server, sin cookies), el buscador de
    // jugadores de los juegos (público y cacheado en el CDN: pedir la sesión
    // en cada letra lo hacía lento) y assets estáticos.
    "/((?!api/stripe/webhook|api/juegos/jugadores|api/lienzo|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
