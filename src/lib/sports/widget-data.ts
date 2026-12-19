import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import {
  TEAM_IDS,
  allFixturesCacheKey,
  teamSquadCacheKey,
  type SquadPlayer,
  getCompetitionFinishedFixtures,
  getCompetitionFixturesWindow,
  getCompetitionUpcomingFixtures,
  getExtraLeagueUpcoming,
  getFixturesEvents,
  getRelevantFixtureForTeam,
  getTeamFixtures,
  getWorldCupFixturesWindow,
  getWorldCupUpcomingFixtures,
  isFinal,
  isLive,
  isWorldCupActive,
  reconcileGoals,
  type Fixture,
  type FixtureCard,
  type FixtureGoal,
} from "./api-football";
import { readCache } from "./sports-cache";
import { gruposDirectoExtras } from "./directo-extras";
import { equiposEnEspanol, nombreDeJugador } from "./nombres";
import {
  CALENDAR_EXTRA_LEAGUES,
  COMPETITIONS,
  extraAdmite,
  type Competition,
  type FeaturedTeam,
} from "./competitions";

export type WidgetMode = "wc" | "clubs";

/** Goles y expulsiones de un partido, para pintarlos en la tarjeta. */
export type FixtureEvents = { goals: FixtureGoal[]; reds: FixtureCard[] };

/** Nombre en español + bandera de un equipo (de nuestra tabla `teams`). */
export type TeamEs = { name: string; flag: string | null };
export type FixtureEs = { home: TeamEs; away: TeamEs };

/**
 * Un fixture con sus eventos adjuntos (null si no está en juego ni terminado)
 * y, si lo conocemos, los nombres en español + banderas (`es`). API-Football
 * devuelve los nombres en inglés; `es` los traduce vía nuestra tabla `teams`.
 */
export type WcFixture = Fixture & {
  ev: FixtureEvents | null;
  es?: FixtureEs;
};

/** Partido próximo, en versión ligera para la lista del widget grande. */
export type WidgetNextFixture = {
  id: number;
  ts: number; // kickoff en segundos epoch
  home: { name: string; logo: string };
  away: { name: string; logo: string };
};

export type WidgetData = {
  mode: WidgetMode;
  fixtures: WcFixture[];
  /** Próximos partidos (lista "Después" del widget grande de la app). */
  next?: WidgetNextFixture[];
  /** True if some fixture is live or starts within ~30 min — gate cliente para polling. */
  needsPolling: boolean;
};

const POLL_LEAD_MS = 30 * 60 * 1000; // 30 min antes del kickoff

function shouldPoll(fixtures: Fixture[]): boolean {
  const now = Date.now();
  return fixtures.some((f) => {
    if (isLive(f)) return true;
    if (isFinal(f)) return false;
    const ko = new Date(f.fixture.date).getTime();
    return ko - now < POLL_LEAD_MS && ko - now > -3 * 60 * 60 * 1000;
  });
}

function orderForDisplay(fixtures: Fixture[]): Fixture[] {
  return [...fixtures].sort((a, b) => {
    const score = (f: Fixture) => (isLive(f) ? 0 : isFinal(f) ? 2 : 1);
    const s = score(a) - score(b);
    if (s !== 0) return s;
    return new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime();
  });
}

/**
 * Adjunta goles y expulsiones a los partidos en juego/terminados. Los demás
 * (próximos) van con `ev: null`. Caché corta para los live (45s — nada en
 * la web pide esto más seguido: el poll más rápido ya es de 30s, y
 * `LiveRefresh` de 60s; cachear a 15s solo multiplicaba llamadas a la API
 * sin que nadie llegara a ver esa frescura extra), larga para los
 * terminados (600s).
 */
