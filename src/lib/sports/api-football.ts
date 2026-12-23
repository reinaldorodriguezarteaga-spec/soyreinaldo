/**
 * Cliente delgado para api-sports.io (API-Football).
 *
 * Solo se usa en server components / route handlers — la key vive en
 * `API_FOOTBALL_KEY` y nunca debe exponerse al cliente. Cada llamada se cachea
 * con `unstable_cache` (⚠️ en Next 16 `fetch` + `next.revalidate` ya NO cachea,
 * así que sin esto cada render pegaba a API-Football y quemaba la quota).
 */

import { unstable_cache } from "next/cache";
import {
  COMPETITIONS_BY_SLUG,
  WORLD_CUP_2026,
  extraAdmite,
  type CalendarExtraLeague,
  type Competition,
  type KoStructureEntry,
} from "./competitions";
import { cachedOrLive, conUltimoBueno, readCache } from "./sports-cache";
import { guardarArchivo, leerArchivo, respuestaUtil } from "./archivo";
import { eventosDirecto, filasDirecto, filasDirectoVigentes, superponer } from "./directo";
import { FUERA_DE_PLANTILLA, equiposEnEspanol, nombreDeJugador, nombreVisible } from "./nombres";
import { goleadoresAlDia, partidosPendientes } from "./goleadores-al-dia";

import { isFinal, isLive } from "./estado-partido";
export { TEAM_IDS, isFinal, isLive } from "./estado-partido";

const BASE = "https://v3.football.api-sports.io";

export const WORLD_CUP = {
  leagueId: 1,
  season: 2026,
  // Inclusive on both ends. Group stage starts Jun 11 in CDMX, final on Jul 19.
  startUtc: "2026-06-11T00:00:00Z",
  endUtc: "2026-07-20T00:00:00Z",
} as const;

export type FixtureStatusShort =
  | "TBD" // To Be Defined
  | "NS" // Not Started
  | "1H" // First Half
  | "HT" // Halftime
  | "2H" // Second Half
  | "ET" // Extra Time
  | "BT" // Break Time (en alargues)
  | "P" // Penalty In Progress
  | "SUSP" // Suspended
  | "INT" // Interrupted
  | "FT" // Full Time
  | "AET" // After Extra Time
  | "PEN" // Penalties finished
  | "PST" // Postponed
  | "CANC"
  | "ABD"
  | "AWD"
  | "WO"
  | "LIVE";

export type Fixture = {
  fixture: {
    id: number;
    date: string;
    status: { long: string; short: FixtureStatusShort; elapsed: number | null };
    venue: { name: string | null; city: string | null };
  };
  /** `season` viene siempre en la respuesta de la API (opcional aquí porque
   * hay partidos fabricados a mano, p. ej. en los tests). */
  league: { id: number; name: string; logo: string; round: string; season?: number };
  teams: {
    home: { id: number; name: string; logo: string; winner: boolean | null };
    away: { id: number; name: string; logo: string; winner: boolean | null };
  };
  goals: { home: number | null; away: number | null };
  score?: { penalty?: { home: number | null; away: number | null } | null };
};

/**
 * Llamada CRUDA a API-Football (una sola por cache-miss). Loguea `[apif]` solo
 * cuando de verdad sale a la red, así el volumen de esas líneas en los logs de
 * Vercel mide directamente la eficacia del caché. Lanza en error de red/HTTP o
 * cuando la API responde 200 con `errors` (p.ej. quota agotada) → así
 * `unstable_cache` NO cachea el fallo y se recupera en cuanto la API vuelve.
 */
/**
 * Límite de llamadas SIMULTÁNEAS a API-Football desde una misma instancia.
 *
 * La ficha de equipo dispara cinco llamadas a la vez (fixtures ida y vuelta,
 * estadísticas, plantilla y entrenador) y eso basta para que la API conteste
 * `{"rateLimit": "Too many requests..."}` — el límite POR MINUTO del plan, no
 * la cuota diaria, que va sobrada. Reproducido el 20-ago: seis ráfagas de
 * cinco llamadas, tres rechazadas. El síntoma era que la pestaña "Jugadores"
 * de un equipo aparecía y desaparecía según la visita.
 *
 * Este carril lo comparte TODO el código, incluido el cron de sports_cache —
 * y ese cron, aunque ya corre en paralelo (PR #136), sigue lanzando decenas
 * de llamadas seguidas. Con el carril en 3, mientras el cron está en marcha
 * ocupa los tres huecos casi todo el rato: un visitante real que caiga en la
 * misma instancia se queda encolado detrás de esas decenas de llamadas —
 * síntoma reportado el 14-sep, picos de 20-30s que se resolvían solos en
 * cuanto el cron terminaba. Subido a 6: sigue muy por debajo de la ráfaga sin
 * control que causó el incidente original, pero deja hueco para que el
 * tráfico real no se quede detrás de todo el cron.
 */
const MAX_SIMULTANEAS = 6;
let enVuelo = 0;
const cola: Array<() => void> = [];

async function tomarCarril(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (enVuelo < MAX_SIMULTANEAS) {
    enVuelo++;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const continuar = () => {
      signal?.removeEventListener("abort", cancelar);
      resolve();
    };
    const cancelar = () => {
      const indice = cola.indexOf(continuar);
      if (indice >= 0) cola.splice(indice, 1);
      reject(signal?.reason);
    };
    cola.push(continuar);
    signal?.addEventListener("abort", cancelar, { once: true });
  });
  enVuelo++;
}

function soltarCarril(): void {
  enVuelo--;
  cola.shift()?.();
}

/** ¿La API ha dicho que vamos demasiado rápido? */
function esRateLimit(errs: unknown): boolean {
  return (
    !!errs &&
    typeof errs === "object" &&
    !Array.isArray(errs) &&
    "rateLimit" in (errs as Record<string, unknown>)
  );
}

const ESPERA_RATE_LIMIT_MS = 1500;

/**
 * MODO AHORRO DE CUOTA. El 7-oct, un scraper que imita a un navegador (pasa
 * el desafío de cookie y reparte IPs para no tocar el límite por IP) barrió
 * miles de fichas de jugadores y equipos de todas las ligas a ~7.000
 * llamadas/hora y agotó las 75.000 del día antes de las 19:00 UTC: desde ahí,
 * NI marcadores ni quiniela podían refrescarse hasta medianoche.
 *
 * Cada respuesta trae cuántas llamadas quedan en el día; si baja de la
 * reserva, los datos SECUNDARIOS de las fichas (palmarés, traspasos,
 * lesiones, estadísticas de temporada/equipo, historial de un equipo,
 * entrenador, pronósticos…) dejan de pedirse y lo que queda se guarda para
 * lo esencial: marcadores, eventos, alineaciones, clasificación y el cron.
 * Estado por instancia (cada una aprende de sus propias respuestas); caduca
 * a los 15 min para no quedarse en ahorro tras el reinicio diario de la cuota.
 */
const RESERVA_ESENCIAL = 15_000;
const ESTADO_CUOTA_VALIDO_MS = 15 * 60_000;
let restante: { n: number; t: number } | null = null;

function anotarRestante(raw: string): void {
  const n = Number(raw);
  if (!Number.isFinite(n)) return;
  const ahora = Date.now();
  // La API manda a ratos una cabecera falsa (74.999, "casi toda la cuota")
  // aunque se lleven 20.000+ gastadas (13-oct): con ella el modo ahorro y el
  // freno se apagaban solos. Dentro del mismo día UTC lo que queda solo
  // puede bajar, así que un valor que SUBE se descarta.
  if (restante && mismoDiaUtc(restante.t, ahora) && n > restante.n) return;
  // Una instancia recién arrancada no tiene con qué comparar: "toda la cuota
  // menos una" pasada la primera hora del día solo puede ser la falsa.
  if (n >= LIMITE_DIARIO - 1 && ahora % 86_400_000 > 3_600_000) return;
  restante = { n, t: ahora };
}

function mismoDiaUtc(a: number, b: number): boolean {
  return Math.floor(a / 86_400_000) === Math.floor(b / 86_400_000);
}

function esCuotaAgotada(errs: unknown): boolean {
  return (
    !!errs &&
    typeof errs === "object" &&
    !Array.isArray(errs) &&
    "requests" in (errs as Record<string, unknown>)
  );
}

/** Endpoints de los que se puede prescindir cuando aprieta la cuota. */
const SECUNDARIOS = new Set([
  "/players/profiles",
  "/trophies",
  "/transfers",
  "/sidelined",
  "/coachs",
  "/teams/statistics",
  "/fixtures/headtohead",
  "/predictions",
  "/odds",
  "/injuries",
]);

export function enModoAhorro(): boolean {
  return (
    restante !== null &&
    restante.n < RESERVA_ESENCIAL &&
    Date.now() - restante.t < ESTADO_CUOTA_VALIDO_MS
  );
}

/** `/players` (estadísticas de la ficha de jugador) y `/fixtures?team=`
 * (partidos de la ficha de equipo) NO están: son el núcleo de esas fichas, y
 * sin ellos la página daba 404 a todo el mundo en modo ahorro (7-oct). */
function esSecundario(path: string): boolean {
  return SECUNDARIOS.has(path);
}

/** La API ha dicho que no queda cuota hoy: una ficha vacía NO significa que
 * no exista. Las páginas lo usan para dar un error temporal (500) en vez de
 * un 404, que haría a Google borrar la página del índice. */
export function cuotaAgotada(): boolean {
  return (
    restante !== null &&
    restante.n <= 0 &&
    Date.now() - restante.t < ESTADO_CUOTA_VALIDO_MS
  );
}

/**
 * Freno por ritmo (13-oct-2026). El modo ahorro solo salta con menos de
 * 15.000 llamadas: demasiado tarde cuando un robot con disfraz nuevo (otra
 * huella TLS, IPs residenciales) se cuela antes de que el firewall lo
 * conozca — el 12-oct gastó 136.000 fichas y el 13-oct 52.000 llamadas en
 * 6 horas. El freno mira el RITMO: si lo gastado va por delante de una curva
 * que reparte la cuota a lo largo del día (la reserva + el resto en
 * proporción a la hora UTC), las fichas dejan de llamar a la API y sirven lo
 * último guardado. Un día normal (~20.000 al cierre) va muy por debajo de la
 * curva; solo una ráfaga la cruza. No frena el cron (va por `noCache`), ni
 * el directo (`nunca`), ni las fichas de partido (`partido`): los partidos,
 * que es lo que mira la gente en tiempo real, no se tocan.
 */
const LIMITE_DIARIO = 75_000;

export function frenoActivo(ahora = Date.now()): boolean {
  if (restante === null || ahora - restante.t >= ESTADO_CUOTA_VALIDO_MS) return false;
  const inicioDia = new Date(ahora);
  inicioDia.setUTCHours(0, 0, 0, 0);
  const fraccion = (ahora - inicioDia.getTime()) / 86_400_000;
  const permitido = RESERVA_ESENCIAL + (LIMITE_DIARIO - RESERVA_ESENCIAL) * fraccion;
  return LIMITE_DIARIO - restante.n > permitido;
}

let ultimoAvisoFreno = 0;
function avisarFreno(): void {
  if (Date.now() - ultimoAvisoFreno < 10 * 60_000) return;
  ultimoAvisoFreno = Date.now();
  console.log(`[freno] activo: quedan ${restante?.n} llamadas; las fichas sirven lo guardado`);
}

/** Solo para las pruebas. `hace` = cuánto hace que se supo (ms). */
export function _fijarRestanteParaPruebas(n: number | null, hace = 0): void {
  restante = n === null ? null : { n, t: Date.now() - hace };
}

/**
 * Tiempo máximo de UNA petición a API-Football. Sin él, una petición que se
 * quedaba colgada retenía su hueco del carril para siempre, y con unas pocas
 * colgadas todo lo que iba detrás en esa instancia esperaba: el cron llegaba
 * a los 60 s de Vercel a media vuelta y la portada a los 300 s (27-sep).
 * Encima, con `enCurso`, todas las visitas que pedían esa misma URL esperaban
 * a la colgada. Las respuestas normales tardan 0,1-0,5 s.
 */
const TIEMPO_MAX_LLAMADA_MS = 10_000;
const REINTENTOS_RATE_LIMIT = 2;

/**
 * Llamadas en marcha por URL. Si varios componentes (o varias visitas en la
 * misma instancia) piden a la vez un dato que no está en caché, todos
 * esperan a la MISMA llamada en vez de lanzar una cada uno. Sin esto, la
 * ficha de partido pedía los goles del mismo partido 6 veces en una sola
 * carga (24-sep): ráfagas duplicadas que disparaban el límite por minuto y
 * llenaban el carril, y la portada y el perfil se quedaban en cola.
 */
const enCurso = new Map<string, Promise<{ response: unknown[]; errors: unknown }>>();

async function rawGet<T>(
  url: string,
  path: string,
  paramStr: string,
): Promise<{ response: T[]; errors: unknown }> {
  const yaEnCurso = enCurso.get(url);
  if (yaEnCurso) return yaEnCurso as Promise<{ response: T[]; errors: unknown }>;
  const p = rawGetConReintentos<T>(url, path, paramStr).finally(() => {
    enCurso.delete(url);
  });
  enCurso.set(url, p as Promise<{ response: unknown[]; errors: unknown }>);
  return p;
}

async function rawGetConReintentos<T>(
  url: string,
  path: string,
  paramStr: string,
): Promise<{ response: T[]; errors: unknown }> {
  for (let intento = 0; ; intento++) {
    // El hueco del carril se ocupa solo mientras dura la petición: la espera
    // antes de un reintento va FUERA, para no bloquear a los demás 1,5-4,5 s.
    await tomarCarril();
    let r: Awaited<ReturnType<typeof unIntento<T>>>;
    try {
      r = await unIntento<T>(url, path, paramStr);
    } finally {
      soltarCarril();
    }
    if (r.ok) return r.json;
    if (intento >= REINTENTOS_RATE_LIMIT) {
      if (r.http429) throw new Error(`apif http 429 ${path}`);
      throw new Error(`apif errors ${path}: ${JSON.stringify(r.json.errors)}`);
    }
    if (!r.http429) console.log(`[apif] ${path} rate-limited, reintento ${intento + 1}`);
    await new Promise((res) => setTimeout(res, ESPERA_RATE_LIMIT_MS * (intento + 1)));
  }
}

/** "O&apos;Toole" → "O'Toole" en el texto crudo de la respuesta. Solo las
 * entidades que no rompen el JSON (nada de &quot;). */
export function desentidades(texto: string): string {
  return texto.replace(/&apos;|&#0?39;/g, "'").replace(/&amp;/g, "&");
}

/** Una sola petición. `ok: false` = la API pide que esperemos (rate limit). */
async function unIntento<T>(
  url: string,
  path: string,
  paramStr: string,
  signal?: AbortSignal,
): Promise<
  | { ok: true; json: { response: T[]; errors: unknown } }
  | { ok: false; http429: boolean; json: { response: T[]; errors: unknown } }
> {
  const key = process.env.API_FOOTBALL_KEY;
  if (!key) throw new Error("API_FOOTBALL_KEY missing");

  const res = await fetch(url, {
    headers: { "x-apisports-key": key },
    cache: "no-store", // el único caché es unstable_cache (capa de abajo)
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIEMPO_MAX_LLAMADA_MS)]) : AbortSignal.timeout(TIEMPO_MAX_LLAMADA_MS),
  });

  const remaining =
    res.headers.get("x-ratelimit-requests-remaining") ??
    res.headers.get("X-RateLimit-Remaining") ??
    "?";
  console.log(
    `[apif] ${path}${paramStr ? `?${paramStr}` : ""} status=${res.status} remaining=${remaining}`,
  );
  anotarRestante(remaining);

  if (res.status === 429) return { ok: false, http429: true, json: { response: [], errors: {} } };
  if (!res.ok) throw new Error(`apif http ${res.status} ${path}`);

  // La API manda algunos nombres con el apóstrofo como entidad HTML
  // ("O&apos;Toole"). Se arregla aquí, en el texto: dentro de un JSON el
  // apóstrofo no necesita escaparse.
  const json = JSON.parse(desentidades(await res.text())) as { response: T[]; errors: unknown };
  const errs = json.errors;

  // La API contesta 200 con `errors.rateLimit` cuando vamos demasiado rápido.
  // No es un fallo de verdad: es "espera un momento". Se espera y se repite,
  // en vez de devolver vacío y dejar media ficha sin datos.
  if (esRateLimit(errs)) return { ok: false, http429: false, json };
  if (esCuotaAgotada(errs)) anotarRestante("0");
  const hasErr = Array.isArray(errs)
    ? errs.length > 0
    : !!errs && typeof errs === "object" && Object.keys(errs).length > 0;
  if (hasErr) throw new Error(`apif errors ${path}: ${JSON.stringify(errs)}`);

  return { ok: true, json };
}

/** Cada cuánto se reintenta una llamada que quedó cacheada como fallo. */
const FAILURE_RETRY_S = 300;

type AvisoPortada = (estado?: "respaldo") => void;

// Fuera de unstable_cache: propaga también los fallos ya cacheados.
function respuestaPortada(r: { response: Fixture[]; errors: unknown }, avisar?: AvisoPortada) {
  if (failed(r)) avisar?.();
  return r.response;
}

/** ¿Lo cacheado es el marcador de fallo que pone el catch de más abajo? */
function failed(r: { errors: unknown }): boolean {
  return (
    typeof r.errors === "object" &&
    r.errors !== null &&
    "failed" in (r.errors as Record<string, unknown>)
  );
}

/**
 * ARCHIVO PERMANENTE (`apif_archivo`, migración 054). Con la cuota agotada,
 * la web se quedaba sin nada; ahora cada URL de la API cae en una de tres:
 *  - "partido": ficha y detalles de un partido. Se guarda SOLO cuando está
 *    terminado hace más de HORAS_CIERRE_PARTIDO, y a partir de ahí se sirve
 *    del archivo para siempre: un partido acabado no cambia.
 *  - "ultimoBueno": todo lo demás que no es en directo (estadísticas de
 *    temporada, palmarés, plantillas, historial de un equipo…). Se guarda la
 *    última respuesta buena y se usa si la API falla o toca ahorrar; si es de
 *    una temporada ya cerrada, también es definitiva.
 *  - "nunca": lo en directo o del día (`live`, ventanas de fechas, lotes de
 *    ids) y lo que caduca antes del partido (cuotas, pronósticos). Servir un
 *    marcador viejo como si fuera en vivo es peor que no servir nada (el
 *    65' congelado de sep-2026).
 */
type PoliticaArchivo = "partido" | "ultimoBueno" | "nunca";
const HORAS_CIERRE_PARTIDO = 6;

function politicaArchivo(
  path: string,
  params: Record<string, string | number>,
): PoliticaArchivo {
  if (["live", "from", "to", "date", "ids"].some((k) => k in params)) return "nunca";
  if (path === "/odds" || path === "/predictions") return "nunca";
  if (path === "/fixtures" && "id" in params) return "partido";
  if (path.startsWith("/fixtures/") && path !== "/fixtures/headtohead" && "fixture" in params) {
    return "partido";
  }
  return "ultimoBueno";
}

/**
 * Base de datos primero (13-oct-2026). Lo que cambia poco —fichas de
 * jugador, plantillas, estadísticas de equipo, palmarés, goleadores…— se
 * sirve del archivo si se guardó hace menos de lo que pone aquí, sin tocar
 * la API. Antes el archivo solo se usaba cuando la API fallaba, y cada
 * visita a una ficha con la caché corta caducada volvía a gastar cuota:
 * un robot recorriendo miles de fichas la agotaba aunque todo estuviera ya
 * guardado. Ahora cada ficha cuesta como mucho una llamada por ventana.
 * Lo que no está aquí (directo, partidos, calendarios por fecha) va como
 * siempre.
 */