export async function attachEvents(fixtures: Fixture[]): Promise<WcFixture[]> {
  // Por lotes (`getFixturesEvents`): una llamada cada 20 partidos, no dos por
  // partido. En juego con TTL corto; terminados, 10 min.
  const vivos = fixtures.filter(isLive).map((f) => f.fixture.id);
  const terminados = fixtures.filter(isFinal).map((f) => f.fixture.id);
  type Eventos = Awaited<ReturnType<typeof getFixturesEvents>>;
  const vacio: Eventos = new Map();
  const [evVivos, evTerminados] = await Promise.all([
    vivos.length ? getFixturesEvents(vivos, 20) : vacio,
    terminados.length ? getFixturesEvents(terminados, 600) : vacio,
  ]).catch((): [Eventos, Eventos] => [vacio, vacio]);

  // Nombre por el que se conoce a cada jugador («Raphinha», no «Raphael Dias
  // Belloli» como trae el evento; 26-oct). Solo de las plantillas que ya
  // guarda el cron: sin llamadas a la API.
  const equipos = [...new Set(fixtures.flatMap((f) => [f.teams.home.id, f.teams.away.id]))];
  const plantillas = await Promise.all(
    equipos.map((id) => readCache<SquadPlayer[]>(teamSquadCacheKey(id), 7 * 86_400).catch(() => null)),
  );
  const conocido = new Map<number, string>(plantillas.flatMap((ps) => (ps ?? []).map((p) => [p.id, nombreDeJugador(p.id, p.name)] as const)));
  const renombrar = <T extends { player: string; playerId?: number | null }>(e: T): T => {
    const n = e.playerId != null ? conocido.get(e.playerId) : undefined;
    return n ? { ...e, player: n } : e;
  };

  return fixtures.map((f): WcFixture => {
    if (!isLive(f) && !isFinal(f)) return { ...f, ev: null };
    const crudo = (isLive(f) ? evVivos : evTerminados).get(f.fixture.id);
    if (!crudo) return { ...f, ev: null };
    const ev = { goals: crudo.goals.map(renombrar), cards: crudo.cards.map(renombrar) };
    // Descarta goles anulados/fantasma reconciliando con el marcador real.
    const goals = reconcileGoals(ev.goals, {
      homeId: f.teams.home.id,
      awayId: f.teams.away.id,
      scoreHome: f.goals.home,
      scoreAway: f.goals.away,
    });
    return { ...f, ev: { goals, reds: ev.cards.filter((c) => c.expulsion) } };
  });
}

/**
 * Mapa fixtureId → nombres ES + banderas, cruzando `matches.api_football_fixture_id`
 * con `teams`. Cacheado 30 min (los equipos cambian poco; al resolverse un
 * cruce de eliminatoria tarda como mucho eso en reflejarse el nombre ES).
 * Es un par de queries baratas (teams = 48 filas) → coste de CPU ínfimo.
 */
export const loadEsMap = unstable_cache(
  async (fixtureIds: number[]): Promise<Record<number, FixtureEs>> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key || fixtureIds.length === 0) return {};
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const [matchesRes, teamsRes] = await Promise.all([
      supabase
        .from("matches")
        .select("api_football_fixture_id, team_home, team_away")
        .in("api_football_fixture_id", fixtureIds),
      supabase.from("teams").select("id, name, flag_emoji"),
    ]);
    const matches = matchesRes.data;
    const teams = teamsRes.data;
    if (!matches || !teams) return {};
    const byId = new Map<string, TeamEs>(
      teams.map((t) => [t.id, { name: t.name, flag: t.flag_emoji ?? null }]),
    );
    const out: Record<number, FixtureEs> = {};
    for (const m of matches) {
      const fid = m.api_football_fixture_id;
      if (fid == null) continue;
      const home = m.team_home ? byId.get(m.team_home) : undefined;
      const away = m.team_away ? byId.get(m.team_away) : undefined;
      if (home && away) out[fid] = { home, away };
    }
    return out;
  },
  ["widget-es-names"],
  { revalidate: 1800 },
);

/** Adjunta los nombres en español (si los tenemos) a cada fixture. */
async function attachEsNames(fixtures: WcFixture[]): Promise<WcFixture[]> {
  try {
    const map = await loadEsMap(fixtures.map((f) => f.fixture.id));
    return fixtures.map((f) => {
      const es = map[f.fixture.id];
      return es ? { ...f, es } : f;
    });
  } catch {
    return fixtures;
  }
}

/** Próximos N partidos del Mundial en versión ligera (nombre ES + escudo + hora). */
async function buildNext(): Promise<WidgetNextFixture[]> {
  try {
    const upcoming = await getWorldCupUpcomingFixtures(6);
    const esMap = await loadEsMap(upcoming.map((f) => f.fixture.id));
    return upcoming.map((f) => {
      const es = esMap[f.fixture.id];
      return {
        id: f.fixture.id,
        ts: Math.floor(new Date(f.fixture.date).getTime() / 1000),
        home: { name: es?.home.name ?? f.teams.home.name, logo: f.teams.home.logo },
        away: { name: es?.away.name ?? f.teams.away.name, logo: f.teams.away.logo },
      };
    });
  } catch {
    return [];
  }
}

/** Próximos partidos del Barça para la lista "Después" del widget grande de
 * la app (14-oct-2026: tras retirar el Mundial salía vacía). Lee la misma
 * combinación que guarda el cron de `sports_cache` (`next: 4`), así que no
 * gasta cuota. Sin los que ya enseña el widget arriba. */