const HORA = 3_600_000;
const FRESCURA_ARCHIVO: Record<string, number> = {
  // Jugadores y estadísticas de equipo: el cron `refresco-post-partido` los
  // pone al día al acabar cada partido; la ventana larga es solo el respaldo.
  "/players": 48 * HORA,
  "/players/squads": 24 * HORA,
  "/players/profiles": 7 * 24 * HORA,
  "/players/topscorers": 3 * HORA,
  "/players/topassists": 3 * HORA,
  "/players/topyellowcards": 3 * HORA,
  "/players/topredcards": 3 * HORA,
  "/teams": 7 * 24 * HORA,
  "/teams/statistics": 48 * HORA,
  "/coachs": 3 * 24 * HORA,
  "/trophies": 7 * 24 * HORA,
  "/transfers": 7 * 24 * HORA,
  "/sidelined": 3 * 24 * HORA,
  "/injuries": 12 * HORA,
  "/standings": HORA,
};

/** Cuánto vale lo archivado de esta llamada (ms), o null si no aplica. */
function frescuraArchivo(path: string, params: Record<string, string | number>): number | null {
  // Partidos de un equipo (ficha de equipo, last/next de 20-40): los refresca
  // `refresco-post-partido` al acabar cada partido; 6 h de respaldo. NO el "último/próximo partido" (last=1/next=1) de los
  // widgets: justo al acabar un partido tiene que cambiar ya.
  if (path === "/fixtures") {
    const n = Number(params.last ?? params.next ?? 0);
    return "team" in params && !("live" in params) && n > 1 ? 6 * HORA : null;
  }
  return FRESCURA_ARCHIVO[path] ?? null;
}

const TEMPORADA_ACTUAL = new Map<number, number>(
  Object.values(COMPETITIONS_BY_SLUG).map((c) => [c.leagueId, c.season]),
);

function temporadaCerrada(params: Record<string, string | number>): boolean {
  const actual = TEMPORADA_ACTUAL.get(Number(params.league));
  const season = Number(params.season);
  return actual !== undefined && Number.isFinite(season) && season < actual;
}

function partidoCerrado(f: unknown): boolean {
  const fx = f as Fixture | undefined;
  if (!fx?.fixture?.status || !isFinal(fx)) return false;
  return Date.parse(fx.fixture.date) + HORAS_CIERRE_PARTIDO * 3_600_000 < Date.now();
}

function urlDePartido(id: number | string): string {
  const u = new URL(BASE + "/fixtures");
  u.searchParams.set("id", String(id));
  return u.toString();
}

/** ¿Lo que acaba de llegar ya no puede cambiar? */
async function esDefinitivo(
  politica: PoliticaArchivo,
  path: string,
  params: Record<string, string | number>,
  respuesta: unknown,
): Promise<boolean> {
  if (politica === "ultimoBueno") return temporadaCerrada(params);
  if (path === "/fixtures") {
    return Array.isArray(respuesta) && respuesta.length === 1 && partidoCerrado(respuesta[0]);
  }
  // Detalle de un partido: definitivo si el propio partido ya está archivado
  // como terminado (se archiva al pedir su ficha).
  return (await leerArchivo(urlDePartido(params.fixture)))?.final === true;
}

/** La URL exacta de una llamada: también es la clave de su caché y de su
 * fila en el archivo (el orden de los parámetros importa). */
function urlApi(path: string, params: Record<string, string | number>): string {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  return url.toString();
}

/** `getCrudo` con los nombres de equipo en español (selecciones, tildes). */
async function get<T>(
  path: string,
  params: Record<string, string | number>,
  revalidateSeconds: number,
  noCache = false,
  retryIfEmpty = false,
  saltarFreno = false,
): Promise<{ response: T[]; errors: unknown }> {
  const r = await getCrudo<T>(path, params, revalidateSeconds, noCache, retryIfEmpty, saltarFreno);
  const response = equiposEnEspanol(r.response);
  return response === r.response ? r : { ...r, response };
}

async function getCrudo<T>(
  path: string,
  params: Record<string, string | number>,
  revalidateSeconds: number,
  /** true → salta la unstable_cache de esta URL y llama en vivo de verdad.
   * Lo usa el cron de sports_cache (forceLive): sin esto, un `forceLive` en
   * las funciones públicas solo saltaba `sports_cache` pero seguía
   * devolviendo lo que hubiera cacheado unstable_cache para esa URL exacta
   * — incluido un fallo vacío cacheado durante una caída de la API, que
   * quedaría "atascado" hasta que expirase su TTL (hasta 30 min). El cron
   * necesita un dato realmente fresco para no volver a escribir el mismo
   * fallo en sports_cache. */
  noCache = false,
  /** true → una respuesta VACÍA se trata como fallo y se reintenta pronto.
   * Solo para endpoints donde el vacío no tiene sentido: un equipo siempre
   * tiene plantilla. En `/injuries` o `/trophies`, vacío es una respuesta
   * legítima y reintentarla sería quemar cuota para nada. */
  retryIfEmpty = false,
  /** true → no le afecta el freno por ritmo (sí el modo ahorro). Para
   * consultas sueltas que pide una persona y se guardan 30 días (los clubes
   * de un jugador en el tiki-taka, 26-oct): con el freno volvían vacías y el
   * juego decía que Ansu Fati no había jugado en el Mónaco. */
  saltarFreno = false,
): Promise<{ response: T[]; errors: unknown }> {
  const urlStr = urlApi(path, params);
  const paramStr = Object.entries(params)
    .filter(([k]) => k !== "key")
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  if (noCache) {
    try {
      const res = await rawGet<T>(urlStr, path, paramStr);
      if (politicaArchivo(path, params) === "ultimoBueno" && respuestaUtil(res.response)) {
        await guardarArchivo(urlStr, res.response, temporadaCerrada(params));
      }
      return res;
    } catch {
      return { response: [], errors: { failed: true } };
    }
  }

  // Caché REAL por URL. La clave incluye la URL completa (endpoint + params) y
  // el TTL = revalidateSeconds de cada llamada. unstable_cache SÍ cachea aunque
  // la ruta sea dinámica (a diferencia de fetch+next.revalidate en Next 16).
  //
  // El try/catch vive DENTRO de la función cacheada a propósito: unstable_cache
  // nunca cachea un throw, así que si el catch estuviera fuera, cada visita
  // durante una caída de la API (cuota, rate-limit, red) relanzaba la llamada
  // de cero — con muchos usuarios a la vez eso amplifica un problema de cuota
  // puntual en una tormenta de reintentos que no se cura sola (incidentes
  // 5-jul y 13-ago: la API tardaba horas en "recuperarse" aunque la cuota ya
  // hubiera reseteado, porque el tráfico normal la volvía a agotar al
  // instante). Cacheando el fallo con el MISMO TTL que un éxito, como mucho
  // se reintenta cada `revalidateSeconds` — igual que si hubiera ido bien.
  const secundario = esSecundario(path);
  const politica = politicaArchivo(path, params);
  const puedeSerDefinitivo =
    politica === "partido" || (politica === "ultimoBueno" && temporadaCerrada(params));

  const frescura = politica === "ultimoBueno" ? frescuraArchivo(path, params) : null;

  const pedir = async (): Promise<{ response: T[]; errors: unknown }> => {
    // Lo que ya no puede cambiar sale del archivo, sin tocar la API.
    const guardado = puedeSerDefinitivo || frescura ? await leerArchivo(urlStr) : null;
    if (guardado?.final) return { response: guardado.respuesta as T[], errors: [] };
    // Base de datos primero: si lo guardado es reciente, ni se llama.
    if (frescura && guardado?.actualizado && Date.now() - guardado.actualizado < frescura) {
      return { response: guardado.respuesta as T[], errors: [] };
    }
    const ultimoBueno = async () =>
      politica === "ultimoBueno" ? (guardado ?? (await leerArchivo(urlStr))) : null;

    // Modo ahorro: lo último guardado o, si no hay, un fallo más (reintento
    // cada FAILURE_RETRY_S), así se recupera solo cuando vuelve la cuota.
    // Freno por ritmo: lo mismo para todo lo que es "ficha" (último bueno).
    const frenado = politica === "ultimoBueno" && !saltarFreno && frenoActivo();
    if ((secundario && enModoAhorro()) || frenado) {
      if (frenado) avisarFreno();
      const u = await ultimoBueno();
      if (u) return { response: u.respuesta as T[], errors: [] };
      return { response: [] as T[], errors: { failed: true, ahorro: true } };
    }
    try {
      const res = await rawGet<T>(urlStr, path, paramStr);
      if (politica !== "nunca" && respuestaUtil(res.response)) {
        const definitivo = await esDefinitivo(politica, path, params, res.response);
        // De un partido solo se guarda lo definitivo: uno a medias nunca se
        // sirve "del archivo" (sería un marcador congelado).
        if (politica === "ultimoBueno" || definitivo) {
          await guardarArchivo(urlStr, res.response, definitivo);
        }
      }
      return res;
    } catch {
      const u = await ultimoBueno();
      if (u) return { response: u.respuesta as T[], errors: [] };
      return { response: [] as T[], errors: { failed: true } };
    }
  };

  const cached = unstable_cache(pedir, ["apif", urlStr], { revalidate: revalidateSeconds });

  let res: { response: T[]; errors: unknown };
  try {
    res = await cached();
  } catch {
    // Red de respaldo por si unstable_cache en sí falla (infra, no la API).
    // Lo maneja el fallback a BD de /mundial (wc-fallback.ts).
    return { response: [], errors: { failed: true } };
  }

  // Cachear el fallo evita la tormenta de reintentos, pero con TTL largos se
  // pasa de frenada: un tropiezo puntual en `/players/squads` (TTL 1 día)
  // dejaba a un equipo sin pestaña de jugadores 24 horas. Pasó con el Barça.
  //
  // Aquí se separan las dos cosas: el ÉXITO sigue cacheado su TTL completo,
  // pero un fallo se reintenta cada FAILURE_RETRY_S. La clave lleva el número
  // de ventana temporal, así que por muchas visitas que haya solo se hace UNA
  // llamada real cada 5 minutos — la protección contra tormentas se mantiene.
  const fallo = failed(res) || (retryIfEmpty && res.response.length === 0);
  if (!fallo || revalidateSeconds <= FAILURE_RETRY_S) {
    if (failed(res)) console.warn(`[apif fallo] ${path}?${paramStr} ${JSON.stringify(res.errors)}`);
    return res;
  }

  const ventana = Math.floor(Date.now() / (FAILURE_RETRY_S * 1000));
  const reintento = unstable_cache(pedir, ["apif-retry", urlStr, String(ventana)], {
    revalidate: FAILURE_RETRY_S,
  });

  try {
    const r2 = await reintento();
    const sigueFallando =
      failed(r2) || (retryIfEmpty && r2.response.length === 0);
    // Para saber qué llamada enciende el aviso de la portada (18-dic: salía
    // de madrugada y no se reproducía en local). Sin la clave, solo la ruta.
    if (sigueFallando && failed(r2)) console.warn(`[apif fallo] ${path}?${paramStr} ${JSON.stringify(r2.errors)}`);
    return sigueFallando ? res : r2;
  } catch {
    return res;
  }
}

/**
 * Próximo partido (o partido en curso hoy) de un equipo.
 *
 * 1. Si tiene un partido live ahora → ese.
 * 2. Si tiene uno terminado en las últimas ~3h → ese (resultado fresco).
 * 3. Si no, su próximo upcoming.
 */
export async function getRelevantFixtureForTeam(
  teamId: number,
): Promise<Fixture | null> {
  // Live now
  const live = await get<Fixture>("/fixtures", { team: teamId, live: "all" }, 30);
  if (live.response.length > 0) return live.response[0];

  // Last finished (today)
  const last = await get<Fixture>("/fixtures", { team: teamId, last: 1 }, 300);
  const lastFx = last.response[0];
  if (lastFx && isFinal(lastFx)) {
    const ageMs = Date.now() - new Date(lastFx.fixture.date).getTime();
    if (ageMs > 0 && ageMs < 4 * 60 * 60 * 1000) {
      return lastFx;
    }
  }

  // Next upcoming
  const next = await get<Fixture>("/fixtures", { team: teamId, next: 1 }, 1800);
  return next.response[0] ?? null;
}

/**
 * Partidos del Mundial 2026 hoy (UTC). Usado durante el torneo.
 */
export async function getCompetitionFixturesForDay(
  date: Date,
  competition: Competition,
): Promise<Fixture[]> {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const day = `${yyyy}-${mm}-${dd}`;

  const r = await get<Fixture>(
    "/fixtures",
    {
      league: competition.leagueId,
      season: competition.season,
      from: day,
      to: day,
    },
    60,
  );
  return r.response;
}

export function getWorldCupFixturesForDay(date: Date): Promise<Fixture[]> {
  return getCompetitionFixturesForDay(date, WORLD_CUP_2026);
}

/**
 * Partidos de la competición alrededor de "hoy": en juego, o con kickoff
 * entre now−12h y now+14h. A diferencia del corte por día UTC, esta ventana
 * no parte la jornada cuando hay partidos de madrugada en husos americanos.
 */
/**
 * Directo más rápido sin gastar más (13-oct-2026). Antes todo lo "en vivo"
 * caducaba a los 45 s y la ficha del partido se recargaba cada 60 s: un gol
 * podía tardar casi 2 min en verse. Ahora:
 *  - El marcador y los eventos caducan a los 20 s, pero SOLO cuando hay
 *    partido cerca (de 30 min antes del inicio a 3 h después, según el
 *    calendario ya guardado — sin llamar); sin partidos, la ventana de la
 *    portada va a 5 min.
 *  - Goles, tarjetas, cambios y notas salían de CUATRO llamadas distintas a
 *    `/fixtures/events` (filtradas por tipo en la API) aunque el código ya
 *    filtra por su cuenta: ahora es UNA, compartida. Con eso, la ficha de un
 *    partido en juego cuesta ~8 llamadas/min en vez de ~11, y va más rápida.
 */
function partidoCerca(f: Fixture, ahora = Date.now()): boolean {
  const t = Date.parse(f.fixture.date);
  return isLive(f) || (ahora >= t - 30 * 60_000 && ahora <= t + 3 * 3_600_000);
}

async function calendarioGuardado(c: Competition, signal?: AbortSignal): Promise<Fixture[]> {
  return (await readCache<Fixture[]>(allFixturesCacheKey(c), 7 * 86_400, signal).catch(() => null)) ?? [];
}

/** ¿Tiene esta competición un partido en juego o cerca? Sin calendario
 * guardado no se sabe: se responde que sí (lo prudente es ir rápido). */
export async function competicionConPartidoCerca(c: Competition, signal?: AbortSignal): Promise<boolean> {
  const fx = await calendarioGuardado(c, signal);
  return fx.length === 0 || fx.some((f) => partidoCerca(f));
}

/** ¿Tiene esta liga extra (Bundesliga de los 4 grandes…) un partido que
 * enseñamos en juego o cerca? Del calendario guardado, sin llamar. Sin
 * calendario guardado responde que no: estas ligas no deben despertar el
 * directo por sí solas a ciegas. */
export async function ligaExtraConPartidoCerca(
  entry: CalendarExtraLeague,
  signal?: AbortSignal,
): Promise<boolean> {
  const fx =
    (await readCache<Fixture[]>(upcomingExtraCacheKey(entry.leagueId), 7 * 86_400, signal).catch(() => null)) ?? [];
  return fx.some((f) => extraAdmite(entry, f) && partidoCerca(f));
}

/**
 * Cuándo entra en la ventana de «partido cerca» el primero de estos partidos
 * (10-dic-2026, recorte de Vercel): `ahora` si alguno ya lo está,
 * +Infinity si ninguno lo estará (todos jugados, o pasados sin jugarse).
 * Con esto el cron del directo sabe hasta cuándo puede dormir sin mirar
 * los calendarios en cada vuelta de 15 s.
 */
export function despertarDe(fx: Fixture[], ahora = Date.now()): number {
  let primero = Infinity;
  for (const f of fx) {
    if (partidoCerca(f, ahora)) return ahora;
    if (isFinal(f)) continue;
    const entrada = Date.parse(f.fixture.date) - 30 * 60_000;
    if (entrada > ahora && entrada < primero) primero = entrada;
  }
  return primero;
}

/** El primer momento en que alguna competición o liga extra tendrá un
 * partido cerca, de los calendarios guardados y sin llamar. Una competición
 * sin calendario guardado cuenta como «ya» (lo prudente, como
 * `competicionConPartidoCerca`). */
export async function momentoDespertarDirecto(
  competiciones: Competition[],
  extras: CalendarExtraLeague[],
  signal?: AbortSignal,
): Promise<number> {
  const ahora = Date.now();
  const momentos = await Promise.all([
    ...competiciones.map(async (c) => {
      const fx = await calendarioGuardado(c, signal);
      return fx.length === 0 ? ahora : despertarDe(fx, ahora);
    }),
    ...extras.map(async (e) => {
      const fx =
        (await readCache<Fixture[]>(upcomingExtraCacheKey(e.leagueId), 7 * 86_400, signal).catch(() => null)) ?? [];
      return despertarDe(fx.filter((f) => extraAdmite(e, f)), ahora);
    }),
  ]);
  return Math.min(Infinity, ...momentos);
}

/**
 * ¿La edición configurada de esta competición ya terminó? (13-oct-2026: las
 * eliminatorias enseñaban la del Mundial 2026 como "actual".) Del
 * calendario guardado, sin llamar: todos los partidos cerrados y, en las
 * copas, jugada la final (una copa con la siguiente ronda sin sortear tiene
 * todo jugado pero no ha terminado).
 */
export async function edicionTerminada(c: Competition): Promise<boolean> {
  const fx = await calendarioGuardado(c);
  if (fx.length === 0) return false;
  const cerrado = (f: Fixture) =>
    isFinal(f) || ["PST", "CANC", "ABD", "AWD", "WO"].includes(f.fixture.status.short);
  if (!fx.every(cerrado)) return false;
  return c.standingsMode !== "none" || fx.some((f) => /^final$/i.test(f.league.round) && isFinal(f));
}

/** TTL del directo para la ficha de un partido: 20 s si está en juego o
 * cerca; si no, `tranquilo`. */
export async function directoTtl(
  c: Competition,
  fixtureId: number,
  tranquilo: number,
): Promise<number> {
  const fx = (await calendarioGuardado(c)).find((f) => f.fixture.id === fixtureId);
  return !fx || partidoCerca(fx) ? 20 : tranquilo;
}

export async function getCompetitionFixturesWindow(
  competition: Competition,
  avisar?: AvisoPortada,
): Promise<Fixture[]> {
  const [calendario, directoVigente] = await Promise.all([
    readCache<Fixture[]>(allFixturesCacheKey(competition), 2400),
    filasDirectoVigentes(),
  ]);
  const now = Date.now();
  const fromMs = now - 12 * 3600_000;
  const toMs = now + 14 * 3600_000;
  const enVentana = (f: Fixture) => isLive(f) ||
    (Date.parse(f.fixture.date) >= fromMs && Date.parse(f.fixture.date) <= toMs);

  if (calendario && directoVigente !== null) {
    // Si el calendario aún dice "en juego" o "sin empezar" y el cron no
    // conoce ese partido, pedimos la ventana para aclarar su estado.
    const ambiguo = calendario.some((f) => enVentana(f) && !directoVigente.has(f.fixture.id) &&
      (isLive(f) || (["NS", "TBD"].includes(f.fixture.status.short) && Date.parse(f.fixture.date) < now - 60_000)));
    if (!ambiguo) {
      const ventana = new Map(calendario.filter(enVentana).map((f) => [f.fixture.id, f]));
      for (const f of directoVigente.values()) {
        if (f.league.id === competition.leagueId && enVentana(f)) {
          const base = ventana.get(f.fixture.id);
          ventana.set(f.fixture.id, base ? superponer(base, f) : equiposEnEspanol({
            fixture: f.fixture, league: f.league, teams: f.teams, goals: f.goals,
          }));
        }
      }
      return [...ventana.values()];
    }
  }

  // Sin cron/calendario fiable, se conserva la consulta y su caché corta.
  const ttl = calendario?.length
    ? (calendario.some((f) => partidoCerca(f, now)) ? 20 : 300)
    : ((await competicionConPartidoCerca(competition)) ? 20 : 300);
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  const r = await get<Fixture>(
    "/fixtures",
    {
      league: competition.leagueId,
      season: competition.season,
      from: day(fromMs),
      to: day(toMs),
    },
    // 45s (antes 20s): el widget de portada polea cada 20s CRUZANDO LAS 9
    // COMPETICIONES — con TTL=20s el caché caducaba justo antes de cada
    // poll, así que casi todos los polls de todos los visitantes pegaban
    // en vivo a la API (causa real de la ráfaga sostenida de 429 del
    // 23-jul, no solo el caché frío de un deploy). 45s > 20s de margen
    // para que la mayoría de polls sí acierten en caché; sigue siendo
    // razonablemente fresco para marcadores en vivo.
    // 13-oct: 20 s con partido cerca (el polling de portada pasa a 20 s y la
    // caché es compartida: una llamada por competición activa cada 20 s,
    // la vean 10 o 10.000), 5 min sin partidos. Ver directoTtl.
    ttl,
  );
  const directo = await filasDirecto();
  return respuestaPortada(r, avisar)
    .map((f) => superponer(f, directo.get(f.fixture.id)))
    .filter((f) => {
      if (isLive(f)) return true;
      const ko = new Date(f.fixture.date).getTime();
      return ko >= fromMs && ko <= toMs;
    });
}

export function getWorldCupFixturesWindow(): Promise<Fixture[]> {
  return getCompetitionFixturesWindow(WORLD_CUP_2026);
}

export type StandingRow = {
  rank: number;
  team: { id: number; name: string; logo: string };
  points: number;
  goalsDiff: number;
  /** Nombre del grupo en torneos con fase de grupos (p. ej. "Group A"). */
  group?: string;
  all: {
    played: number;
    win: number;
    draw: number;
    lose: number;
    goals: { for: number; against: number };
  };
  /** Desglose local/visitante. Viene YA en la misma respuesta de
   * `/standings` — no cuesta ninguna llamada extra, solo que hasta ahora lo
   * tirábamos. */
  home?: {
    played: number;
    win: number;
    draw: number;
    lose: number;
    goals: { for: number; against: number };
  };
  away?: {
    played: number;
    win: number;
    draw: number;
    lose: number;
    goals: { for: number; against: number };
  };
  /** Racha de los últimos partidos, del MÁS RECIENTE al más antiguo
   * ("DLWWD": empató el último). Verificado 13-oct con LaLiga. */
  form: string | null;
};

type StandingsResponse = {
  league: {
    id: number;
    name: string;
    logo: string;
    standings: StandingRow[][];
  };
};

/** Un grupo (torneos con fase de grupos) con sus filas de clasificación, en orden. */
export type WcGroup = { group: string; rows: StandingRow[] };

/**
 * Clasificación de una competición. Devuelve una tabla plana (`standingsMode:
 * "table"`, ligas normales), por grupos (`"groups"`, Mundial), o `null`
 * (`"none"`, competiciones sin tabla — puro KO). Cachea 30 min — no cambia
 * salvo que se juegue un partido, y con 9 competiciones activas el coste de
 * refrescarla cada 10 min ya provocaba ráfagas de rate-limit (429) contra la
 * API tras cada deploy (caché en frío).
 */
/**
 * Sufijo de temporada para las claves de `sports_cache`. El cron solo escribe
 * la temporada configurada, con la clave de siempre (sin sufijo). Una
 * temporada archivada (`?season=` en /liga/[slug]) lleva sufijo propio que
 * el cron nunca escribe, así que cae a la llamada en vivo — sin él, ver la
 * 2025 enseñaba la tabla y el calendario de la actual.
 */
function seasonSuffix(competition: Competition): string {
  const configured = COMPETITIONS_BY_SLUG[competition.slug]?.season;
  return configured === undefined || configured === competition.season
    ? ""
    : `:${competition.season}`;
}

/** Clave de sports_cache para la tabla de una competición — exportada para
 * que el cron (/api/cron/refresh-sports-cache) escriba bajo la misma clave
 * que lee esta función. */
export function standingsCacheKey(competition: Competition): string {
  return `standings:${competition.slug}${seasonSuffix(competition)}`;
}

export async function getCompetitionStandings(
  competition: Competition,
  opts: { forceLive?: boolean } = {},
): Promise<StandingRow[] | WcGroup[] | null> {
  if (competition.standingsMode === "none") return null;

  const parse = (r: StandingsResponse[]): StandingRow[] | WcGroup[] => {
    const groups = r[0]?.league.standings ?? [];
    if (competition.standingsMode === "table") {
      // TODAS las tablas en una lista (cada fila lleva su `group`): las
      // ligas de tabla única no cambian, y las de varias (MLS por
      // conferencias, Argentina por zonas, Nations League por grupos) se
      // agrupan al pintarlas. Así ninguna página que busca la posición de
      // un equipo tiene que saber de grupos (13-oct).
      // Argentina trae Apertura (terminado) y Clausura (en curso) con los
      // mismos equipos: el torneo en curso primero, para que quien busca
      // "la posición de este equipo" encuentre la de ahora.
      const enCurso = (t: StandingRow[]) => Number(/^Clausura/i.test(t[0]?.group ?? ""));
      return groups
        .slice()
        .sort((a, b) => enCurso(b) - enCurso(a))
        .flatMap((t) => t.slice().sort((a, b) => a.rank - b.rank));
    }
    return groups
      .map((rows) => ({ group: rows[0]?.group ?? "", rows }))
      .filter((g) => g.rows.length > 0)
      // Solo los grupos reales (A..L), normalizando el nombre: el API a veces
      // los llama "Group A" y a veces "Group Stage - Group A" (cambió 11-jun).
      // La tabla extra "Ranking of third-placed teams" no matchea, fuera.
      .flatMap((g) => {
        const m = g.group.match(/Group ([A-L])$/);
        return m ? [{ group: `Group ${m[1]}`, rows: g.rows }] : [];
      })
      .sort((a, b) => a.group.localeCompare(b.group));
  };

  const fetchLive = async (noCache = false) =>
    parse(
      (
        await get<StandingsResponse>(
          "/standings",
          { league: competition.leagueId, season: competition.season },
          1800,
          noCache,
        )
      ).response,
    );

  // Precalculado por el cron (/api/cron/refresh-sports-cache) — con 9
  // competiciones, dejar esto solo en manos del TTL de cada visitante hace
  // que un pico de tráfico (o un bot) pueda agotar la cuota diaria en
  // minutos. Cae a la llamada en vivo si el cron no ha corrido o está viejo.
  // `forceLive` lo usa el propio cron para refrescar el caché en vez de
  // leerlo — con `noCache` también hasta el propio `get()`, sin eso seguiría
  // sirviendo lo que unstable_cache tuviera guardado para esa URL exacta
  // (incluido un fallo cacheado durante una caída de la API).
  if (opts.forceLive) return fetchLive(true);
  return cachedOrLive(standingsCacheKey(competition), 2400, () => fetchLive());
}

/**
 * Clasificación del Mundial 2026 agrupada (Group A..L). Durante el torneo el
 * cron de ingesta y este caché mantienen la tabla fresca.
 */
export async function getWorldCupStandings(): Promise<WcGroup[]> {
  return (await getCompetitionStandings(WORLD_CUP_2026)) as WcGroup[];
}

/**
 * Próximas N fixturas de una competición. Cachea 30 min — el calendario no
 * cambia salvo aplazamientos puntuales (ver nota de rate-limit en
 * `getCompetitionStandings`, misma razón).
 */
/** Techo de fixturas próximas que cachea el cron — cualquier `n` pedido se
 * sirve recortando este mismo caché (hoy el mayor `n` real es 12, en
 * /liga/[slug]). */
const UPCOMING_CACHE_N = 12;

/** Clave de sports_cache para las próximas fixturas de una competición
 * (siempre las UPCOMING_CACHE_N primeras — ver nota arriba). */
export function upcomingCacheKey(competition: Competition): string {
  return `upcoming:${competition.slug}${seasonSuffix(competition)}`;
}

/** Clave de sports_cache para las próximas fixturas de una liga EXTRA del
 * calendario (sin Competition propia — ver CALENDAR_EXTRA_LEAGUES). */
export function upcomingExtraCacheKey(leagueId: number): string {
  return `upcomingExtra:${leagueId}`;
}

/** Próximas fixturas de una liga extra del calendario. Mismo esquema
 * cron-primero que getCompetitionUpcomingFixtures. */
export async function getExtraLeagueUpcoming(
  entry: CalendarExtraLeague,
  n = 6,
  opts: { avisar?: AvisoPortada; forceLive?: boolean } = {},
): Promise<Fixture[]> {
  const fetchLive = async (noCache = false) =>
    respuestaPortada(
      await get<Fixture>(
        "/fixtures",
        { league: entry.leagueId, season: entry.season, next: n },
        1800,
        noCache,
      ),
      opts.avisar,
    );

  if (opts.forceLive) return fetchLive(true);
  return cachedOrLive(upcomingExtraCacheKey(entry.leagueId), 2400, () => fetchLive(), opts.avisar);
}

export async function getCompetitionUpcomingFixtures(
  competition: Competition,
  n: number,
  opts: { avisar?: AvisoPortada; forceLive?: boolean } = {},
): Promise<Fixture[]> {
  const fetchLive = async (nn: number, noCache = false) =>
    respuestaPortada(
      await get<Fixture>(
        "/fixtures",
        { league: competition.leagueId, season: competition.season, next: nn },
        1800,
        noCache,
      ),
      opts.avisar,
    );

  if (opts.forceLive) return fetchLive(UPCOMING_CACHE_N, true);

  // Precalculado por el cron — ver nota en getCompetitionStandings. Solo se
  // usa el caché cuando cubre el `n` pedido (si algún día se pide más de
  // UPCOMING_CACHE_N, cae a la llamada en vivo sin romper nada).
  if (n <= UPCOMING_CACHE_N) {
    const cached = await readCache<Fixture[]>(upcomingCacheKey(competition), 2400);
    if (cached) return cached.slice(0, n);
    // Una edición cerrada no tiene próximos partidos. El calendario ya lo
    // acredita: no esperamos una llamada vacía a la API en cada caché fría.
    if (await edicionTerminada(competition)) return [];
    return (await conUltimoBueno(upcomingCacheKey(competition), await fetchLive(n), opts.avisar)).slice(0, n);
  }
  return fetchLive(n);
}

/** Próximas N fixturas del Mundial 2026. */
export function getWorldCupUpcomingFixtures(n: number): Promise<Fixture[]> {
  return getCompetitionUpcomingFixtures(WORLD_CUP_2026, n);
}

/**
 * Fixturas FINALIZADAS de una competición, la más reciente primero. Sin `n`
 * devuelve TODAS (no solo las últimas) — se derivan del calendario completo
 * (`getCompetitionAllFixtures`, cacheado y compartido con las stats, así que
 * no gasta cuota extra) en vez del parámetro `last`, que limitaba a N y
 * dejaba fuera los resultados más antiguos.
 */
export async function getCompetitionFinishedFixtures(
  competition: Competition,
  n?: number,
  avisar?: AvisoPortada,
): Promise<Fixture[]> {
  const all = await getCompetitionAllFixtures(competition, { avisar });
  const finished = all
    .filter(isFinal)
    .sort(
      (a, b) =>
        new Date(b.fixture.date).getTime() - new Date(a.fixture.date).getTime(),
    );
  return n != null ? finished.slice(0, n) : finished;
}

export function getWorldCupFinishedFixtures(n?: number): Promise<Fixture[]> {
  return getCompetitionFinishedFixtures(WORLD_CUP_2026, n);
}

/** Líder de una estadística de jugador (goleador / asistidor / valoración). */
export type PlayerStatLeader = {
  player: {
    id: number;
    name: string;
    photo: string;
    nationality: string | null;
  };
  statistics: Array<{
    team: { id: number; name: string; logo: string };
    goals: { total: number | null; assists: number | null };
    games: {
      appearences: number | null;
      minutes: number | null;
      /** Valoración media del torneo, p. ej. "7.43". */
      rating: string | null;
    };
    /** Solo presente en los rankings de tarjetas. */
    cards?: { yellow: number | null; yellowred: number | null; red: number | null };
  }>;
};

async function topPlayers(
  path:
    | "/players/topscorers"
    | "/players/topassists"
    | "/players/topyellowcards"
    | "/players/topredcards",
  n: number,
  competition: Competition,
): Promise<PlayerStatLeader[]> {
  // 30 min: cada carga de /liga/[slug] dispara 3 de estas (scorers+assists+
  // cards) — con 9 competiciones activas, 10 min de caché ya generaba
  // ráfagas de rate-limit (429) contra la API tras cada deploy.
  const r = await get<PlayerStatLeader>(
    path,
    { league: competition.leagueId, season: competition.season },
    1800,
  );
  return r.response.slice(0, n);
}

export function getCompetitionTopScorers(
  competition: Competition,
  n = 10,
): Promise<PlayerStatLeader[]> {
  return topPlayers("/players/topscorers", n, competition);
}

export function getCompetitionTopAssists(
  competition: Competition,
  n = 10,
): Promise<PlayerStatLeader[]> {
  return topPlayers("/players/topassists", n, competition);
}

export function getCompetitionTopYellowCards(
  competition: Competition,
  n = 10,
): Promise<PlayerStatLeader[]> {
  return topPlayers("/players/topyellowcards", n, competition);
}

/** Máximos goleadores del Mundial (vacío hasta que empiece el torneo). */
export function getWorldCupTopScorers(n = 10): Promise<PlayerStatLeader[]> {
  return topPlayers("/players/topscorers", n, WORLD_CUP_2026);
}

/** Máximos asistidores del Mundial (vacío hasta que empiece el torneo). */
export function getWorldCupTopAssists(n = 10): Promise<PlayerStatLeader[]> {
  return topPlayers("/players/topassists", n, WORLD_CUP_2026);
}

/** Jugadores con más tarjetas amarillas del Mundial ("el tarjetero"). */
export function getWorldCupTopYellowCards(n = 10): Promise<PlayerStatLeader[]> {
  return topPlayers("/players/topyellowcards", n, WORLD_CUP_2026);
}

/** Evento de un partido. Solo nos interesan los goles (type === "Goal"). */
export type FixtureEvent = {
  time: { elapsed: number | null; extra: number | null };
  team: { id: number; name: string; logo: string };
  player: { id: number | null; name: string | null };
  assist: { id: number | null; name: string | null };
  type: string;
  detail: string;
};

/** Un evento de la cronología del partido (todos los tipos). */
export type TimelineEvent = {
  minute: number | null;
  extra: number | null;
  teamId: number;
  kind:
    | "goal"
    | "own_goal"
    | "penalty_goal"
    | "missed_penalty"
    | "yellow"
    | "red"
    | "sub"
    | "var_disallowed";
  playerId: number | null;
  /** Protagonista: goleador, amonestado, o el que ENTRA en un cambio. */
  player: string | null;
  /** Detalle: asistente (gol), el que SALE (cambio), o motivo (VAR). */
  detail: string | null;
};

/**
 * Cronología completa del partido (goles, tarjetas, cambios, penaltis fallados
 * y goles anulados por VAR), ordenada por minuto. Una llamada a
 * `/fixtures/events`. Vacío si el partido aún no ha empezado.
 */
/**
 * Todos los eventos de un partido: del directo en tiempo real si el partido
 * está en `partidos_directo` (va al segundo), si no de la API (una llamada
 * compartida por goles, tarjetas, cambios, notas y cronología).
 */
async function eventosPartido(id: number, revalidate: number): Promise<FixtureEvent[]> {
  const directo = await eventosDirecto(id);
  if (directo) return directo;
  return (await get<FixtureEvent>("/fixtures/events", { fixture: id }, revalidate)).response;
}

export async function getFixtureTimeline(
  id: number,
  revalidate = 60,
): Promise<TimelineEvent[]> {
  const r = { response: await eventosPartido(id, revalidate) };
  const out: TimelineEvent[] = [];
  for (const e of r.response) {
    const detail = (e.detail || "").toLowerCase();
    const base = {
      minute: e.time.elapsed,
      extra: e.time.extra ?? null,
      teamId: e.team.id,
      playerId: e.type === "subst" ? e.assist.id : e.player.id,
    };
    if (e.type === "Goal") {
      if (detail === "missed penalty") {
        out.push({ ...base, kind: "missed_penalty", player: e.player.name ?? "—", detail: null });
      } else if (detail === "own goal") {
        out.push({ ...base, kind: "own_goal", player: e.player.name ?? "—", detail: null });
      } else if (detail === "penalty") {
        out.push({ ...base, kind: "penalty_goal", player: e.player.name ?? "—", detail: "de penalti" });
      } else {
        out.push({ ...base, kind: "goal", player: e.player.name ?? "—", detail: e.assist.name ?? null });
      }
    } else if (e.type === "Card") {
      if (detail.includes("red")) {
        out.push({ ...base, kind: "red", player: e.player.name ?? "—", detail: null });
      } else if (detail.includes("second yellow")) {
        out.push({ ...base, kind: "red", player: e.player.name ?? "—", detail: "doble amarilla" });
      } else {
        out.push({ ...base, kind: "yellow", player: e.player.name ?? "—", detail: null });
      }
    } else if (e.type === "subst") {
      // En /fixtures/events de un cambio: `assist` = entra, `player` = sale.
      // Mostramos al que ENTRA como protagonista y al que sale como detalle.
      out.push({ ...base, kind: "sub", player: e.assist.name ?? "—", detail: e.player.name ?? null });
    } else if (e.type === "Var" && (detail.includes("disallow") || detail.includes("cancel"))) {
      out.push({ ...base, kind: "var_disallowed", player: e.player.name ?? "—", detail: null });
    }
  }
  return out.sort(
    (a, b) => (a.minute ?? 0) - (b.minute ?? 0) || (a.extra ?? 0) - (b.extra ?? 0),
  );
}

/**
 * Todos los partidos de una competición, con su estado. Cachea 15 min (antes
 * 5 — con 9 competiciones activas, el calendario completo entero se
 * recargaba muy seguido para "Finalizados"/bracket sin necesitarlo; los
 * partidos EN VIVO no pasan por aquí, tienen su propia caché corta en
 * `getCompetitionFixturesWindow`).
 */
/** Clave de sports_cache para el calendario completo de una competición. */
export function allFixturesCacheKey(competition: Competition): string {
  return `allFixtures:${competition.slug}${seasonSuffix(competition)}`;
}