async function buildNextClubes(yaMostrados: Set<number>): Promise<WidgetNextFixture[]> {
  try {
    const { upcoming } = await getTeamFixtures(TEAM_IDS.barcelona, { last: 0, next: 4 });
    return upcoming
      .filter((f) => !yaMostrados.has(f.fixture.id))
      .map((f) => ({
        id: f.fixture.id,
        ts: Math.floor(new Date(f.fixture.date).getTime() / 1000),
        home: { name: f.teams.home.name, logo: f.teams.home.logo },
        away: { name: f.teams.away.name, logo: f.teams.away.logo },
      }));
  } catch {
    return [];
  }
}

export async function getWidgetData(): Promise<WidgetData> {
  if (isWorldCupActive()) {
    const [fixtures, next] = await Promise.all([
      attachEsNames(
        await attachEvents(orderForDisplay(await getWorldCupFixturesWindow())),
      ),
      buildNext(),
    ]);
    return { mode: "wc", fixtures, next, needsPolling: shouldPoll(fixtures) };
  }

  const [barca, madrid] = await Promise.all([
    getRelevantFixtureForTeam(TEAM_IDS.barcelona),
    getRelevantFixtureForTeam(TEAM_IDS.realMadrid),
  ]);

  // Si Barça y Madrid juegan el mismo partido (Clásico), evitamos pintarlo dos
  // veces.
  const seen = new Set<number>();
  const base: Fixture[] = [];
  for (const f of [barca, madrid]) {
    if (!f) continue;
    if (seen.has(f.fixture.id)) continue;
    seen.add(f.fixture.id);
    base.push(f);
  }
  const [fixtures, next] = await Promise.all([attachEvents(base), buildNextClubes(seen)]);
  return { mode: "clubs", fixtures, next, needsPolling: shouldPoll(fixtures) };
}

/**
 * Widget del iPhone con el equipo favorito del usuario (3-dic-2026, app 1.4).
 * Sin llamadas nuevas a API-Football en directo:
 *  - en juego: la fila de `partidos_directo` (la escribe el cron `directo`
 *    cada 15 s para todas nuestras competiciones);
 *  - si no: últimos y próximos de getTeamFixtures, que van por caché (40 min).
 * Sin eventos (el widget no los pinta). null si no hay nada que enseñar.
 */
export async function getWidgetDataEquipo(teamId: number): Promise<WidgetData | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let vivo: Fixture | null = null;
  if (url && key) {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data } = await db
      .from("partidos_directo")
      .select("data")
      .or(`data->teams->home->>id.eq.${teamId},data->teams->away->>id.eq.${teamId}`)
      .gte("actualizado", new Date(Date.now() - 5 * 60_000).toISOString())
      .limit(1);
    vivo = ((data ?? [])[0]?.data as Fixture | undefined) ?? null;
  }

  const { recent, upcoming } = await getTeamFixtures(teamId, { last: 1, next: 4 }).catch(() => ({
    recent: [] as Fixture[],
    upcoming: [] as Fixture[],
  }));
  let principal = vivo;
  if (!principal) {
    const ultimo = recent[0];
    const hace = ultimo ? Date.now() - new Date(ultimo.fixture.date).getTime() : Infinity;
    // Terminado hace menos de 4 h: el resultado manda (mismo criterio que
    // getRelevantFixtureForTeam). Si no, el próximo.
    principal = ultimo && isFinal(ultimo) && hace < 4 * 3600_000 ? ultimo : (upcoming[0] ?? ultimo ?? null);
  }
  if (!principal) return null;
  const fijo = equiposEnEspanol(principal);
  const next = equiposEnEspanol(upcoming)
    .filter((f) => f.fixture.id !== fijo.fixture.id)
    .slice(0, 3)
    .map((f) => ({
      id: f.fixture.id,
      ts: Math.floor(new Date(f.fixture.date).getTime() / 1000),
      home: { name: f.teams.home.name, logo: f.teams.home.logo },
      away: { name: f.teams.away.name, logo: f.teams.away.logo },
    }));
  const fixtures: WcFixture[] = [{ ...fijo, ev: null }];
  return { mode: "clubs", fixtures, next, needsPolling: shouldPoll(fixtures) };
}

/* ---------------------------------------------------------------------- *
 * Widget de portada multi-competición (PR6). Añadido sin tocar nada de lo
 * de arriba: getWidgetData()/WidgetData/WidgetMode siguen intactos y los
 * sigue usando /mundial (vía /api/sports/widget) tal cual.
 * ---------------------------------------------------------------------- */

/** Un fixture de la portada, con la competición a la que pertenece (para
 * poder mezclar LaLiga + Champions y aun así saber de cuál es cada uno). */
export type HomeFixture = WcFixture & {
  competition: { slug: string; name: string };
};

/**
 * Partidos de UNA competición para el widget de portada. Separados por
 * competición (en vez de una lista única mezclada) para que, con varias
 * ligas activas a la vez, no se confundan los partidos de una con los de
 * otra — cada una va en su propio desplegable en la UI.
 */
export type CompetitionGroup = {
  competition: { slug: string; name: string };
  /** Partidos en juego ahora mismo. */
  live: HomeFixture[];
  /** Finalizados HOY (huso Europe/Madrid), más reciente primero. Los
   * próximos por jugarse ya no van aquí — viven en la pestaña Calendario. */
  finishedToday: HomeFixture[];
};

export type HomeWidgetData = {
  /** Una entrada por competición con algo que enseñar (se omiten las vacías). */
  groups: CompetitionGroup[];
  /** True si alguna competición tiene algo en juego o a punto de empezar. */
  needsPolling: boolean;
  proximoSaque: number | null;
  finVentana: number | null;
  parcial: boolean;
  actualizado: number;
};

function tagCompetition<T extends Fixture>(
  fixtures: T[],
  competition: Competition,
): (T & { competition: { slug: string; name: string } })[] {
  return fixtures.map((f) => ({
    ...f,
    competition: { slug: competition.slug, name: competition.name },
  }));
}

/** Mismo criterio que `orderForDisplay` (en vivo primero, luego por kickoff),
 * reimplementado porque esa función es privada del módulo y esta versión
 * necesita preservar el campo `competition` en el tipo de salida. */
function orderHomeForDisplay(fixtures: HomeFixture[]): HomeFixture[] {
  return [...fixtures].sort((a, b) => {
    const score = (f: Fixture) => (isLive(f) ? 0 : isFinal(f) ? 2 : 1);
    const s = score(a) - score(b);
    if (s !== 0) return s;
    return new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime();
  });
}

/**
 * Datos para el widget de la portada (PR6, reagrupado tras feedback del
 * dueño: con varias ligas a la vez, mezclarlas en una sola lista confundía
 * — ahora una `CompetitionGroup` por competición). Solo en vivo o finalizado
 * HOY (feedback posterior: con `getCompetitionFinishedFixtures(c, 4)` de
 * antes, una competición de cadencia lenta —copas, fase de grupos— podía
 * enseñar resultados de hace semanas; los próximos por jugarse, que antes
 * también salían aquí, ahora viven solo en la pestaña Calendario, sin
 * duplicar contenido entre las dos). Pasa siempre por las funciones
 * `get()`-wrapped/`unstable_cache`-backed de `api-football.ts` — cero
 * `fetch` crudo nuevo.
 */
/**
 * Aplica `calendarOnlyTeamIds` de una competición: en la PORTADA solo salen
 * los partidos de esos equipos (Ligue 1 → PSG y Lyon). El hub /liga/[slug]
 * no pasa por aquí, así que allí se sigue viendo la competición entera.
 */
function soloEquiposDePortada<T extends Fixture>(
  fixtures: T[],
  c: Competition,
): T[] {
  const ids = c.calendarOnlyTeamIds;
  if (!ids) return fixtures;
  return fixtures.filter(
    (f) => ids.includes(f.teams.home.id) || ids.includes(f.teams.away.id),
  );
}

export function tiemposDirecto(ventana: Fixture[], ahora: number) {
  let proximoSaque: number | null = null;
  let finVentana: number | null = null;
  for (const f of ventana) {
    if (!isLive(f) && f.fixture.status.short !== "NS") continue;
    const inicio = Date.parse(f.fixture.date);
    const fin = inicio + 3 * 3600_000;
    if (inicio > ahora) proximoSaque = Math.min(proximoSaque ?? inicio, inicio);
    else if (fin > ahora) finVentana = Math.max(finVentana ?? fin, fin);
  }
  return { needsPolling: finVentana !== null, proximoSaque, finVentana };
}

/** Sin empezar según el proveedor, pero con la hora de inicio ya pasada
 * (hasta 3 h: lo mismo que la ventana del directo). */
export function yaDeberiaRodar(f: Fixture, ahora: number) {
  if (!["NS", "TBD"].includes(f.fixture.status.short)) return false;
  const inicio = Date.parse(f.fixture.date);
  return inicio <= ahora && ahora - inicio < 3 * 3600_000;
}