export async function getCompetitionAllFixtures(
  competition: Competition,
  opts: { avisar?: AvisoPortada; forceLive?: boolean } = {},
): Promise<Fixture[]> {
  const fetchLive = async (noCache = false) =>
    respuestaPortada(
      await get<Fixture>(
        "/fixtures",
        { league: competition.leagueId, season: competition.season },
        // 30 min (antes 15): calendario completo de la temporada — cambia solo
        // por aplazamientos puntuales. Respalda getCompetitionFinishedFixtures,
        // llamada desde portada Y /liga/[slug] — bajar su frecuencia a la mitad
        // recorta el fan-out de 9 competiciones sin perder frescura relevante.
        1800,
        noCache,
      ),
      opts.avisar,
    );

  // Precalculado por el cron — ver nota en getCompetitionStandings.
  if (opts.forceLive) return fetchLive(true);
  return cachedOrLive(allFixturesCacheKey(competition), 2400, () => fetchLive(), opts.avisar);
}

export function getWorldCupAllFixtures(): Promise<Fixture[]> {
  return getCompetitionAllFixtures(WORLD_CUP_2026);
}

/** Una ronda del cuadro de eliminatorias. */
export type BracketRound = {
  label: string;
  fixtures: Fixture[];
  /** Nº de cruces "por definir" cuando la ronda aún no tiene fixtures. */
  placeholders: number;
};

/**
 * Cuadro de eliminatorias a partir de todos los fixtures de la competición y
 * su `KoStructureEntry[]` (distinta por competición — nº de rondas y equipos
 * varía). Siempre devuelve todas las rondas de la estructura: las que ya
 * tienen partidos con sus fixtures, y las futuras (aún sin sorteo) con
 * `placeholders` = nº de cruces "por definir".
 */
export function competitionBracket(
  fixtures: Fixture[],
  koStructure: KoStructureEntry[],
): BracketRound[] {
  const byKickoff = (a: Fixture, b: Fixture) =>
    new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime();
  return koStructure.map(({ label, re, slots }) => {
    const fx = fixtures
      .filter((f) => re.test((f.league.round ?? "").trim()))
      .sort(byKickoff);
    return {
      label,
      fixtures: fx,
      placeholders: fx.length === 0 ? slots : 0,
    };
  });
}

export function knockoutBracket(fixtures: Fixture[]): BracketRound[] {
  return competitionBracket(fixtures, WORLD_CUP_2026.koStructure!);
}

/**
 * Historial de un equipo: sus últimos N partidos jugados y los próximos M
 * (cualquier competición — amistosos, Mundial, etc., como en la ficha de la
 * selección). Deriva el nombre/escudo del equipo de las propias fixturas para
 * no gastar una llamada extra a `/teams`. Caché alta (30 min) — un equipo juega
 * cada varios días, así que no hace falta refrescar seguido y ahorra quota.
 */
/** Claves de sports_cache para el historial de un equipo — exportadas para
 * que el cron escriba bajo las mismas claves que lee esta función. Solo se
 * usan para la combinación exacta que pide el calendario de la portada
 * (equipos destacados); otras combinaciones (ficha de equipo) no se cachean
 * y siguen yendo en vivo tal cual siempre. */
export function teamFixturesLastCacheKey(teamId: number, last: number): string {
  return `teamFixturesLast:${teamId}:${last}`;
}
export function teamFixturesNextCacheKey(teamId: number, next: number): string {
  return `teamFixturesNext:${teamId}:${next}`;
}

export async function getTeamFixtures(
  teamId: number,
  opts: {
    last?: number;
    next?: number;
    revalidate?: number;
    avisar?: AvisoPortada;
    forceLive?: boolean;
  } = {},
): Promise<{
  team: { id: number; name: string; logo: string } | null;
  recent: Fixture[];
  upcoming: Fixture[];
}> {
  const last = opts.last ?? 20;
  const next = opts.next ?? 5;
  const rv = opts.revalidate ?? 1800;

  const fetchLast = async (noCache = false) =>
    (await get<Fixture>("/fixtures", { team: teamId, last }, rv, noCache)).response;
  const fetchNext = async (noCache = false) =>
    respuestaPortada(await get<Fixture>("/fixtures", { team: teamId, next }, rv, noCache), opts.avisar);

  // Precalculado por el cron para la combinación exacta que usa el
  // calendario de la portada (equipos destacados) — ver nota en
  // getCompetitionStandings. Otras combinaciones (ficha de equipo) caen a
  // la llamada en vivo tal cual siempre.
  const [recentRaw, upcomingRaw] = opts.forceLive
    ? await Promise.all([last > 0 ? fetchLast(true) : [], next > 0 ? fetchNext(true) : []])
    : await Promise.all([
        last > 0 ? cachedOrLive(teamFixturesLastCacheKey(teamId, last), 2400, () => fetchLast()) : [],
        next > 0 ? cachedOrLive(teamFixturesNextCacheKey(teamId, next), 2400, () => fetchNext(), opts.avisar) : [],
      ]);

  const recent = recentRaw.sort(
    (a, b) =>
      new Date(b.fixture.date).getTime() - new Date(a.fixture.date).getTime(),
  );
  const upcoming = upcomingRaw.sort(
    (a, b) =>
      new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime(),
  );

  let team: { id: number; name: string; logo: string } | null = null;
  for (const f of [...recent, ...upcoming]) {
    const side =
      f.teams.home.id === teamId
        ? f.teams.home
        : f.teams.away.id === teamId
          ? f.teams.away
          : null;
    if (side) {
      team = { id: teamId, name: side.name, logo: side.logo };
      break;
    }
  }

  return { team, recent, upcoming };
}

/** Un tramo de minutos (p. ej. "46-60") con total y % de goles/tarjetas. */
export type MinuteBucket = { total: number | null; percentage: string | null };
export type MinuteMap = Record<string, MinuteBucket>;

/**
 * Perfil de temporada de un equipo (endpoint `/teams/statistics`): forma,
 * balance, goles a favor/en contra por tramos de minutos, vallas invictas,
 * mayor racha, formación más usada, penaltis y tarjetas.
 */
export type TeamSeasonStats = {
  league: { id: number; name: string; season: number; logo: string };
  team: { id: number; name: string; logo: string };
  form: string | null;
  fixtures: {
    played: { home: number; away: number; total: number };
    wins: { home: number; away: number; total: number };
    draws: { home: number; away: number; total: number };
    loses: { home: number; away: number; total: number };
  };
  goals: {
    for: {
      total: { home: number; away: number; total: number };
      average: { home: string; away: string; total: string };
      minute: MinuteMap;
    };
    against: {
      total: { home: number; away: number; total: number };
      average: { home: string; away: string; total: string };
      minute: MinuteMap;
    };
  };
  biggest: {
    streak: { wins: number; draws: number; loses: number };
    wins: { home: string | null; away: string | null };
    loses: { home: string | null; away: string | null };
    goals: {
      for: { home: number; away: number };
      against: { home: number; away: number };
    };
  };
  clean_sheet: { home: number; away: number; total: number };
  failed_to_score: { home: number; away: number; total: number };
  penalty: {
    scored: { total: number; percentage: string | null };
    missed: { total: number; percentage: string | null };
    total: number;
  };
  lineups: { formation: string; played: number }[];
  cards: { yellow: MinuteMap; red: MinuteMap };
};

/**
 * Estadísticas de temporada de un equipo. Por defecto, del Mundial 2026.
 * `/teams/statistics` devuelve un OBJETO (no un array), así que distinguimos
 * éxito (objeto) de fallo/vacío (`get` devuelve `[]`) → null. Caché 30 min:
 * cambia como mucho tras cada partido de la selección.
 */
export async function getTeamStatistics(
  teamId: number,
  opts: { league?: number; season?: number; revalidate?: number } = {},
): Promise<TeamSeasonStats | null> {
  const league = opts.league ?? WORLD_CUP.leagueId;
  const season = opts.season ?? WORLD_CUP.season;
  const rv = opts.revalidate ?? 1800;
  const r = await get<TeamSeasonStats>(
    "/teams/statistics",
    { league, season, team: teamId },
    rv,
  );
  const resp = r.response as unknown;
  if (!resp || Array.isArray(resp)) return null;
  return resp as TeamSeasonStats;
}

/**
 * Enfrentamientos históricos (head-to-head) entre dos equipos, el más reciente
 * primero. Cachea 1 día — el historial solo cambia cuando vuelven a jugar.
 */
export async function getHeadToHead(
  teamA: number,
  teamB: number,
  opts: { last?: number; revalidate?: number } = {},
): Promise<Fixture[]> {
  const last = opts.last ?? 20;
  const r = await get<Fixture>(
    "/fixtures/headtohead",
    { h2h: `${teamA}-${teamB}`, last },
    opts.revalidate ?? 86400,
  );
  return r.response.sort(
    (a, b) =>
      new Date(b.fixture.date).getTime() - new Date(a.fixture.date).getTime(),
  );
}

/** Un único partido por id (para la página de detalle). null si no existe. */
export async function getFixtureById(
  id: number,
  revalidate = 300,
): Promise<Fixture | null> {
  const [r, directo] = await Promise.all([
    get<Fixture>("/fixtures", { id }, revalidate),
    filasDirecto(),
  ]);
  const f = r.response[0] ?? null;
  const d = directo.get(id);
  // Marcador, minuto y estado del directo en tiempo real si lo hay.
  if (f) return superponer(f, d);
  // La API no lo ha dado (rate limit por minuto, corte, timeout): si está en
  // juego, la tabla del directo tiene el partido ENTERO (`live=all` trae lo
  // mismo que `?id=`). Sin esto, la ficha daba 404 en pleno partido: pasó el
  // 13-oct con Viking-Bayern, Arsenal-Lille y Villarreal-Napoli en la 2ª parte.
  return d ? equiposEnEspanol(d) : null;
}

/** Un partido del calendario guardado de la competición (sports_cache, lo
 * mantiene el cron), sin llamar a la API. Respaldo de la ficha cuando la API
 * no contesta: el partido existe y se pinta con lo que se sabe, en vez de un
 * 404 que además haría a Google borrar la página. */
export async function partidoDelCalendario(
  c: Competition,
  fixtureId: number,
): Promise<Fixture | null> {
  const fx = (await calendarioGuardado(c)).find((f) => f.fixture.id === fixtureId);
  return fx ? superponer(fx, (await filasDirecto()).get(fixtureId)) : null;
}

/** Estadísticas por equipo de un partido (posesión, tiros, xG, paradas, …). */
export type TeamStatistics = {
  team: { id: number; name: string; logo: string };
  statistics: { type: string; value: number | string | null }[];
};
export async function getFixtureStatistics(
  id: number,
  revalidate = 300,
  /** true → salta la caché (borrador post-partido: podía traer las del descanso). */
  noCache = false,
): Promise<TeamStatistics[]> {
  const r = await get<TeamStatistics>(
    "/fixtures/statistics",
    { fixture: id },
    revalidate,
    noCache,
  );
  return r.response;
}

/** Un gol de un partido, derivado de los eventos (orden cronológico). */
export type FixtureGoal = {
  minute: number | null;
  /** Equipo al que sube el gol al marcador. En el autogol, el API ya pone el
   * equipo beneficiado (el rival del que lo marca): comprobado el 24-oct con
   * 15 autogoles de LaLiga y la liga saudí. */
  teamId: number;
  player: string;
  /** "Normal Goal" | "Penalty" | "Own Goal". */
  detail: string;
  /** Asistente del gol, si lo hay. */
  assist: string | null;
  /** Id del jugador en API-Football (para su nombre "conocido" de la plantilla). */
  playerId?: number | null;
  /** Id del asistente (goleadores al día, `goleadores-al-dia.ts`). */
  assistId?: number | null;
};
export async function getFixtureGoals(
  id: number,
  revalidate = 600,
): Promise<FixtureGoal[]> {
  // Todos los eventos del partido (una llamada compartida con tarjetas,
  // cambios y notas, 13-oct) y aquí se quedan solo los goles.
  const r = { response: await eventosPartido(id, revalidate) };
  return goalsFromEvents(r.response);
}

export function goalsFromEvents(events: FixtureEvent[]): FixtureGoal[] {
  return events
    .filter((e) => e.type === "Goal" && e.detail !== "Missed Penalty")
    .map((e) => ({
      minute: e.time.elapsed,
      teamId: e.team.id,
      player: e.player.name ?? "—",
      detail: e.detail,
      assist: e.assist?.name ?? null,
      playerId: e.player.id ?? null,
      assistId: e.assist?.id ?? null,
    }))
    .sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
}

/**
 * Descarta "goles fantasma": un gol anulado por VAR que el proveedor todavía
 * lista como evento, o eventos y marcador desincronizados en directo. Reconcilia
 * contra el marcador REAL (`goals.home/away`, la fuente autoritativa): si un
 * equipo tiene más goles-evento que goles en el marcador, se quitan los más
 * recientes hasta cuadrar. `teamId` ya es el equipo beneficiado, también en
 * el autogol.
 */
export function reconcileGoals(
  goals: FixtureGoal[],
  opts: {
    homeId: number;
    awayId: number;
    scoreHome: number | null;
    scoreAway: number | null;
  },
): FixtureGoal[] {
  const { homeId, awayId, scoreHome, scoreAway } = opts;
  if (scoreHome == null || scoreAway == null) return goals;

  const benef = (g: FixtureGoal): number => g.teamId;
  const limit: Record<number, number> = { [homeId]: scoreHome, [awayId]: scoreAway };
  const count: Record<number, number> = { [homeId]: 0, [awayId]: 0 };

  // De más antiguo a más nuevo: conserva hasta 'limit' por equipo beneficiado;
  // así el gol anulado (normalmente el más reciente) es el que se descarta.
  const kept = new Set<FixtureGoal>();
  for (const g of [...goals].sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0))) {
    const t = benef(g);
    if (limit[t] == null) {
      kept.add(g); // equipo inesperado: no lo tocamos
    } else if (count[t] < limit[t]) {
      count[t]++;
      kept.add(g);
    }
  }
  return goals.filter((g) => kept.has(g));
}

/** Una tarjeta de un partido (amarilla / roja / doble amarilla). */
export type FixtureCard = {
  minute: number | null;
  teamId: number;
  player: string;
  /** "Yellow Card" | "Red Card" | "Second Yellow card". */
  detail: string;
  /** true si supone expulsión (roja directa o segunda amarilla). */
  expulsion: boolean;
  playerId?: number | null;
};
export async function getFixtureCards(
  id: number,
  revalidate = 600,
): Promise<FixtureCard[]> {
  // Misma llamada compartida que goles, cambios y notas; aquí, las tarjetas.
  const r = { response: await eventosPartido(id, revalidate) };
  return cardsFromEvents(r.response);
}

export function cardsFromEvents(events: FixtureEvent[]): FixtureCard[] {
  return events
    .filter((e) => e.type === "Card")
    .map((e) => {
      const d = e.detail || "";
      return {
        minute: e.time.elapsed,
        teamId: e.team.id,
        player: e.player.name ?? "—",
        detail: d,
        expulsion: /red|second yellow/i.test(d),
        playerId: e.player.id ?? null,
      };
    })
    .sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
}

/** Máximo de ids que acepta `/fixtures?ids=`. */
const IDS_POR_LOTE = 20;

/**
 * Goles y tarjetas de muchos partidos a la vez: `/fixtures?ids=` trae los
 * eventos de hasta 20 partidos en UNA llamada. Antes la portada pedía goles y
 * tarjetas por separado de cada partido en juego o terminado hoy — un jueves
 * de Europa League + Conference eran ~140 llamadas a la vez, que se quedaban
 * en cola en el carril y chocaban con el límite por minuto: el marcador de la
 * portada llegó a tardar ~2 min (24-sep).
 *
 * Solo se cachea lo extraído (goles/tarjetas): la respuesta entera trae
 * alineaciones y estadísticas y pasaría del límite de 2 MB por entrada de
 * unstable_cache. Un partido que falte en el resultado (lote fallido) no
 * sale en el Map y el llamador lo trata como "sin eventos".
 */
export async function getFixturesEvents(
  ids: number[],
  revalidate: number,
): Promise<Map<number, { goals: FixtureGoal[]; cards: FixtureCard[] }>> {
  // Los que están en el directo en tiempo real salen de ahí, sin llamar.
  const directo = await filasDirecto();
  const deDirecto = new Map<number, { goals: FixtureGoal[]; cards: FixtureCard[] }>();
  for (const id of ids) {
    const ev = directo.get(id)?.events;
    if (ev) deDirecto.set(id, { goals: goalsFromEvents(ev), cards: cardsFromEvents(ev) });
  }
  const unicos = [...new Set(ids)].filter((id) => !deDirecto.has(id)).sort((a, b) => a - b);
  const lotes: number[][] = [];
  for (let i = 0; i < unicos.length; i += IDS_POR_LOTE) {
    lotes.push(unicos.slice(i, i + IDS_POR_LOTE));
  }

  const resultados = await Promise.all(
    lotes.map((lote) => {
      const idsParam = lote.join("-");
      const url = new URL(BASE + "/fixtures");
      url.searchParams.set("ids", idsParam);
      // null = fallo (se cachea igual, para no repetir la llamada en cada
      // visita durante una caída; ver `get()`).
      const pedir = async () => {
        try {
          const r = await rawGet<{ fixture: { id: number }; events?: FixtureEvent[] }>(
            url.toString(),
            "/fixtures",
            `ids=${idsParam}`,
          );
          return r.response.map((f) => ({
            id: f.fixture.id,
            goals: goalsFromEvents(f.events ?? []),
            cards: cardsFromEvents(f.events ?? []),
          }));
        } catch {
          return null;
        }
      };
      return (async () => {
        const res = await unstable_cache(pedir, ["apif-eventos-lote", idsParam], {
          revalidate,
        })().catch(() => null);
        if (res !== null || revalidate <= FAILURE_RETRY_S) return res ?? [];
        // Igual que `get()`: un éxito dura su TTL, un fallo se reintenta cada
        // FAILURE_RETRY_S con clave por ventana de tiempo.
        const ventana = Math.floor(Date.now() / (FAILURE_RETRY_S * 1000));
        const r2 = await unstable_cache(
          pedir,
          ["apif-eventos-lote-retry", idsParam, String(ventana)],
          { revalidate: FAILURE_RETRY_S },
        )().catch(() => null);
        return r2 ?? [];
      })();
    }),
  );

  const out = new Map(resultados.flat().map((r) => [r.id, { goals: r.goals, cards: r.cards }]));
  for (const [id, ev] of deDirecto) out.set(id, ev);
  return out;
}

/** Evento notable que NO cuenta en el marcador: penalti fallado o gol anulado. */
export type FixtureNote = {
  minute: number | null;
  teamId: number;
  player: string;
  kind: "missed_penalty" | "disallowed_goal";
  playerId?: number | null;
};

/**
 * Eventos "de más" que conviene mostrar aunque no sumen al marcador: penaltis
 * fallados (type=Goal, detail "Missed Penalty") y goles anulados por VAR
 * (type=Var, detail con "disallowed"/"cancelled"). Una llamada a
 * /fixtures/events (todos los tipos), con clave de caché propia. Vacío si no hay.
 */
export async function getFixtureNotes(
  id: number,
  revalidate = 600,
): Promise<FixtureNote[]> {
  const r = { response: await eventosPartido(id, revalidate) };
  const notes: FixtureNote[] = [];
  for (const e of r.response) {
    const d = (e.detail || "").toLowerCase();
    if (e.type === "Goal" && d === "missed penalty") {
      notes.push({
        minute: e.time.elapsed,
        teamId: e.team.id,
        player: e.player.name ?? "—",
        kind: "missed_penalty",
        playerId: e.player.id ?? null,
      });
    } else if (
      e.type === "Var" &&
      (d.includes("disallow") || d.includes("cancel"))
    ) {
      notes.push({
        minute: e.time.elapsed,
        teamId: e.team.id,
        player: e.player.name ?? "—",
        kind: "disallowed_goal",
      });
    }
  }
  return notes.sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
}

/**
 * Clave para casar un jugador entre /events y /lineups (⚠️ sus IDs de jugador
 * NO coinciden, y los nombres varían "M. Cunha" vs "Matheus Cunha"): último
 * apellido, sin tildes, en minúscula.
 */
export function subKey(name: string | null): string {
  if (!name) return "";
  const clean = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
  const parts = clean.split(/\s+/);
  return parts[parts.length - 1] || clean;
}

/** Claves de quienes ENTRARON y SALIERON en los cambios del partido: "#id"
 * del jugador o, si el API no trae id, su apellido (`subKey`). Se consultan
 * con `enCambios`. */
export type FixtureSubs = {
  inKeys: string[];
  outKeys: string[];
  /** Minuto de cada cambio ("63'", "90+2'") por la misma clave (17-oct,
   * pedido del dueño: verlo junto a la flecha). */
  minutos?: Record<string, string>;
};

/**
 * Cambios del partido (type=subst). ⚠️ En API-Football, `player` es quien SALE
 * (titular) y `assist` quien ENTRA (del banco).
 *
 * Por id, no por apellido (13-oct): los ids SÍ casan con /lineups (verificado
 * con el Barça–Getafe), y los nombres de los eventos son los completos
 * ("Pablo Martín Páez Gavira", "Fermín López", "David Cordón Mancha") frente
 * a los cortos de la alineación ("Gavi", "Fermin", "Davinchi"): por apellido
 * no casaban y a varios suplentes les faltaba la flecha.
 */
export async function getFixtureSubs(
  id: number,
  revalidate = 600,
): Promise<FixtureSubs> {
  const r = { response: await eventosPartido(id, revalidate) };
  const inKeys: string[] = [];
  const outKeys: string[] = [];
  const minutos: Record<string, string> = {};
  for (const e of r.response) {
    if (e.type !== "subst") continue;
    const entra = e.assist?.id != null ? `#${e.assist.id}` : subKey(e.assist?.name ?? null);
    const sale = e.player?.id != null ? `#${e.player.id}` : subKey(e.player?.name ?? null);
    const min =
      e.time.elapsed != null
        ? `${e.time.elapsed}${e.time.extra ? `+${e.time.extra}` : ""}'`
        : null;
    if (entra) {
      inKeys.push(entra);
      if (min) minutos[entra] = min;
    }
    if (sale) {
      outKeys.push(sale);
      if (min) minutos[sale] = min;
    }
  }
  return { inKeys, outKeys, minutos };
}

/** ¿Está este jugador entre los que entraron/salieron? Por id y, solo si el
 * cambio no traía id, por apellido. */
export function enCambios(
  keys: Set<string>,
  p: { id: number | null; name: string | null },
): boolean {
  return (p.id != null && keys.has(`#${p.id}`)) || keys.has(subKey(p.name));
}

/** Minuto del cambio de este jugador ("63'"), o null. */
export function minutoCambio(
  minutos: Record<string, string> | undefined,
  p: { id: number | null; name: string | null },
): string | null {
  if (!minutos) return null;
  return (p.id != null ? minutos[`#${p.id}`] : undefined) ?? minutos[subKey(p.name)] ?? null;
}

/** Un cambio con minuto y nombres (para la ficha visual del partido). */
export type FixtureSubEvent = {
  minute: number | null;
  extra: number | null;
  teamId: number;
  /** quien ENTRA (`assist` del API) */
  inName: string | null;
  inId: number | null;
  /** quien SALE (`player` del API) */
  outName: string | null;
  outId: number | null;
};

/** Cambios del partido con minuto, en orden cronológico. Misma llamada (y
 * misma caché) que `getFixtureSubs`: no gasta cuota extra. */
export async function getFixtureSubEvents(
  id: number,
  revalidate = 600,
): Promise<FixtureSubEvent[]> {
  const r = { response: await eventosPartido(id, revalidate) };
  return r.response
    .filter((e) => e.type === "subst")
    .map((e) => ({
      minute: e.time.elapsed,
      extra: e.time.extra,
      teamId: e.team.id,
      inName: e.assist?.name ?? null,
      inId: e.assist?.id ?? null,
      outName: e.player?.name ?? null,
      outId: e.player?.id ?? null,
    }))
    .sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
}

/** Estadística detallada de un jugador en un partido (nulos = no registrado). */
export type PlayerMatchStats = {
  shotsTotal: number | null;
  shotsOn: number | null;
  passesTotal: number | null;
  passesKey: number | null;
  passesAcc: number | null;
  tackles: number | null;
  interceptions: number | null;
  duelsTotal: number | null;
  duelsWon: number | null;
  dribblesAttempts: number | null;
  dribblesSuccess: number | null;
  foulsDrawn: number | null;
  foulsCommitted: number | null;
  saves: number | null;
  yellow: number;
  red: number;
  /** Penaltis marcados y fallados por el jugador, y parados (portero). */
  penScored: number;
  penMissed: number;
  penSaved: number;
};

/** Valoración (y datos) de un jugador en un partido. */
export type PlayerRating = {
  id: number;
  name: string;
  photo: string | null;
  rating: number | null;
  /** Código del API: G / D / M / F. */
  position: string | null;
  minutes: number | null;
  number: number | null;
  captain: boolean;
  goals: number;
  assists: number;
  stats: PlayerMatchStats;
};
export type TeamPlayers = {
  team: { id: number; name: string; logo: string };
  players: PlayerRating[];
};

type RawPlayerStat = {
  games: {
    minutes: number | null;
    number: number | null;
    position: string | null;
    rating: string | null;
    captain: boolean | null;
  };
  shots: { total: number | null; on: number | null };
  goals: {
    total: number | null;
    assists: number | null;
    saves: number | null;
  };
  passes: { total: number | null; key: number | null; accuracy: number | string | null };
  tackles: { total: number | null; interceptions: number | null };
  duels: { total: number | null; won: number | null };
  dribbles: { attempts: number | null; success: number | null };
  fouls: { drawn: number | null; committed: number | null };
  cards: { yellow: number | null; red: number | null };
  penalty?: { scored?: number | null; missed: number | null; saved: number | null } | null;
};

type FixturePlayersResponse = {
  team: { id: number; name: string; logo: string };
  players: Array<{
    player: { id: number; name: string; photo: string | null };
    statistics: RawPlayerStat[];
  }>;
};

function numOrNull(v: number | string | null | undefined): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/** Valoraciones y estadísticas de los jugadores con nota. Caché 600s. */
export async function getFixturePlayers(id: number, revalidate = 600, noCache = false): Promise<TeamPlayers[]> {
  return (await getFixturePlayersTodos(id, revalidate, noCache)).map((t) => ({
    ...t,
    players: t.players.filter((p) => p.rating != null),
  }));
}

/** Incluye también a los suplentes sin nota; comparte llamada, caché y archivo. */
export async function getFixturePlayersTodos(id: number, revalidate = 600, noCache = false): Promise<TeamPlayers[]> {
  const r = await get<FixturePlayersResponse>(
    "/fixtures/players",
    { fixture: id },
    revalidate,
    noCache,
  );
  return mapearFixturePlayers(r.response);
}

function mapearFixturePlayers(respuesta: FixturePlayersResponse[]): TeamPlayers[] {
  return respuesta.map((t) => ({
    team: t.team,
    players: t.players
      .map((p) => {
        const s = p.statistics[0];
        const rating = numOrNull(s?.games.rating ?? null);
        return {
          id: p.player.id,
          name: p.player.name,
          photo: p.player.photo ?? null,
          rating,
          position: s?.games.position ?? null,
          minutes: s?.games.minutes ?? null,
          number: s?.games.number ?? null,
          captain: s?.games.captain ?? false,
          goals: s?.goals.total ?? 0,
          assists: s?.goals.assists ?? 0,
          stats: {
            shotsTotal: numOrNull(s?.shots.total),
            shotsOn: numOrNull(s?.shots.on),
            passesTotal: numOrNull(s?.passes.total),
            passesKey: numOrNull(s?.passes.key),
            passesAcc: numOrNull(s?.passes.accuracy),
            tackles: numOrNull(s?.tackles.total),
            interceptions: numOrNull(s?.tackles.interceptions),
            duelsTotal: numOrNull(s?.duels.total),
            duelsWon: numOrNull(s?.duels.won),
            dribblesAttempts: numOrNull(s?.dribbles.attempts),
            dribblesSuccess: numOrNull(s?.dribbles.success),
            foulsDrawn: numOrNull(s?.fouls.drawn),
            foulsCommitted: numOrNull(s?.fouls.committed),
            saves: numOrNull(s?.goals.saves),
            yellow: s?.cards.yellow ?? 0,
            red: s?.cards.red ?? 0,
            penScored: s?.penalty?.scored ?? 0,
            penMissed: s?.penalty?.missed ?? 0,
            penSaved: s?.penalty?.saved ?? 0,
          },
        };
      })
      .sort((a, b) => (b.rating ?? -Infinity) - (a.rating ?? -Infinity)),
  }));
}

/** Agregado de un jugador en TODO el Mundial (no de un partido). */
export type PlayerSeason = {
  id: number;
  /** Temporada de la que son ESTOS datos. No tiene por qué ser la actual: si
   * el jugador ya no está en la competición, se cae a una archivada (ver
   * `getPlayerSeasonStats`) y la ficha tiene que decirlo, o miente. */
  season: number;
  name: string;
  photo: string | null;
  age: number | null;
  nationality: string | null;
  /** Biografía: la API la devuelve siempre y hasta ahora se tiraba. */
  birthDate: string | null;
  birthPlace: string | null;
  heightCm: string | null;
  weightKg: string | null;
  injured: boolean;
  team: { name: string; logo: string } | null;
  position: string | null;
  appearances: number | null;
  lineups: number | null;
  minutes: number | null;
  rating: number | null;
  goals: number;
  assists: number;
  shotsTotal: number | null;
  shotsOn: number | null;
  passesTotal: number | null;
  passesKey: number | null;
  passesAcc: number | null;
  dribblesAttempts: number | null;
  dribblesSuccess: number | null;
  duelsTotal: number | null;
  duelsWon: number | null;
  tackles: number | null;
  interceptions: number | null;
  foulsDrawn: number | null;
  foulsCommitted: number | null;
  yellow: number;
  red: number;
  penaltyScored: number | null;
  penaltyMissed: number | null;
};

type PlayerSeasonResponse = {
  player: {
    id: number;
    name: string;
    photo: string | null;
    age: number | null;
    nationality: string | null;
    birth?: { date: string | null; place: string | null; country: string | null };
    height?: string | null;
    weight?: string | null;
    injured?: boolean;
  };
  statistics: Array<{
    team: { name: string; logo: string };
    games: {
      appearences: number | null;
      lineups: number | null;
      minutes: number | null;
      position: string | null;
      rating: string | null;
    };
    shots: { total: number | null; on: number | null };
    goals: { total: number | null; assists: number | null };
    passes: { total: number | null; key: number | null; accuracy: number | string | null };
    tackles: { total: number | null; interceptions: number | null };
    duels: { total: number | null; won: number | null };
    dribbles: { attempts: number | null; success: number | null };
    fouls: { drawn: number | null; committed: number | null };
    cards: { yellow: number | null; yellowred: number | null; red: number | null };
    penalty: { scored: number | null; missed: number | null };
  }>;
};

/** Estadísticas agregadas de un jugador en el Mundial 2026. Caché 10 min. */
export async function getPlayerSeasonStats(
  id: number,
  competition: Competition = WORLD_CUP_2026,
): Promise<PlayerSeason | null> {
  // Igual que el buscador: en pretemporada la season actual está vacía →
  // caemos a las archivadas para que la ficha muestre datos igualmente.
  //
  // ⚠️ Ese respaldo también salta cuando el jugador SE HA IDO de la
  // competición (Lewandowski, que pasó del Barça al Chicago Fire): entonces
  // devuelve su última temporada aquí, con el equipo de entonces. Quien pinte
  // esto DEBE mirar `season` y etiquetarlo, o estará afirmando que juega
  // donde ya no juega.
  const seasons = [competition.season, ...(competition.archivedSeasons ?? [])];
  for (const season of seasons) {
    const r = await get<PlayerSeasonResponse>(
      "/players",
      { id, league: competition.leagueId, season },
      600,
    );
    const p = r.response[0];
    const s = p?.statistics[0];
    if (!p || !s) continue;
    return {
      id: p.player.id,
      season,
      name: p.player.name,
      photo: p.player.photo ?? null,
      age: p.player.age ?? null,
      nationality: p.player.nationality ?? null,
      birthDate: p.player.birth?.date ?? null,
      birthPlace: [p.player.birth?.place, p.player.birth?.country]
        .filter(Boolean)
        .join(", ") || null,
      heightCm: p.player.height ?? null,
      weightKg: p.player.weight ?? null,
      injured: p.player.injured ?? false,
      team: s.team ? { name: s.team.name, logo: s.team.logo } : null,
      position: s.games?.position ?? null,
      appearances: s.games?.appearences ?? null,
      lineups: s.games?.lineups ?? null,
      minutes: s.games?.minutes ?? null,
      rating: numOrNull(s.games?.rating ?? null),
      goals: s.goals?.total ?? 0,
      assists: s.goals?.assists ?? 0,
      shotsTotal: numOrNull(s.shots?.total),
      shotsOn: numOrNull(s.shots?.on),
      passesTotal: numOrNull(s.passes?.total),
      passesKey: numOrNull(s.passes?.key),
      passesAcc: numOrNull(s.passes?.accuracy),
      dribblesAttempts: numOrNull(s.dribbles?.attempts),
      dribblesSuccess: numOrNull(s.dribbles?.success),
      duelsTotal: numOrNull(s.duels?.total),
      duelsWon: numOrNull(s.duels?.won),
      tackles: numOrNull(s.tackles?.total),
      interceptions: numOrNull(s.tackles?.interceptions),
      foulsDrawn: numOrNull(s.fouls?.drawn),
      foulsCommitted: numOrNull(s.fouls?.committed),
      yellow: s.cards?.yellow ?? 0,
      red: (s.cards?.red ?? 0) + (s.cards?.yellowred ?? 0),
      penaltyScored: numOrNull(s.penalty?.scored),
      penaltyMissed: numOrNull(s.penalty?.missed),
    };
  }
  return null;
}

/** Palmarés, fichajes y lesiones/sanciones de un jugador (ficha ampliada). */
export type PlayerTrophyGroup = {
  league: string;
  country: string | null;
  /** Años ganados, del más reciente al más antiguo. */
  seasons: string[];
};
export type PlayerTransfer = {
  date: string | null;
  /** Monto o tipo tal cual lo da el API: "€ 45M", "Loan", "Free", "N/A". */
  type: string | null;
  /** Precio en euros de Transfermarkt (tm_traspasos), si se pudo casar. Manda
   * sobre el de `type`: API-Football casi nunca lo trae. */
  importe?: number | null;
  teamIn: { name: string; logo: string } | null;
  teamOut: { name: string; logo: string } | null;
};
export type PlayerExtras = {
  trophies: PlayerTrophyGroup[];
  transfers: PlayerTransfer[];
};

/** Año "ganado" de una temporada: "2014/2015" → "2015", "2024" → "2024". */
function seasonYear(season: string | null | undefined): string {
  if (!season || typeof season !== "string") return "";
  const years = season.match(/\d{4}/g);
  return years ? years[years.length - 1] : season;
}

type TrophyResp = { league: string; country: string; season: string; place: string };
type TransferResp = {
  transfers: Array<{
    date: string | null;
    type: string | null;
    teams: {
      in: { name: string; logo: string } | null;
      out: { name: string; logo: string } | null;
    };
  }>;
};

/**
 * Datos de carrera de un jugador: palmarés (títulos primero) y últimos
 * fichajes. Las lesiones (/sidelined) se dejaron de pedir el 19-dic-2026: no
 * estaban al día. Dos endpoints en paralelo, cada uno
 * tolerante a fallo. Caché 1 día — son datos históricos que cambian poco.
 */
export async function getPlayerExtras(id: number): Promise<PlayerExtras> {
  const rv = 86400;
  const [tro, tra] = await Promise.all([
    get<TrophyResp>("/trophies", { player: id }, rv).catch(() => ({ response: [] as TrophyResp[] })),
    get<TransferResp>("/transfers", { player: id }, rv).catch(() => ({ response: [] as TransferResp[] })),
  ]);

  // Agrupamos los títulos por competición: en vez de repetir "Champions League"
  // por cada año, una entrada con todos los años ganados entre paréntesis.
  const byLeague = new Map<string, PlayerTrophyGroup>();
  for (const t of tro.response ?? []) {
    if (!/winner/i.test(t.place)) continue;
    const g =
      byLeague.get(t.league) ??
      { league: t.league, country: t.country ?? null, seasons: [] as string[] };
    const yr = seasonYear(t.season);
    if (yr && !g.seasons.includes(yr)) g.seasons.push(yr);
    byLeague.set(t.league, g);
  }
  const trophies: PlayerTrophyGroup[] = [...byLeague.values()]
    .map((g) => ({ ...g, seasons: g.seasons.sort((a, b) => b.localeCompare(a)) }))
    .sort((a, b) => b.seasons.length - a.seasons.length);

  // El API no los da ordenados (19-dic: el último de Lewandowski salía al
  // final): del más reciente al más antiguo antes de quedarnos con 5.
  const transfers: PlayerTransfer[] = [...((tra.response?.[0] as TransferResp | undefined)?.transfers ?? [])]
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .slice(0, 5)
    .map((t) => ({
      date: t.date,
      type: t.type,
      teamIn: t.teams?.in ? { name: t.teams.in.name, logo: t.teams.in.logo } : null,
      teamOut: t.teams?.out ? { name: t.teams.out.name, logo: t.teams.out.logo } : null,
    }));

  return { trophies, transfers };
}

/** Resultado de búsqueda de jugador (nombre + escudo de su selección). */
export type PlayerSearchResult = {
  id: number;
  name: string;
  photo: string | null;
  team: { name: string; logo: string } | null;
};

/**
 * Busca jugadores de una competición por nombre (endpoint `/players?search=`).
 * Requiere ≥3 caracteres. Caché 1h — el índice de jugadores cambia poco.
 *
 * ⚠️ `/players?league&season&search` solo devuelve datos de temporadas ya
 * jugadas: en PRETEMPORADA (p. ej. LaLiga season 2026 antes del 15-ago) está
 * vacío y el buscador no encontraba a nadie. Por eso probamos la season actual
 * y, si no hay resultados, caemos a las `archivedSeasons` (la anterior) —
 * los jugadores son prácticamente los mismos.
 */
export async function searchCompetitionPlayers(
  query: string,
  competition: Competition,
  n = 15,
): Promise<PlayerSearchResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const seasons = [competition.season, ...(competition.archivedSeasons ?? [])];
  for (const season of seasons) {
    const r = await get<PlayerSeasonResponse>(
      "/players",
      { league: competition.leagueId, season, search: q },
      3600,
    );
    if (r.response.length === 0) continue;
    return r.response.slice(0, n).map((p) => {
      const t = p.statistics?.[0]?.team;
      return {
        id: p.player.id,
        name: p.player.name,
        photo: p.player.photo ?? null,
        team: t ? { name: t.name, logo: t.logo } : null,
      };
    });
  }
  return [];
}

export function searchWorldCupPlayers(
  query: string,
  n = 15,
): Promise<PlayerSearchResult[]> {
  return searchCompetitionPlayers(query, WORLD_CUP_2026, n);
}

/** Un jugador de la plantilla de una selección. */
export type SquadPlayer = {
  id: number;
  name: string;
  photo: string | null;
  number: number | null;
  position: string | null;
  age: number | null;
};