export async function getHomeWidgetData(
  competitions: Competition[],
): Promise<HomeWidgetData> {
  const ahora = Date.now();
  const todayKey = madridDateKey(new Date(ahora));

  let parcial = false;
  const avisar = () => { parcial = true; };
  const fallo = () => { avisar(); return []; };
  const results = await Promise.all(
    competitions.map(async (c) => {
      const [windowAll, finishedAll] = await Promise.all([
        getCompetitionFixturesWindow(c, avisar).catch(fallo),
        getCompetitionFinishedFixtures(c, undefined, avisar).catch(fallo),
      ]);
      const windowRaw = soloEquiposDePortada(windowAll, c);
      const finishedRaw = soloEquiposDePortada(finishedAll, c);

      const windowTagged = tagCompetition(windowRaw, c);
      // El directo puede conocer un resultado final antes del siguiente
      // refresco del calendario completo. Prevalece la ventana más reciente.
      const resultados = new Map([...finishedRaw, ...windowRaw].map((f) => [f.fixture.id, f]));
      const finishedTodayRaw = tagCompetition(
        [...resultados.values()].filter((f) => isFinal(f) && madridDateKey(new Date(f.fixture.date)) === todayKey),
        c,
      ).sort((a, b) => new Date(b.fixture.date).getTime() - new Date(a.fixture.date).getTime());
      // La portada pinta CompactMatchRow: solo marcador, minuto y equipos.
      // Los goleadores y tarjetas se piden en la ficha, donde sí se muestran.
      const windowFull = orderHomeForDisplay(windowTagged.map((f) => ({ ...f, ev: null })));
      // 19-dic (dueño): entre la hora de inicio y el momento en que el
      // proveedor lo marca «en juego» (unos minutos), el partido no estaba en
      // ningún sitio: los «próximos» ya no lo traen y aquí solo entraba lo
      // que ya rueda. El Barça desapareció y «Tu equipo» enseñó al PSG.
      const live = windowFull.filter((f) => isLive(f) || yaDeberiaRodar(f, ahora));
      const finishedToday = finishedTodayRaw.map((f) => ({ ...f, ev: null }));

      const group: CompetitionGroup = { competition: { slug: c.slug, name: c.name }, live, finishedToday };
      return { group, ventana: windowFull };
    }),
  );

  // Solo las competiciones con algo real que enseñar.
  const nonEmpty = results.filter((r) => r.group.live.length + r.group.finishedToday.length > 0);
  // Ligas extra (Bundesliga de los 4 grandes…), de la tabla del directo.
  const extras = (await gruposDirectoExtras().catch(fallo)).map((g): CompetitionGroup => {
    const competition = { slug: g.slug, name: g.name };
    return {
      competition,
      live: g.live.map((f) => ({ ...f, ev: null, competition })),
      finishedToday: g.finishedToday.map((f) => ({ ...f, ev: null, competition })),
    };
  });
  const actualizado = Date.now();
  const ventana = [...results.flatMap(r => r.ventana), ...extras.flatMap(g => g.live)];
  const tiempos = tiemposDirecto(ventana, actualizado);
  return { groups: [...nonEmpty.map(r => r.group), ...extras], ...tiempos, parcial, actualizado };
}

/* ---------------------------------------------------------------------- *
 * Calendario de próximos partidos de la portada: combina las próximas
 * fixturas de las 9 competiciones configuradas CON los amistosos (u otras
 * competiciones no configuradas) de los equipos destacados, en una única
 * lista cronológica agrupada por día. Pensado para la pretemporada: cuando
 * casi todas las competiciones están paradas, el desplegable por competición
 * de arriba (`getHomeWidgetData`, intacto) no da una buena foto de "qué se
 * juega pronto" — esto sí. Añadido sin tocar nada de lo de arriba.
 * ---------------------------------------------------------------------- */

const MADRID_TZ = "Europe/Madrid";
/** Id de la liga especial "Friendlies Clubs" de API-Football: amistosos de
 * clubes, cubre a todos los equipos — no es una `Competition` nuestra. */
const FRIENDLIES_LEAGUE_ID = 667;
/** Competiciones UEFA cuyas rondas previas se excluyen del calendario. */
const UEFA_SLUGS = new Set(["champions", "europa", "conference"]);
/** Techo de fixturas totales del calendario (across todas las fuentes), para
 * que la sección no crezca sin límite en temporada alta con las 9 ligas
 * activas a la vez. */
const CALENDAR_MAX_FIXTURES = 40;

/** Un fixture del calendario, con la etiqueta de competición a mostrar y el
 * slug con el que enlazar su detalle (`/liga/${linkSlug}/partido/${id}`). */
export type CalendarFixture = WcFixture & {
  /** Nombre a mostrar: el de nuestra `Competition` si el fixture pertenece a
   * una, o el nombre real que da la API (p. ej. "Amistoso", "Community
   * Shield") si no. */
  competitionLabel: string;
  /** Slug para el link al detalle — SIEMPRE uno de `COMPETITIONS_BY_SLUG`
   * (la página de detalle hace notFound() si no), nunca el id/nombre crudo
   * de la liga real del fixture. `null` = fila sin enlace (ligas extra del
   * calendario sin hub propio, p. ej. Bundesliga o selecciones). */
  linkSlug: string | null;
  /** Solo en el grupo "⭐ Tus favoritos": etiqueta de día ("Hoy", "Dom 23
   * ago") por partido — ese grupo mezcla días y la hora sola no dice cuándo
   * se juega. En los días normales el día ya es la cabecera del grupo. */
  dayLabel?: string;
};

/**
 * Competición del enlace de un partido sacado del calendario de un EQUIPO
 * (15-dic): la del propio partido si tenemos su página, no la «de casa» del
 * equipo. Antes, el Liverpool–Bournemouth de la Carabao enlazaba a la
 * Champions (y daba 404 si la API tardaba) y el Atlético de Copa, a LaLiga.
 */
export function slugDelPartido(leagueId: number, deRespaldo: string | null): string | null {
  return COMPETITIONS.find((c) => c.leagueId === leagueId)?.slug ?? deRespaldo;
}

/** Favoritos con llamada propia a la API para su calendario («Tus
 * favoritos»). Del resto, sus partidos salen del calendario ya cargado. */
const FAV_CON_LLAMADA = 8;

/** Equipo favorito del usuario, para la sección "⭐ Tus favoritos". */
export type FavoriteTeamRef = {
  id: number;
  /** Slug válido para enlazar el detalle (derivado de link_path del favorito). */
  linkSlug: string;
};

/** Partidos de un mismo día calendario (huso Europe/Madrid), ya ordenados. */
export type CalendarDay = {
  /** Clave ISO yyyy-mm-dd en huso Europe/Madrid, para agrupar/ordenar. */
  dateKey: string;
  /** Etiqueta ya formateada: "Hoy", "Mañana", o "Vie 15 ago". */
  label: string;
  fixtures: CalendarFixture[];
};