type SquadResponse = {
  players: Array<{
    id: number;
    name: string;
    age: number | null;
    number: number | null;
    position: string | null;
    photo: string | null;
  }>;
};

/** Clave en `sports_cache` de la plantilla precalculada de un equipo. */
export function teamSquadCacheKey(teamId: number): string {
  return `squad:${teamId}`;
}

/**
 * Plantilla de un equipo (endpoint `/players/squads`). Ordenada por posición
 * (POR, DEF, MED, DEL) y dorsal.
 *
 * Se lee ANTES de `sports_cache`, donde el cron la deja precalculada cada 10
 * min. El motivo: la ficha de equipo dispara cinco llamadas a la vez y esta
 * era la que más se caía, porque API-Football responde con su límite POR
 * MINUTO (no la cuota diaria, que va sobrada). Como `TeamTabs` esconde las
 * pestañas cuando no hay plantilla, la de "Jugadores" aparecía y desaparecía
 * según la visita.
 *
 * Mismo patrón que resolvió el problema de cuota en el resto del sitio: el
 * coste en la API lo paga el cron, una vez, en lotes tranquilos — no cada
 * visitante.
 */
export async function getTeamSquad(teamId: number): Promise<SquadPlayer[]> {
  // Una semana: si el cron lleva días caído, una plantilla algo vieja sigue
  // siendo mejor que ninguna (y del cron caído ya avisa el vigilante).
  const precalculada = await readCache<SquadPlayer[]>(
    teamSquadCacheKey(teamId),
    60 * 60 * 24 * 7,
  );
  // Nombres como los quiere el dueño (Cubarsí, no «Pau Cubarsí Paredes»):
  // aquí, para que valga en la ficha del equipo, la pizarra y los juegos.
  const conNombres = (ps: SquadPlayer[]) =>
    ps.filter((p) => !FUERA_DE_PLANTILLA.has(p.id)).map((p) => ({ ...p, name: nombreVisible(nombreDeJugador(p.id, p.name)) }));
  if (precalculada && precalculada.length > 0) return conNombres(precalculada);
  return conNombres(await conUltimoBueno(teamSquadCacheKey(teamId), await getTeamSquadLive(teamId)));
}

/** La llamada de verdad a la API. La usa el cron (para precalcular) y la
 * ficha solo si en `sports_cache` no hay nada. */
export async function getTeamSquadLive(teamId: number): Promise<SquadPlayer[]> {
  // retryIfEmpty: un equipo siempre tiene jugadores, así que una plantilla
  // vacía es un fallo disfrazado — y con TTL de 1 día costaba la pestaña
  // entera hasta el día siguiente.
  const r = await get<SquadResponse>(
    "/players/squads",
    { team: teamId },
    86400,
    false,
    true,
  );
  const players = r.response[0]?.players ?? [];
  const order: Record<string, number> = {
    Goalkeeper: 0,
    Defender: 1,
    Midfielder: 2,
    Attacker: 3,
  };
  return players
    .map((p) => ({
      id: p.id,
      name: p.name,
      photo: p.photo ?? null,
      number: p.number ?? null,
      position: p.position ?? null,
      age: p.age ?? null,
    }))
    .sort((a, b) => {
      const po = (order[a.position ?? ""] ?? 9) - (order[b.position ?? ""] ?? 9);
      if (po !== 0) return po;
      return (a.number ?? 99) - (b.number ?? 99);
    });
}

/** Seleccionador / entrenador de un equipo. */
export type Coach = {
  id: number;
  name: string;
  nationality: string | null;
  age: number | null;
  photo: string | null;
};

type CoachCareer = {
  team: { id: number } | null;
  start: string | null;
  end: string | null;
};

type CoachResponse = {
  id: number;
  name: string;
  nationality: string | null;
  age: number | null;
  photo: string | null;
  career?: CoachCareer[];
};

/**
 * Entrenador ACTUAL de un equipo (endpoint `/coachs`). Caché 1 día.
 *
 * ⚠️ `/coachs?team=X` devuelve TODOS los entrenadores ligados al club, incluidos
 * los pasados — `response[0]` NO es necesariamente el actual (por eso salía Xavi
 * en el Barça en vez de Flick). El actual es aquél cuya etapa en ESTE equipo
 * sigue abierta (`career[].end === null`). Si ninguno tiene etapa abierta, se
 * coge el de inicio más reciente en este equipo.
 */
export async function getTeamCoach(teamId: number): Promise<Coach | null> {
  const r = await get<CoachResponse>("/coachs", { team: teamId }, 86400);
  const coaches = r.response;
  if (coaches.length === 0) return null;

  const spellsForTeam = (c: CoachResponse) =>
    (c.career ?? []).filter((e) => e.team?.id === teamId);
  const latestStart = (c: CoachResponse) =>
    spellsForTeam(c)
      .map((e) => e.start ?? "")
      .sort()
      .pop() ?? "";

  // ⚠️ API-Football a veces deja VARIAS etapas abiertas (end==null) a la vez
  // para el mismo club — verificado en el Barça: Xavi (inicio 2021) sigue
  // "abierta" ADEMÁS de Flick (2024) y R. Sánchez (2023). Por eso coger "el
  // primero con etapa abierta" devolvía a Xavi. El actual es, entre los que
  // tienen etapa abierta (o todos si ninguno la tiene), el de INICIO más
  // reciente en este equipo.
  const withOpen = coaches.filter((c) =>
    spellsForTeam(c).some((e) => e.end == null),
  );
  const pool = withOpen.length > 0 ? withOpen : coaches;
  const current =
    [...pool].sort((a, b) => latestStart(b).localeCompare(latestStart(a)))[0] ??
    coaches[0];

  const c = current;
  return {
    id: c.id,
    name: c.name,
    nationality: c.nationality ?? null,
    age: c.age ?? null,
    photo: c.photo ?? null,
  };
}

/** Un jugador del listado global (todas las plantillas del Mundial). */
export type AllPlayer = {
  id: number;
  name: string;
  photo: string | null;
  position: string | null;
  /** Id del equipo: permite reusar este listado como respaldo de una
   * plantilla concreta (ver la ficha de equipo). */
  teamId: number;
  team: { name: string; logo: string } | null;
};

/**
 * Enumera los equipos de una competición a partir de su tabla (plana o por
 * grupos). Si no tiene tabla (`standingsMode: "none"`, torneos de puro KO
 * como Copa del Rey/FA Cup/Supercopa), los deriva de todos los fixtures
 * (equipos local/visitante) en su lugar — sin esto, esas competiciones se
 * quedarían sin pestaña "Jugadores" (sin equipos que enumerar).
 */
export async function getCompetitionTeamRefs(
  competition: Competition,
): Promise<{ id: number; name: string; logo: string }[]> {
  const standings = await getCompetitionStandings(competition);
  const map = new Map<number, { id: number; name: string; logo: string }>();

  if (!standings) {
    const fixtures = await getCompetitionAllFixtures(competition);
    for (const f of fixtures) {
      if (!map.has(f.teams.home.id)) map.set(f.teams.home.id, f.teams.home);
      if (!map.has(f.teams.away.id)) map.set(f.teams.away.id, f.teams.away);
    }
    return [...map.values()];
  }

  const rows: StandingRow[] =
    competition.standingsMode === "groups"
      ? (standings as WcGroup[]).flatMap((g) => g.rows)
      : (standings as StandingRow[]);
  for (const row of rows) if (!map.has(row.team.id)) map.set(row.team.id, row.team);
  return [...map.values()];
}

/**
 * Todos los jugadores de una competición agregando las PLANTILLAS completas de
 * sus equipos (`/players/squads` → hasta 26 por equipo, a diferencia de
 * `/players` que solo trae a los que ya jugaron). Los squads se piden POR
 * LOTES de 5 para no chocar con el rate-limit (todos en paralelo devolvían
 * plantillas vacías). Cada squad va cacheado 1 día.
 */