function madridDateKey(date: Date): string {
  // en-CA formatea como yyyy-mm-dd de fábrica — más simple que armarlo a mano
  // a partir de formatToParts.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MADRID_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function dayLabel(dateKey: string, todayKey: string, tomorrowKey: string): string {
  if (dateKey === todayKey) return "Hoy";
  if (dateKey === tomorrowKey) return "Mañana";
  // Mediodía UTC del día en cuestión: cae siempre dentro del mismo día
  // calendario en Europe/Madrid (UTC+1/+2), evita saltos por huso horario.
  const date = new Date(`${dateKey}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID_TZ, weekday: "short" }).format(date);
  const day = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID_TZ, day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID_TZ, month: "short" }).format(date);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${day} ${month}`;
}

/**
 * Calendario de próximos partidos combinando competiciones + equipos
 * destacados. Pasa siempre por las funciones `get()`-wrapped/`unstable_cache`
 * de `api-football.ts` — cero `fetch` crudo nuevo. Sin `attachEvents()`:
 * son partidos por jugarse, no hay eventos que adjuntar.
 */
export async function getUpcomingCalendar(
  competitions: Competition[],
  featuredTeams: FeaturedTeam[],
  favoriteTeams: FavoriteTeamRef[] = [],
  avisar?: (estado?: "respaldo") => void,
): Promise<CalendarDay[]> {
  // Un Map por fixture id: se llena primero con los de competición (más
  // fiables/nombre correcto) y luego, solo si falta, con los de equipos
  // destacados — así un mismo partido (p. ej. un amistoso entre dos
  // destacados, o el estreno liguero de uno de ellos) no aparece dos veces.
  const merged = new Map<number, CalendarFixture>();

  const competitionPromise = Promise.all(
    competitions.map(async (c): Promise<CalendarFixture[]> => {
      try {
        // Con filtro de equipos pedimos más fixturas, para que el corte no
        // deje fuera los partidos que SÍ queremos (misma llamada a la API,
        // solo cambia el `next`) — mismo truco que en las ligas extra.
        const fixtures = await getCompetitionUpcomingFixtures(
          c,
          c.calendarOnlyTeamIds ? 12 : 6, { avisar },
        );
        return soloEquiposDePortada(fixtures, c)
          // Rondas previas de las competiciones UEFA fuera del CALENDARIO
          // (pedido 18-ago, "lo más comercial posible"): los playoffs de
          // clasificación llenan la lista de cruces tipo Górnik-Mónaco o
          // Klaksvik-Riga que nadie busca aquí. Desde la fase liga entran
          // solas. El marcador en vivo y /liga/[slug] NO filtran — allí
          // sí se siguen esas rondas.
          .filter(
            (f) =>
              !UEFA_SLUGS.has(c.slug) ||
              // "Playoff round" (Europa/Conference) Y "Play-offs" (Champions,
              // con guion) — por eso el separador opcional.
              !/qualif|play[\s-]?off|prelim/i.test(f.league.round ?? ""),
          )
          .map((f) => ({
            ...f,
            ev: null,
            competitionLabel: c.name,
            linkSlug: c.slug,
          }));
      } catch {
        avisar?.();
        return [];
      }
    }),
  );

  // Ligas/copas extra del calendario (Bundesliga, copas ES/EN/IT/DE,
  // selecciones — ver CALENDAR_EXTRA_LEAGUES): sin hub propio → sin enlace.
  const extraPromise = Promise.all(
    CALENDAR_EXTRA_LEAGUES.map(async (entry): Promise<CalendarFixture[]> => {
      try {
        // Con filtro de equipos (Bundesliga → top-4) pedimos más fixturas
        // para que el corte no deje fuera partidos de los equipos que SÍ
        // queremos — misma única llamada a la API, solo cambia el `next`.
        const fixtures = await getExtraLeagueUpcoming(entry, entry.onlyTeamIds ? 12 : 6, { avisar });
        return fixtures
          // `onlyTeamIds`: solo partidos donde juegue uno de esos equipos
          // (Bundesliga → los 4 grandes). `seniorOnly`: fuera juveniles y
          // femeninas (amistosos de selecciones → solo la absoluta).
          .filter((f) => extraAdmite(entry, f))
          .map((f) => ({
            ...f,
            ev: null,
            competitionLabel: entry.name,
            linkSlug: null,
          }));
      } catch {
        avisar?.();
        return [];
      }
    }),
  );

  const teamPromise = Promise.all(
    featuredTeams.map(async (team): Promise<CalendarFixture[]> => {
      try {
        const { upcoming } = await getTeamFixtures(team.id, { last: 0, next: 4, avisar });
        return upcoming.map((f) => ({
          ...f,
          ev: null,
          competitionLabel:
            f.league.id === FRIENDLIES_LEAGUE_ID ? "Amistoso" : f.league.name,
          linkSlug: slugDelPartido(f.league.id, team.homeCompetitionSlug),
        }));
      } catch {
        avisar?.();
        return [];
      }
    }),
  );
  // Las fuentes son independientes. El cliente de API-Football mantiene su
  // límite de seis llamadas simultáneas, también con la caché fría.
  // Una llamada por equipo: solo los primeros. Los partidos del resto de
  // favoritos salen igual del calendario de las competiciones (abajo).
  const favoritePromise = Promise.all(
    favoriteTeams.slice(0, FAV_CON_LLAMADA).map(async (fav): Promise<CalendarFixture[]> => {
      try {
        const { upcoming } = await getTeamFixtures(fav.id, { last: 0, next: 4, avisar });
        return upcoming.slice(0, 3).map((f) => ({
          ...f,
          ev: null,
          competitionLabel: f.league.id === FRIENDLIES_LEAGUE_ID ? "Amistoso" : f.league.name,
          linkSlug: slugDelPartido(f.league.id, fav.linkSlug),
        }));
      } catch {
        avisar?.();
        return [];
      }
    }),
  );
  const [perCompetition, perExtra, perTeam, perFav] = await Promise.all([
    competitionPromise, extraPromise, teamPromise, favoritePromise,
  ]);
  // Se mantiene la prioridad de las fuentes al deduplicar.
  for (const list of perCompetition) {
    for (const fx of list) merged.set(fx.fixture.id, fx);
  }
  for (const list of [...perExtra, ...perTeam]) {
    for (const fx of list) if (!merged.has(fx.fixture.id)) merged.set(fx.fixture.id, fx);
  }
  const now = new Date();
  const todayKey = madridDateKey(now);
  const tomorrowKey = madridDateKey(new Date(now.getTime() + 24 * 3600_000));
  // Una caché de «próximos» con días puede traer partidos ya jugados: salía
  // un «Mié 28 oct» encima de «Hoy» (31-oct).
  const noPasado = (fx: CalendarFixture) => madridDateKey(new Date(fx.fixture.date)) >= todayKey;
  const all = [...merged.values()]
    .filter(noPasado)
    .sort((a, b) => new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime())
    .slice(0, CALENDAR_MAX_FIXTURES);
  const favFixtures = new Map<number, CalendarFixture>();
  for (const list of perFav) {
    for (const fx of list) if (noPasado(fx) && !favFixtures.has(fx.fixture.id)) favFixtures.set(fx.fixture.id, fx);
  }
  const favIds = new Set(favoriteTeams.map((f) => f.id));
  for (const fx of all) {
    if ((favIds.has(fx.teams.home.id) || favIds.has(fx.teams.away.id)) && !favFixtures.has(fx.fixture.id))
      favFixtures.set(fx.fixture.id, fx);
  }

  const favDay: CalendarDay | null =
    favFixtures.size > 0
      ? {
          dateKey: "favoritos",
          label: "Tus favoritos",
          fixtures: [...favFixtures.values()]
            .sort(
              (a, b) =>
                new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime(),
            )
            .slice(0, 10)
            .map((fx) => ({
              ...fx,
              dayLabel: dayLabel(
                madridDateKey(new Date(fx.fixture.date)),
                todayKey,
                tomorrowKey,
              ),
            })),
        }
      : null;

  if (all.length === 0 && !favDay) return [];

  const byDay = new Map<string, CalendarFixture[]>();
  for (const fx of all) {
    const key = madridDateKey(new Date(fx.fixture.date));
    const arr = byDay.get(key);
    if (arr) arr.push(fx);
    else byDay.set(key, [fx]);
  }

  const days = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, fixtures]) => ({
      dateKey,
      label: dayLabel(dateKey, todayKey, tomorrowKey),
      fixtures,
    }));

  return favDay ? [favDay, ...days] : days;
}

/**
 * Solo los campos de un partido que pinta la portada (17-oct): cada partido
 * de la API trae sede, árbitro, periodos, marcas de tiempo, bandera, país...
 * y la portada manda ~45 al navegador: eran ~50 KB de los 224 KB del HTML.
 */
export function fixtureLigero<T extends Fixture>(f: T): T {
  return {
    ...f,
    fixture: { id: f.fixture.id, date: f.fixture.date, status: f.fixture.status },
    league: { id: f.league.id, name: f.league.name, logo: f.league.logo, round: f.league.round },
    teams: {
      home: { id: f.teams.home.id, name: f.teams.home.name, logo: f.teams.home.logo, winner: f.teams.home.winner },
      away: { id: f.teams.away.id, name: f.teams.away.name, logo: f.teams.away.logo, winner: f.teams.away.winner },
    },
    score: undefined,
  } as unknown as T;
}

/** Partidos de un día, agrupados por competición (en el orden de `COMPETITIONS`). */
export type DiaPortada = {
  dateKey: string;
  grupos: { nombre: string; slug: string; fixtures: CalendarFixture[] }[];
};

/**
 * Partidos de cualquier día para la tira de fechas de la portada (24-oct,
 * pedido del dueño: repasar los partidos de días pasados sin salir de la
 * portada). Salen del calendario de la temporada que guarda el cron en
 * `sports_cache`: cero llamadas a API-Football, también para días pasados.
 * Mismo filtro de equipos que el resto de la portada.
 */
export async function getPartidosDelDia(
  competitions: Competition[],
  dateKey: string,
  /** Huso del día pedido (18-dic: quien está fuera de España ve SU día). */
  zona: string = MADRID_TZ,
): Promise<DiaPortada> {
  const clave = new Intl.DateTimeFormat("en-CA", { timeZone: zona });
  const grupos = await Promise.all(
    competitions.map(async (c) => {
      const todos = (await readCache<Fixture[]>(allFixturesCacheKey(c), 7 * 86_400).catch(() => null)) ?? [];
      const fixtures = soloEquiposDePortada(
        todos.filter((f) => clave.format(new Date(f.fixture.date)) === dateKey),
        c,
      )
        .sort((a, b) => new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime())
        .map((f): CalendarFixture => ({ ...f, ev: null, competitionLabel: c.name, linkSlug: c.slug }));
      return { nombre: c.name, slug: c.slug, fixtures };
    }),
  );
  return { dateKey, grupos: grupos.filter((g) => g.fixtures.length > 0) };
}