export async function getAllCompetitionPlayers(
  competition: Competition,
): Promise<AllPlayer[]> {
  const teamRefs = await getCompetitionTeamRefs(competition);
  const teams = new Map<number, { name: string; logo: string }>();
  for (const t of teamRefs) teams.set(t.id, { name: t.name, logo: t.logo });

  const ids = [...teams.keys()];
  const result = new Map<number, SquadPlayer[]>();
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // Pide las plantillas en lotes pequeños con un respiro entre ellos para no
  // saturar el rate-limit por segundo. Solo guardamos las no vacías.
  const runBatches = async (batchIds: number[], size: number, gap: number) => {
    for (let i = 0; i < batchIds.length; i += size) {
      const chunk = batchIds.slice(i, i + size);
      const res = await Promise.all(
        chunk.map((id) =>
          getTeamSquadLive(id)
            .then((sq) => ({ id, sq }))
            .catch(() => ({ id, sq: [] as SquadPlayer[] })),
        ),
      );
      for (const { id, sq } of res) if (sq.length) result.set(id, sq);
      if (i + size < batchIds.length) await sleep(gap);
    }
  };

  await runBatches(ids, 5, 150);
  // Reintento de las selecciones que volvieron vacías (rate-limit transitorio).
  const missing = ids.filter((id) => !result.has(id));
  if (missing.length) await runBatches(missing, 3, 250);

  const seen = new Set<number>();
  const out: AllPlayer[] = [];
  for (const [id, sq] of result) {
    const team = teams.get(id) ?? null;
    for (const p of sq) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      out.push({
        id: p.id,
        name: p.name,
        photo: p.photo,
        position: p.position,
        teamId: id,
        team,
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export function getAllWorldCupPlayers(): Promise<AllPlayer[]> {
  return getAllCompetitionPlayers(WORLD_CUP_2026);
}

/** Un jugador en la alineación (con su posición en la rejilla "fila:columna"). */
export type LineupPlayer = {
  id: number;
  number: number | null;
  name: string;
  pos: string | null;
  /** "fila:columna" del API (fila 1 = portero). null si no la da. */
  grid: string | null;
};
export type LineupTeam = {
  teamId: number;
  formation: string | null;
  startXI: LineupPlayer[];
  substitutes: LineupPlayer[];
};

type RawLineupEntry = {
  player: {
    id: number;
    number: number | null;
    name: string;
    pos: string | null;
    grid: string | null;
  };
};
type LineupsResponse = {
  team: { id: number };
  formation: string | null;
  startXI: RawLineupEntry[];
  substitutes: RawLineupEntry[];
};

/** Alineaciones del partido (formación + rejilla de cada titular). Caché 600s. */
export async function getFixtureLineups(
  id: number,
  revalidate = 600,
): Promise<LineupTeam[]> {
  const r = await get<LineupsResponse>("/fixtures/lineups", { fixture: id }, revalidate);
  const map = (a: RawLineupEntry[]): LineupPlayer[] =>
    (a ?? []).map((x) => ({
      id: x.player.id,
      number: x.player.number,
      name: x.player.name,
      pos: x.player.pos,
      grid: x.player.grid,
    }));
  return r.response.map((t) => ({
    teamId: t.team.id,
    formation: t.formation,
    startXI: map(t.startXI),
    substitutes: map(t.substitutes),
  }));
}

/**
 * Goleadores, asistidores y valoraciones del Mundial desde el agregado OFICIAL
 * de API-Football (`/players/topscorers` + `/players/topassists`). Es el ranking
 * canónico y fiable: a mitad de torneo consolida en pocas horas.
 *
 * (Antes se calculaba desde los EVENTOS de cada partido para tenerlo casi en
 * vivo, pero dependía de la caché larga de eventos completos y dejaba fuera
 * goles de partidos recientes — p. ej. un hat-trick no aparecía al día
 * siguiente. Se descartó por fiabilidad; la frescura en vivo ya la dan la
 * pestaña "Marcador en vivo" y el detalle de partido.)
 */
export async function getCompetitionPlayerStats(
  competition: Competition,
  n = 10,
  /** Partidos de la competición (terminados y en vivo, con o sin eventos ya
   * adjuntos) para sumar lo que el ranking del API aún no cuenta. */
  partidos?: Promise<Array<Fixture & { ev?: { goals: FixtureGoal[]; cards?: FixtureCard[] } | null }>>,
): Promise<{
  scorers: PlayerStatLeader[];
  assists: PlayerStatLeader[];
  ratings: PlayerStatLeader[];
  cards: PlayerStatLeader[];
  adelantado: boolean;
}> {
  const [scorersApi, assistsApi, cardsAll] = await Promise.all([
    getCompetitionTopScorers(competition, 40),
    getCompetitionTopAssists(competition, 40),
    getCompetitionTopYellowCards(competition, n).catch(() => [] as PlayerStatLeader[]),
  ]);
  const alDia = partidos
    ? await alDiaConEventos(scorersApi, assistsApi, cardsAll, partidos).catch(() => null)
    : null;
  const scorersAll = alDia?.scorers ?? scorersApi;
  const assistsAll = alDia?.assists ?? assistsApi;
  const cardsAlDia = alDia?.cards ?? cardsAll;
  return {
    scorers: scorersAll.slice(0, n),
    assists: assistsAll.slice(0, n),
    ratings: ratingLeaders(scorersApi, assistsApi, n),
    cards: cardsAlDia.slice(0, n),
    adelantado: alDia?.adelantado ?? false,
  };
}

async function alDiaConEventos(
  scorers: PlayerStatLeader[],
  assists: PlayerStatLeader[],
  tarjetas: PlayerStatLeader[],
  partidosP: Promise<Array<Fixture & { ev?: { goals: FixtureGoal[]; cards?: FixtureCard[] } | null }>>,
) {
  const partidos = await partidosP;
  const pendientes = partidosPendientes([scorers, assists, tarjetas], partidos);
  if (pendientes.length === 0) return null;
  // Los del directo ya traen sus eventos; el resto, en lote. Terminados, 6 h
  // de caché: sus eventos ya no cambian y no hay que gastar cuota.
  const conEv = new Map<number, { goals: FixtureGoal[]; cards?: FixtureCard[] }>();
  // Solo valen los que traen tarjetas: los de la portada (`attachEvents`) se
  // quedan con las rojas y aquí hacen falta también las amarillas.
  for (const f of partidos) if (f.ev?.cards) conEv.set(f.fixture.id, f.ev);
  const faltan = pendientes.filter((f) => !conEv.has(f.fixture.id)).map((f) => f.fixture.id);
  const lote = faltan.length ? await getFixturesEvents(faltan, 6 * 3600) : new Map();
  return goleadoresAlDia(
    scorers,
    assists,
    pendientes.map((fx) => {
      const ev = conEv.get(fx.fixture.id) ?? lote.get(fx.fixture.id);
      const crudos = ev?.goals ?? null;
      return {
        fx,
        cards: ev?.cards ?? null,
        goals: crudos && reconcileGoals(crudos, {
          homeId: fx.teams.home.id,
          awayId: fx.teams.away.id,
          scoreHome: fx.goals.home,
          scoreAway: fx.goals.away,
        }),
      };
    }),
    tarjetas,
  );
}

export function getWorldCupPlayerStats(n = 10): Promise<{
  scorers: PlayerStatLeader[];
  assists: PlayerStatLeader[];
  ratings: PlayerStatLeader[];
  cards: PlayerStatLeader[];
}> {
  return getCompetitionPlayerStats(WORLD_CUP_2026, n);
}

/**
 * Ranking por valoración media, derivado de la unión goleadores+asistidores
 * (el API no expone un "top rated" global; esto cubre a los destacados del
 * torneo sin gastar llamadas extra).
 */
export function ratingLeaders(
  scorers: PlayerStatLeader[],
  assists: PlayerStatLeader[],
  n = 10,
): PlayerStatLeader[] {
  const byId = new Map<number, PlayerStatLeader>();
  for (const p of [...scorers, ...assists]) {
    if (!byId.has(p.player.id)) byId.set(p.player.id, p);
  }
  return [...byId.values()]
    .filter((p) => {
      const r = p.statistics[0]?.games.rating;
      return r != null && !Number.isNaN(parseFloat(r));
    })
    .sort(
      (a, b) =>
        parseFloat(b.statistics[0].games.rating!) -
        parseFloat(a.statistics[0].games.rating!),
    )
    .slice(0, n);
}

/**
 * Mejor ataque (más GF) y mejor defensa (menos GC) por selección, derivados
 * de la clasificación de grupos — cero llamadas extra. Vacíos pre-torneo.
 */
export function teamAttackDefense(groups: WcGroup[]): {
  attack: StandingRow[];
  defense: StandingRow[];
} {
  const rows = groups.flatMap((g) => g.rows);
  const played = rows.filter((r) => r.all.played > 0);
  if (played.length === 0) return { attack: [], defense: [] };
  const attack = [...played]
    .sort((a, b) => b.all.goals.for - a.all.goals.for)
    .slice(0, 5);
  const defense = [...played]
    .sort((a, b) => a.all.goals.against - b.all.goals.against)
    .slice(0, 5);
  return { attack, defense };
}

/**
 * Mejor ataque / mejor defensa del torneo COMPLETO (grupos + eliminatorias),
 * agregando goles a favor/en contra de todos los partidos TERMINADOS. La
 * clasificación (`/standings`) solo cubre la fase de grupos, así que en cuanto
 * empiezan las eliminatorias hay que derivarlo de los fixtures para no dar
 * cifras congeladas en la fase de grupos. Los penaltis (tanda) no cuentan:
 * `goals` es el marcador al final de la prórroga.
 */
export function teamAttackDefenseFromFixtures(fixtures: Fixture[]): {
  attack: StandingRow[];
  defense: StandingRow[];
} {
  type Agg = {
    team: { id: number; name: string; logo: string };
    played: number;
    gf: number;
    ga: number;
  };
  const map = new Map<number, Agg>();
  const bump = (
    team: { id: number; name: string; logo: string },
    gf: number,
    ga: number,
  ) => {
    const a =
      map.get(team.id) ??
      { team: { id: team.id, name: team.name, logo: team.logo }, played: 0, gf: 0, ga: 0 };
    a.played += 1;
    a.gf += gf;
    a.ga += ga;
    map.set(team.id, a);
  };
  for (const f of fixtures) {
    if (!isFinal(f)) continue;
    const hg = f.goals.home ?? 0;
    const ag = f.goals.away ?? 0;
    bump(f.teams.home, hg, ag);
    bump(f.teams.away, ag, hg);
  }
  const rows: StandingRow[] = [...map.values()].map((a) => ({
    rank: 0,
    team: a.team,
    points: 0,
    goalsDiff: a.gf - a.ga,
    all: {
      played: a.played,
      win: 0,
      draw: 0,
      lose: 0,
      goals: { for: a.gf, against: a.ga },
    },
    form: null,
  }));
  if (rows.length === 0) return { attack: [], defense: [] };
  const attack = [...rows].sort((a, b) => b.all.goals.for - a.all.goals.for).slice(0, 5);
  const defense = [...rows]
    .sort((a, b) => a.all.goals.against - b.all.goals.against)
    .slice(0, 5);
  return { attack, defense };
}

/** Récords agregados del torneo, derivados de los partidos ya jugados. */
export type TournamentRecords = {
  /** Partido con mayor diferencia de goles (la mayor goleada). */
  biggestWin: Fixture | null;
  /** Partido con más goles en total. */
  mostGoals: Fixture | null;
  totalGoals: number;
  matchesPlayed: number;
  /** Media de goles por partido (2 decimales al mostrar). */
  avgGoals: number;
  /** Nº de partidos resueltos en tanda de penaltis. */
  penShootouts: number;
  /** Nº de partidos sin goles (0-0 al final del tiempo reglamentario/prórroga). */
  scorelessDraws: number;
};

/**
 * Récords del Mundial a partir de los partidos TERMINADOS: mayor goleada,
 * partido con más goles, total y media, tandas de penaltis. Cero llamadas
 * extra — solo agrega los fixtures que ya tenemos.
 */
export function tournamentRecords(finished: Fixture[]): TournamentRecords {
  let biggestWin: Fixture | null = null;
  let mostGoals: Fixture | null = null;
  let totalGoals = 0;
  let penShootouts = 0;
  let scorelessDraws = 0;
  let maxMargin = -1;
  let maxTotal = -1;
  for (const f of finished) {
    const h = f.goals.home ?? 0;
    const a = f.goals.away ?? 0;
    const total = h + a;
    totalGoals += total;
    if (f.fixture.status.short === "PEN") penShootouts++;
    if (total === 0) scorelessDraws++;
    const margin = Math.abs(h - a);
    if (margin > maxMargin) {
      maxMargin = margin;
      biggestWin = f;
    }
    if (total > maxTotal) {
      maxTotal = total;
      mostGoals = f;
    }
  }
  const matchesPlayed = finished.length;
  return {
    biggestWin: maxMargin > 0 ? biggestWin : null,
    mostGoals: maxTotal > 0 ? mostGoals : null,
    totalGoals,
    matchesPlayed,
    avgGoals: matchesPlayed ? totalGoals / matchesPlayed : 0,
    penShootouts,
    scorelessDraws,
  };
}

/** Un récord de juego: el mejor registro (posesión, tiros…) y en qué partido. */
export type GameRecord = {
  fixtureId: number;
  team: { name: string; logo: string };
  rival: { name: string; logo: string };
  value: number;
  /** Marcador del partido, p. ej. "3-1". */
  score: string;
} | null;

export type GameRecords = {
  topPossession: GameRecord;
  topShots: GameRecord;
  topShotsOnTarget: GameRecord;
};

/** Lee un número de la lista de estadísticas del partido ("55%", "14"…). */
function statNum(stats: { type: string; value: number | string | null }[], re: RegExp): number | null {
  const s = stats.find((x) => re.test(x.type));
  if (!s || s.value == null) return null;
  const n = parseFloat(String(s.value).replace("%", ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * Récords de juego (más posesión, más tiros, más tiros a puerta por un equipo
 * en un partido) agregando `/fixtures/statistics` de los partidos TERMINADOS.
 * Es 1 llamada por partido → se piden POR LOTES de 6 (cacheadas 1 día, porque
 * las stats de un partido acabado no cambian).
 */
export async function getGameRecords(finished: Fixture[]): Promise<GameRecords> {
  const ids = finished.map((f) => f.fixture.id);
  const byFixture = new Map(finished.map((f) => [f.fixture.id, f]));

  const statsByFixture: { id: number; stats: TeamStatistics[] }[] = [];
  const BATCH = 6;
  for (let i = 0; i < ids.length; i += BATCH) {
    const chunk = ids.slice(i, i + BATCH);
    const res = await Promise.all(
      chunk.map((id) =>
        getFixtureStatistics(id, 86400)
          .then((stats) => ({ id, stats }))
          .catch(() => ({ id, stats: [] as TeamStatistics[] })),
      ),
    );
    statsByFixture.push(...res);
  }

  let topPossession: GameRecord = null;
  let topShots: GameRecord = null;
  let topShotsOnTarget: GameRecord = null;

  const consider = (
    current: GameRecord,
    fx: Fixture,
    teamId: number,
    teamInfo: { name: string; logo: string },
    value: number | null,
  ): GameRecord => {
    if (value == null) return current;
    if (current && value <= current.value) return current;
    const isHome = fx.teams.home.id === teamId;
    const rival = isHome ? fx.teams.away : fx.teams.home;
    return {
      fixtureId: fx.fixture.id,
      team: teamInfo,
      rival: { name: rival.name, logo: rival.logo },
      value,
      score: `${fx.goals.home ?? 0}-${fx.goals.away ?? 0}`,
    };
  };

  for (const { id, stats } of statsByFixture) {
    const fx = byFixture.get(id);
    if (!fx || stats.length === 0) continue;
    for (const t of stats) {
      const info = { name: t.team.name, logo: t.team.logo };
      topPossession = consider(topPossession, fx, t.team.id, info, statNum(t.statistics, /ball possession/i));
      topShots = consider(topShots, fx, t.team.id, info, statNum(t.statistics, /^total shots$/i));
      topShotsOnTarget = consider(topShotsOnTarget, fx, t.team.id, info, statNum(t.statistics, /shots on goal/i));
    }
  }

  return { topPossession, topShots, topShotsOnTarget };
}

/**
 * Equipo más goleador y más goleado, derivados de la clasificación de grupos.
 * Devuelve null cuando aún no se ha marcado ningún gol (pre-torneo) para que
 * la UI muestre estado vacío en lugar de un equipo arbitrario.
 */
export function teamGoalLeaders(groups: WcGroup[]): {
  mostScoring: StandingRow | null;
  mostConceded: StandingRow | null;
} {
  const rows = groups.flatMap((g) => g.rows);
  const anyGoals = rows.some(
    (r) => r.all.goals.for > 0 || r.all.goals.against > 0,
  );
  if (!anyGoals) return { mostScoring: null, mostConceded: null };
  const mostScoring = [...rows].sort(
    (a, b) => b.all.goals.for - a.all.goals.for,
  )[0];
  const mostConceded = [...rows].sort(
    (a, b) => b.all.goals.against - a.all.goals.against,
  )[0];
  return { mostScoring: mostScoring ?? null, mostConceded: mostConceded ?? null };
}

/**
 * xG agregado por equipo — sin fuente fiable a día de hoy (API-Football no
 * expone xG agregado del Mundial de forma consistente). Stub con fallback:
 * devuelve null para que la UI oculte la tarjeta. Cablear aquí si en el futuro
 * hay una fuente fiable de xG.
 */
export async function getWorldCupTopXg(): Promise<{
  team: { name: string; logo: string };
  xg: number;
} | null> {
  return null;
}

export function isWorldCupActive(now = new Date()) {
  const t = now.getTime();
  return (
    t >= new Date(WORLD_CUP.startUtc).getTime() &&
    t < new Date(WORLD_CUP.endUtc).getTime()
  );
}

// ============================================================================
//  Previa del partido: predicción, lesiones/bajas y cuotas
// ============================================================================

function pctToNum(s: string | null | undefined): number {
  if (!s) return 0;
  const n = parseFloat(String(s).replace("%", "").trim());
  return Number.isFinite(n) ? n : 0;
}

/**
 * Traduce el `advice` de /predictions (viene en inglés) a español. Los nombres
 * de equipo van tal cual los da el API (el detalle de partido también los usa
 * así), solo se traducen las plantillas. Ej: "Combo Double chance : X or draw
 * and -3.5 goals" → "Doble oportunidad: X o empate · menos de 3.5 goles".
 */
function translateAdvice(advice: string | null): string | null {
  if (!advice) return null;
  let s = advice.trim();
  if (/no (winner )?prediction|no predictions? available/i.test(s)) {
    return "Sin favorito claro";
  }
  s = s.replace(/^Combo\s+/i, "");
  s = s.replace(/\s+and\s+/gi, " · ");
  s = s.replace(/Double chance\s*:\s*/i, "Doble oportunidad: ");
  s = s.replace(/Winner\s*:\s*/i, "Gana ");
  s = s.replace(/\bor draw\b/gi, "o empate");
  s = s.replace(
    /([+-])(\d+(?:\.\d+)?)\s*goals?/gi,
    (_, sign: string, num: string) =>
      `${sign === "-" ? "menos" : "más"} de ${num} goles`,
  );
  return s;
}

/** Probabilidades (0-100) y consejo del partido (endpoint /predictions). */
export type MatchPrediction = {
  percent: { home: number; draw: number; away: number };
  advice: string | null;
  winnerName: string | null;
  winnerComment: string | null;
  /** Forma reciente comparada (0-100) si el API la da. */
  form: { home: number; away: number } | null;
  /** Nombres EN de los equipos (para poder localizarlos en advice/winnerName). */
  teamsEn: { home: string | null; away: string | null };
};

type PredictionsResponse = {
  predictions: {
    winner: { id: number | null; name: string | null; comment: string | null } | null;
    advice: string | null;
    percent: { home: string; draw: string; away: string };
  };
  comparison?: { form?: { home: string; away: string } };
  teams?: { home?: { name: string }; away?: { name: string } };
};

/** Predicción del partido. Caché 30 min (se afina al acercarse el kickoff). */
export async function getFixturePredictions(
  id: number,
  revalidate = 1800,
): Promise<MatchPrediction | null> {
  const r = await get<PredictionsResponse>("/predictions", { fixture: id }, revalidate);
  const p = r.response[0];
  if (!p?.predictions?.percent) return null;
  const pct = p.predictions.percent;
  const form = p.comparison?.form;
  return {
    percent: { home: pctToNum(pct.home), draw: pctToNum(pct.draw), away: pctToNum(pct.away) },
    advice: translateAdvice(p.predictions.advice ?? null),
    winnerName: p.predictions.winner?.name ?? null,
    winnerComment: p.predictions.winner?.comment ?? null,
    form: form ? { home: pctToNum(form.home), away: pctToNum(form.away) } : null,
    teamsEn: {
      home: p.teams?.home?.name ?? null,
      away: p.teams?.away?.name ?? null,
    },
  };
}

/** Una baja (lesión/sanción) de un partido. */
export type Injury = {
  playerId: number;
  player: string;
  photo: string | null;
  teamId: number;
  /** "Missing Fixture" (baja segura) | "Questionable" (duda). */
  type: string | null;
  /** "Injury" | "Suspended" | … */
  reason: string | null;
};

type InjuriesResponse = {
  player: { id: number; name: string; photo: string | null; type: string | null; reason: string | null };
  team: { id: number };
};

/** Bajas (lesiones/sanciones) del partido. Caché 30 min. */
export async function getFixtureInjuries(
  id: number,
  revalidate = 1800,
): Promise<Injury[]> {
  const r = await get<InjuriesResponse>("/injuries", { fixture: id }, revalidate);
  // El propio API-Football devuelve cada baja DOS VECES (verificado 12-sep con
  // el Madrid: 24 resultados, 12 jugadores reales, entradas idénticas por
  // duplicado) — no es un fallo nuestro, pero hay que filtrarlo antes de que
  // llegue a la pestaña "Previa" o cada jugador saldría repetido.
  const seen = new Set<number>();
  const out: Injury[] = [];
  for (const x of r.response) {
    if (seen.has(x.player.id)) continue;
    seen.add(x.player.id);
    out.push({
      playerId: x.player.id,
      player: x.player.name,
      photo: x.player.photo ?? null,
      teamId: x.team.id,
      type: x.player.type ?? null,
      reason: x.player.reason ?? null,
    });
  }
  return out;
}

/** Cuotas de varios mercados de la primera casa disponible. */
export type MatchOdds = {
  bookmaker: string;
  /** 1X2 (Match Winner). */
  home: number | null;
  draw: number | null;
  away: number | null;
  /** Más/menos 2.5 goles. null si la casa no lo ofrece. */
  overUnder: { over: number | null; under: number | null } | null;
  /** Ambos equipos marcan (sí/no). */
  btts: { yes: number | null; no: number | null } | null;
  /** Doble oportunidad (1X / 12 / X2). */
  doubleChance: {
    homeOrDraw: number | null;
    homeOrAway: number | null;
    drawOrAway: number | null;
  } | null;
};

type OddsResponse = {
  bookmakers: Array<{
    id: number;
    name: string;
    bets: Array<{ id: number; name: string; values: Array<{ value: string; odd: string }> }>;
  }>;
};

/**
 * Cuotas 1X2 del partido (endpoint /odds, solo pre-partido). Toma la primera
 * casa con el mercado "Match Winner" (bet=1). Caché 30 min. null si no hay.
 * ⚠️ No mostrar dentro de la app nativa (política "no gambling" de las stores);
 * el endpoint /api/sports/preview lo omite con isAppRequest().
 */
export async function getFixtureOdds(
  id: number,
  revalidate = 1800,
): Promise<MatchOdds | null> {
  // Sin `bet` → la casa devuelve todos sus mercados; extraemos los que usamos.
  const r = await get<OddsResponse>("/odds", { fixture: id }, revalidate);
  const book = r.response[0]?.bookmakers?.[0];
  if (!book) return null;

  type Bet = OddsResponse["bookmakers"][number]["bets"][number];
  const betBy = (re: RegExp): Bet | undefined => book.bets.find((b) => re.test(b.name));
  const oddOf = (bet: Bet | undefined, label: RegExp): number | null => {
    const v = bet?.values.find((x) => label.test(x.value.trim()));
    const n = v ? parseFloat(v.odd) : NaN;
    return Number.isFinite(n) ? n : null;
  };

  const mw = betBy(/match winner|full time result|1x2/i);
  if (!mw) return null; // sin 1X2 no montamos el panel

  const ou = betBy(/goals over\/under|^over\/under$/i);
  const btts = betBy(/both teams (to )?score/i);
  const dc = betBy(/double chance/i);

  const overUnder =
    ou && (oddOf(ou, /^over 2\.5$/i) != null || oddOf(ou, /^under 2\.5$/i) != null)
      ? { over: oddOf(ou, /^over 2\.5$/i), under: oddOf(ou, /^under 2\.5$/i) }
      : null;
  const bttsOdds = btts
    ? { yes: oddOf(btts, /^yes$/i), no: oddOf(btts, /^no$/i) }
    : null;
  const doubleChance = dc
    ? {
        homeOrDraw: oddOf(dc, /home\/draw|^1x$/i),
        homeOrAway: oddOf(dc, /home\/away|^12$/i),
        drawOrAway: oddOf(dc, /draw\/away|^x2$/i),
      }
    : null;

  return {
    bookmaker: book.name,
    home: oddOf(mw, /^home$|^1$/i),
    draw: oddOf(mw, /^draw$|^x$/i),
    away: oddOf(mw, /^away$|^2$/i),
    overUnder,
    btts: bttsOdds && (bttsOdds.yes != null || bttsOdds.no != null) ? bttsOdds : null,
    doubleChance,
  };
}

/* ---------------------------------------------------------------------- *
 * Fichajes recientes (rail "Fichajes" de la portada, estilo FotMob).
 * /transfers?team=X devuelve el HISTORIAL COMPLETO del club — se adelgaza
 * aquí a los últimos días y se deduplica (la API repite el mismo traspaso
 * con fechas consecutivas). Caché de 6h vía get(): los fichajes no
 * necesitan frescura de minutos y así el coste de cuota es ínfimo.
 * ---------------------------------------------------------------------- */

export type RecentTransfer = {
  date: string;
  player: string;
  /** "Transfer", "Loan", "Free", "€ 60M", "N/A" o null — crudo de la API. */
  type: string | null;
  from: { name: string; logo: string | null } | null;
  to: { name: string; logo: string | null } | null;
};

type TransferApiItem = {
  player: { name: string };
  transfers: {
    date: string | null;
    type: string | null;
    teams: {
      in: { name: string; logo: string | null } | null;
      out: { name: string; logo: string | null } | null;
    };
  }[];
};

export async function getTeamRecentTransfers(
  teamId: number,
  sinceDays = 75,
): Promise<RecentTransfer[]> {
  const r = await get<TransferApiItem>("/transfers", { team: teamId }, 21600);
  const cutoff = new Date(Date.now() - sinceDays * 24 * 3600_000)
    .toISOString()
    .slice(0, 10);

  // Dedupe: la API repite el mismo movimiento en fechas consecutivas —
  // clave jugador+destino, gana la fecha más reciente.
  const byKey = new Map<string, RecentTransfer>();
  for (const item of r.response) {
    for (const t of item.transfers) {
      if (!t.date || t.date < cutoff) continue;
      const key = `${item.player.name}|${t.teams.in?.name ?? ""}`;
      const prev = byKey.get(key);
      if (prev && prev.date >= t.date) continue;
      byKey.set(key, {
        date: t.date,
        player: item.player.name,
        type: t.type,
        from: t.teams.out ? { name: t.teams.out.name, logo: t.teams.out.logo } : null,
        to: t.teams.in ? { name: t.teams.in.name, logo: t.teams.in.logo } : null,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/* ---------------------------------------------------------------------- *
 * BÚSQUEDA UNIVERSAL (22-ago-2026)
 *
 * El buscador vivía dentro de cada competición: buscar "chelsea" desde
 * LaLiga no daba nada, porque la lista de equipos era la de esa liga y el
 * endpoint de jugadores exige `league`. Esto busca en TODO el fútbol con
 * una sola llamada por tipo.
 * ---------------------------------------------------------------------- */

/** Equipo encontrado en la búsqueda global. */
export type TeamSearchResult = {
  id: number;
  name: string;
  logo: string;
  country: string | null;
};

type TeamSearchRow = {
  team: { id: number; name: string; logo: string; country?: string | null };
};

/** Filiales, juveniles y equipos femeninos fuera del buscador: buscar
 * "chelsea" debe dar el Chelsea, no su sub-19 antes que él. */
function isReserveOrYouthTeam(name: string): boolean {
  return /\b(U-?\d{1,2}|B|II|W|Women|Reserves?|Academy)\b/i.test(name);
}

/**
 * Busca equipos por nombre en TODAS las ligas (`/teams?search=`, mínimo 3
 * letras que exige la API). Caché de 1 día: los nombres de los equipos no
 * cambian, y así una búsqueda repetida no gasta cuota.
 */
export async function searchTeamsGlobal(
  query: string,
  n = 8,
): Promise<TeamSearchResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const r = await get<TeamSearchRow>("/teams", { search: q }, 86400);
    const term = q.toLowerCase();
    return r.response
      .map((row) => ({
        id: row.team.id,
        name: row.team.name,
        logo: row.team.logo,
        country: row.team.country ?? null,
      }))
      .filter((t) => !isReserveOrYouthTeam(t.name))
      // Orden por relevancia, porque la API devuelve por orden interno y
      // dejaba al Manchester de Gibraltar por delante del United:
      //   1) el que empieza por lo tecleado;
      //   2) a igualdad, el id más bajo. Heurística, pero muy fiable: los
      //      clubes grandes entraron los primeros en API-Football y tienen
      //      ids de dos o tres cifras (United 33, City 50, PSG 85), mientras
      //      los homónimos menores rondan los cinco (Manchester 62 → 16136).
      .sort((a, b) => {
        const empieza = (t: TeamSearchResult) =>
          t.name.toLowerCase().startsWith(term) ? 0 : 1;
        const d = empieza(a) - empieza(b);
        return d !== 0 ? d : a.id - b.id;
      })
      .slice(0, n);
  } catch {
    return [];
  }
}

type PlayerProfileRow = {
  player: {
    id: number;
    name: string;
    firstname: string | null;
    lastname: string | null;
    photo: string | null;
    nationality: string | null;
  };
};

/** Jugador encontrado en la búsqueda global (sin equipo: el endpoint de
 * perfiles no lo trae; se resuelve al abrir su ficha). */
export type PlayerGlobalSearchResult = {
  id: number;
  name: string;
  photo: string | null;
  nationality: string | null;
};

/**
 * Busca jugadores por nombre en todo el fútbol (`/players/profiles?search=`).
 * A diferencia de `/players?search=`, este NO exige liga — que era justo lo
 * que ataba el buscador a una competición.
 */
export async function searchPlayersGlobal(
  query: string,
  n = 10,
): Promise<PlayerGlobalSearchResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const r = await get<PlayerProfileRow>(
      "/players/profiles",
      { search: q },
      86400,
    );
    const term = q.toLowerCase();
    return r.response
      .map((row) => ({
        id: row.player.id,
        name: row.player.name,
        photo: row.player.photo ?? null,
        nationality: row.player.nationality ?? null,
      }))
      // La API mezcla coincidencias de nombre y apellido sin ordenar por
      // relevancia: "yamal" devolvía a Lamine Yamal el tercero. Delante el
      // que empieza por lo tecleado.
      .sort((a, b) => {
        const score = (nombre: string) => {
          const l = nombre.toLowerCase();
          if (l.startsWith(term)) return 0;
          if (l.split(/\s+/).some((w) => w.startsWith(term))) return 1;
          return 2;
        };
        const d = score(a.name) - score(b.name);
        return d !== 0 ? d : a.name.length - b.name.length;
      })
      .slice(0, n);
  } catch {
    return [];
  }
}

type PlayerLeaguesRow = {
  statistics: { league: { id: number } }[];
};

/**
 * Ligas en las que un jugador tiene estadísticas esta temporada
 * (`/players?id=&season=`, que sí funciona sin `league`). La ficha de
 * jugador es /liga/[slug]/jugador/[id] y necesita saber a qué competición
 * pertenece: con esto, un jugador encontrado en la búsqueda global se
 * enlaza a la nuestra que le corresponda.
 */
export async function getPlayerLeagueIds(
  playerId: number,
  season: number,
): Promise<number[]> {
  try {
    const r = await get<PlayerLeaguesRow>(
      "/players",
      { id: playerId, season },
      86400,
    );
    const ids = new Set<number>();
    for (const row of r.response)
      for (const s of row.statistics ?? []) ids.add(s.league.id);
    return [...ids];
  } catch {
    return [];
  }
}

/** Estadio de un equipo (el suyo, el de casa), con dirección completa. */
export type TeamVenue = {
  name: string;
  street: string | null;
  city: string | null;
  country: string | null;
};

type TeamVenueRow = {
  team: { id: number; country: string | null };
  venue: {
    name: string | null;
    address: string | null;
    city: string | null;
  };
};

/** La API devuelve entidades HTML en los textos ("d&apos;Ascq"), que en unos
 * datos estructurados se verían tal cual. */
function decodificaHtml(t: string | null): string | null {
  if (!t) return null;
  return t
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/**
 * Estadio del equipo, para completar lo que el partido no trae.
 *
 * API-Football deja `fixture.venue` a medias muy a menudo: sin nombre en 111
 * de los 380 partidos de LaLiga 26-27, y con nombre pero SIN CIUDAD en otros
 * (el Lille, por ejemplo). Google exige `location.address` en los datos
 * estructurados de un evento, así que con el nombre pelado no basta —
 * era lo que hacía fallar la validación de Search Console.
 *
 * Cacheado 30 días: un equipo no cambia de estadio a media temporada.
 */
export async function getTeamVenue(teamId: number): Promise<TeamVenue | null> {
  if (!Number.isFinite(teamId) || teamId <= 0) return null;
  try {
    const r = await get<TeamVenueRow>("/teams", { id: teamId }, 2_592_000);
    const fila = r.response[0];
    const nombre = decodificaHtml(fila?.venue?.name ?? null);
    if (!nombre) return null;
    return {
      name: nombre,
      street: decodificaHtml(fila.venue.address ?? null),
      city: decodificaHtml(fila.venue.city ?? null),
      country: decodificaHtml(fila.team?.country ?? null),
    };
  } catch {
    return null;
  }
}

/** ¿Son el mismo estadio? El partido y la ficha del equipo lo escriben
 * distinto ("Stade Pierre-Mauroy" vs "Decathlon Arena - Stade
 * Pierre-Mauroy"), así que se comparan de forma laxa: si uno contiene al
 * otro, es el mismo campo y podemos completar su dirección. */
export function mismoEstadio(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const limpia = (t: string) =>
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const x = limpia(a);
  const y = limpia(b);
  return x === y || x.includes(y) || y.includes(x);
}

/** Datos de temporada que NO vienen en la clasificación: tarjetas, porterías
 * a cero y racha. */
export type TeamExtras = {
  yellow: number;
  red: number;
  cleanSheets: number;
  failedToScore: number;
  /** Mejor racha de victorias de la temporada. */
  streakWins: number;
};

type TeamStatsRow = {
  form: string | null;
  clean_sheet: { total: number | null } | null;
  failed_to_score: { total: number | null } | null;
  biggest: { streak: { wins: number | null } | null } | null;
  cards: {
    yellow: Record<string, { total: number | null } | null> | null;
    red: Record<string, { total: number | null } | null> | null;
  } | null;
};

function sumaTarjetas(
  tramos: Record<string, { total: number | null } | null> | null | undefined,
): number {
  if (!tramos) return 0;
  return Object.values(tramos).reduce((n, t) => n + (t?.total ?? 0), 0);
}

/**
 * Tarjetas, porterías a cero y racha de cada equipo de una competición.
 *
 * ⚠️ Cuesta UNA llamada POR EQUIPO (20 en una liga), así que:
 *  - se pide en lotes de 5, no las 20 de golpe;
 *  - se cachea 12 h (estos números solo cambian cuando se juega una jornada);
 *  - y sobre todo, solo se pide cuando alguien despliega la tabla completa,
 *    no en cada visita a la página.
 * Con eso son ~2 pasadas al día por competición, muy lejos de los picos que
 * provocaron los incidentes de cuota.
 */
export async function getTeamsExtras(
  competition: Competition,
  teamIds: number[],
): Promise<Record<number, TeamExtras>> {
  const salida: Record<number, TeamExtras> = {};
  const LOTE = 5;
  for (let i = 0; i < teamIds.length; i += LOTE) {
    const lote = teamIds.slice(i, i + LOTE);
    await Promise.all(
      lote.map(async (id) => {
        try {
          const r = await get<TeamStatsRow>(
            "/teams/statistics",
            { league: competition.leagueId, season: competition.season, team: id },
            43_200,
          );
          // ⚠️ A diferencia del resto de endpoints, /teams/statistics devuelve
          // un OBJETO en `response`, no una lista. `get()` lo tipa como lista,
          // así que leerlo con [0] daba siempre undefined y las tarjetas
          // salían todas a cero. Se contemplan las dos formas por si acaso.
          const bruto = r.response as unknown;
          const d = (Array.isArray(bruto) ? bruto[0] : bruto) as
            | TeamStatsRow
            | undefined;
          if (!d) return;
          salida[id] = {
            yellow: sumaTarjetas(d.cards?.yellow),
            red: sumaTarjetas(d.cards?.red),
            cleanSheets: d.clean_sheet?.total ?? 0,
            failedToScore: d.failed_to_score?.total ?? 0,
            streakWins: d.biggest?.streak?.wins ?? 0,
          };
        } catch {
          // Un equipo sin datos no debe tumbar la tabla entera.
        }
      }),
    );
  }
  return salida;
}

/**
 * Cuota real del día desde `/status` (no gasta cuota). Deja anotado lo que
 * queda, así el modo ahorro y el freno deciden con un dato cierto aunque
 * esta instancia no haya hecho ninguna llamada todavía.
 */
export async function leerCuotaReal(): Promise<{ usadas: number; limite: number } | null> {
  const key = process.env.API_FOOTBALL_KEY;
  if (!key) return null;
  try {
    const res = await fetch(BASE + "/status", {
      headers: { "x-apisports-key": key },
      cache: "no-store",
      signal: AbortSignal.timeout(TIEMPO_MAX_LLAMADA_MS),
    });
    const json = (await res.json()) as {
      errors?: unknown;
      response?: { requests?: { current: number; limit_day: number } };
    };
    if (esCuotaAgotada(json.errors)) {
      anotarRestante("0");
      return { usadas: LIMITE_DIARIO, limite: LIMITE_DIARIO };
    }
    const r = json.response?.requests;
    if (!r?.limit_day) return null;
    anotarRestante(String(r.limit_day - r.current));
    return { usadas: r.current, limite: r.limit_day };
  } catch {
    return null;
  }
}

/**
 * Refresco tras un partido (cron `refresco-post-partido`): deja al día en el
 * archivo lo que leen la ficha del equipo y las de sus jugadores, con las
 * MISMAS URLs que piden ellas — así "base de datos primero" las sirve
 * frescas sin llamar. Las estadísticas de toda la plantilla salen de
 * `/players?team=` (20 por página, 2-3 llamadas) y se guardan una a una
 * como si se hubiera pedido `/players?id=` (verificado el 13-oct: la entrada
 * es idéntica byte a byte). Las llamadas van de una en una: nunca ocupa más
 * de un hueco del carril, así que no hace esperar al directo.
 * Devuelve cuántas llamadas ha gastado.
 */
export async function refrescarEquipoTrasPartido(
  teamId: number,
  competition: Competition,
): Promise<number> {
  const league = competition.leagueId;
  const season = competition.season;
  let llamadas = 0;

  // Ficha del equipo: últimos/próximos partidos y estadísticas de temporada.
  await get<Fixture>("/fixtures", { team: teamId, last: 40 }, 1800, true);
  await get<Fixture>("/fixtures", { team: teamId, next: 40 }, 1800, true);
  await get<TeamSeasonStats>("/teams/statistics", { league, season, team: teamId }, 1800, true);
  llamadas += 3;

  // Fichas de los jugadores.
  for (let page = 1; page <= 5; page++) {
    const r = (await get<PlayerSeasonResponse>(
      "/players",
      { team: teamId, league, season, page },
      600,
      true,
    )) as { response: PlayerSeasonResponse[]; paging?: { total?: number } };
    llamadas++;
    for (const item of r.response) {
      await guardarArchivo(
        urlApi("/players", { id: item.player.id, league, season }),
        [item],
        false,
      );
    }
    if (page >= (r.paging?.total ?? 1)) break;
  }

  // 19-dic-2026 (dueño: «Raphinha marcó 2 y sigue sin actualizarse»): la
  // ficha también lee /players?id&season (todas las competiciones: la tabla
  // por competiciones y el «Rendimiento de temporada»), y eso no lo refrescaba
  // nadie: valía lo guardado 48 h. Con /players?team&season (2-3 páginas por
  // equipo) se ponen al día las filas de ESTE club de cada jugador; las de
  // otros equipos (su selección) se quedan como estaban, porque esta llamada
  // solo trae las del club.
  for (let page = 1; page <= 5; page++) {
    const r = (await getCrudo<JugadorTemporadaApi>(
      "/players",
      { team: teamId, season, page },
      600,
      true,
    )) as { response: JugadorTemporadaApi[]; paging?: { total?: number } };
    llamadas++;
    for (const item of r.response) await fundirTemporadaDelClub(item, teamId, season);
    if (page >= (r.paging?.total ?? 1)) break;
  }
  return llamadas;
}

/** Sustituye en lo guardado de /players?id&season las filas del club
 * `teamId` por las recién pedidas. Si no hay nada guardado no hace nada: la
 * primera visita a la ficha lo pedirá entero. */
async function fundirTemporadaDelClub(item: JugadorTemporadaApi, teamId: number, season: number) {
  const url = urlApi("/players", { id: item.player.id, season });
  const guardado = await leerArchivo(url);
  const previo = (guardado?.respuesta as JugadorTemporadaApi[] | undefined)?.[0];
  if (!previo || guardado?.final) return;
  const otras = (previo.statistics ?? []).filter((s) => s.team?.id !== teamId);
  await guardarArchivo(url, [{ ...previo, statistics: [...item.statistics, ...otras] }], false);
}

/**
 * Todos los partidos en juego del mundo, con sus eventos, en UNA llamada
 * (para el cron `directo`). Sin caché: es el dato en vivo.
 */
/** Con presupuesto del cron: una sola petición, sin reintentos; incluye la
 * espera del carril en el mismo AbortSignal y conserva el límite compartido. */
async function directoConPresupuesto(params: Record<string, string | number>, signal: AbortSignal) {
  try {
    await tomarCarril(signal);
    try {
      signal.throwIfAborted();
      const url = urlApi("/fixtures", params);
      const r = await unIntento<Fixture & { events?: FixtureEvent[] }>(url, "/fixtures", new URL(url).searchParams.toString(), signal);
      return r.ok ? equiposEnEspanol(r.json.response) : null;
    } finally {
      soltarCarril();
    }
  } catch {
    return null;
  }
}

export async function getPartidosEnJuego(signal?: AbortSignal): Promise<(Fixture & { events?: FixtureEvent[] })[] | null> {
  if (signal) return directoConPresupuesto({ live: "all" }, signal);
  const r = await get<Fixture & { events?: FixtureEvent[] }>("/fixtures", { live: "all" }, 15, true);
  return failed(r) ? null : r.response;
}

/** Varios partidos por id (hasta 20), con eventos, sin caché. */
export async function getPartidosPorIdsEnVivo(
  ids: number[],
  signal?: AbortSignal,
): Promise<(Fixture & { events?: FixtureEvent[] })[]> {
  if (ids.length === 0) return [];
  if (signal) return (await directoConPresupuesto({ ids: ids.slice(0, 20).join("-") }, signal)) ?? [];
  const r = await get<Fixture & { events?: FixtureEvent[] }>(
    "/fixtures",
    { ids: ids.slice(0, 20).join("-") },
    15,
    true,
  );
  return r.response;
}

/** Una competición de la temporada de un jugador (página Messi vs Ronaldo). */
export type FilaTemporada = {
  competicion: string;
  logo: string | null;
  equipo: string;
  partidos: number;
  minutos: number;
  goles: number;
  asistencias: number;
};

const COMPETICION_ES: Record<string, string> = {
  "UEFA Champions League": "Champions League",
  "La Liga": "LaLiga",
  "UEFA Europa League": "Europa League",
  "UEFA Europa Conference League": "Conference League",
  "UEFA Super Cup": "Supercopa de Europa",
  "FIFA Club World Cup": "Mundial de Clubes",
  "Major League Soccer": "MLS",
  "Pro League": "Liga saudí",
  "World Cup": "Mundial",
  Friendlies: "Amistosos",
  "UEFA Nations League": "Nations League",
  "World Cup - Qualification South America": "Eliminatorias Conmebol",
  "World Cup - Qualification Europe": "Clasificación UEFA al Mundial",
  "AFC Champions League Elite": "Champions de Asia",
  "CONCACAF Champions League": "Concacaf Champions Cup",
  "King's Cup": "Copa del Rey saudí",
  "Super Cup": "Supercopa",
};

/** Nombre de competición del API en español (si lo tenemos). */
export function competicionEs(nombre: string): string {
  return COMPETICION_ES[nombre] ?? nombre;
}

/**
 * La temporada de un jugador en TODAS sus competiciones (club y selección),
 * una llamada `/players?id=&season=`. Solo donde jugó. `noCache` lo usa el
 * cron `goats` para refrescarla justo después de cada partido.
 */
export async function getTemporadaJugador(
  id: number,
  season: number,
  noCache = false,
): Promise<FilaTemporada[]> {
  type Stat = {
    team: { name: string };
    league: { name: string; logo: string | null };
    games: { appearences: number | null; minutes: number | null };
    goals: { total: number | null; assists: number | null };
  };
  const r = await get<{ statistics: Stat[] }>("/players", { id, season }, 3600, noCache);
  return (r.response[0]?.statistics ?? [])
    .filter((s) => (s.games.appearences ?? 0) > 0)
    .map((s) => ({
      competicion: COMPETICION_ES[s.league.name] ?? s.league.name,
      logo: s.league.logo,
      equipo: s.team.name,
      partidos: s.games.appearences ?? 0,
      minutos: s.games.minutes ?? 0,
      goles: s.goals.total ?? 0,
      asistencias: s.goals.assists ?? 0,
    }))
    .sort((a, b) => b.partidos - a.partidos);
}

// ---- Comparador de jugadores (22-oct) -------------------------------------

/** Una competición de una temporada de un jugador, tal cual la da /players. */
export type EstadisticaJugadorApi = {
  team: { id: number | null; name: string; logo: string | null };
  league: { id: number | null; name: string; logo: string | null; season: number | null };
  games: { appearences: number | null; lineups: number | null; minutes: number | null; rating: string | null };
  goals: { total: number | null; assists: number | null; conceded: number | null; saves: number | null };
  shots: { total: number | null; on: number | null };
  passes: { total: number | null; key: number | null; accuracy: number | null };
  dribbles: { attempts: number | null; success: number | null };
  duels: { total: number | null; won: number | null };
  tackles: { total: number | null; blocks: number | null; interceptions: number | null };
  fouls: { drawn: number | null; committed: number | null };
  cards: { yellow: number | null; yellowred: number | null; red: number | null };
  penalty: { scored: number | null; missed: number | null };
};
export type JugadorTemporadaApi = {
  player: {
    id: number;
    name: string;
    firstname: string | null;
    lastname: string | null;
    nationality: string | null;
    photo: string | null;
    birth?: { date: string | null } | null;
  };
  statistics: EstadisticaJugadorApi[];
};

/** Temporadas en las que el API tiene datos del jugador (caché de una semana). */
export async function getTemporadasJugador(id: number): Promise<number[]> {
  const r = await get<number>("/players/seasons", { player: id }, 7 * 86400);
  return [...r.response].filter((s) => Number.isInteger(s)).sort((a, b) => b - a);
}

/** Estadísticas de un jugador en una temporada, por competición. Las
 * temporadas pasadas ya no cambian: caché de 30 días; la actual, 10 min. */
export async function getJugadorTemporada(id: number, season: number): Promise<JugadorTemporadaApi | null> {
  const actual = new Date().getUTCFullYear() - (new Date().getUTCMonth() < 6 ? 1 : 0);
  // La actual, 10 min: solo vuelve a leer lo guardado (que se pide a la API
  // como mucho cada 48 h y lo pone al día el refresco tras cada partido).
  // Con 6 h, el refresco llegaba y la ficha seguía enseñando lo de antes.
  const rv = season >= actual ? 600 : 30 * 86400;
  const r = await get<JugadorTemporadaApi>("/players", { id, season }, rv);
  return r.response[0] ?? null;
}

/** Fechas de cada edición de una competición, por año del API. Para
 * colocar cada competición en su temporada en la ficha del jugador (4-nov).
 * Caché de 30 días: el calendario de una edición casi no cambia. */
export async function getFechasCompeticion(ligaId: number): Promise<Map<number, { start: string; end: string }>> {
  type Liga = { seasons: { year: number; start: string | null; end: string | null }[] };
  const r = await get<Liga>("/leagues", { id: ligaId }, 30 * 86400);
  const m = new Map<number, { start: string; end: string }>();
  for (const s of r.response[0]?.seasons ?? []) if (s.start && s.end) m.set(s.year, { start: s.start, end: s.end });
  return m;
}

/** Clubes (y selecciones) por los que ha pasado un jugador, con sus ids.
 * Para validar el tiki-taka-toe con cualquier jugador (23-oct). Caché 30 días. */
export async function getEquiposJugador(id: number): Promise<number[]> {
  const r = await get<{ team: { id: number; name: string } }>("/players/teams", { player: id }, 30 * 86400, false, false, true);
  return r.response.map((x) => x.team.id);
}

export type PerfilJugadorApi = {
  player: { id: number; name: string; firstname: string | null; lastname: string | null; photo: string | null; birth?: { date: string | null } | null };
};
/** Búsqueda en todos los jugadores del API (incluidos retirados) por una
 * palabra de 4+ letras. Caché de 30 días: la misma búsqueda no se repite. */
export async function buscarPerfilesApi(palabra: string): Promise<PerfilJugadorApi[]> {
  const r = await get<PerfilJugadorApi>("/players/profiles", { search: palabra }, 30 * 86400, false, false, true);
  return r.response;
}
