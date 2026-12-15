import { isFinal, isLive, type Fixture } from "./api-football";
import { EXTRA_POR_LIGA, extraAdmite, slugExtra } from "./competitions";
import { filasDirectoVigentes } from "./directo";

/**
 * Partidos de las ligas extra del calendario (Bundesliga y DFB Pokal de los
 * 4 grandes, amistosos de selecciones absolutas) que el cron `directo` ha
 * guardado en `partidos_directo` (4-dic-2026: el Bayern jugaba y no salía ni
 * en En vivo ni en la portada). Solo de la tabla: sin llamadas a la API.
 *
 * Estas ligas no tienen hub propio: el grupo lleva `slugExtra(id)` y sus
 * filas van sin enlace (`hrefPartido` devuelve null).
 */
export type GrupoExtra = {
  slug: string;
  name: string;
  live: Fixture[];
  finishedToday: Fixture[];
};

function diaMadrid(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(d);
}

export async function gruposDirectoExtras(): Promise<GrupoExtra[]> {
  const filas = await filasDirectoVigentes();
  if (!filas) throw new Error("Directo no disponible");
  const hoy = diaMadrid(new Date());
  const porLiga = new Map<number, GrupoExtra>();
  for (const f of filas.values()) {
    const entry = EXTRA_POR_LIGA.get(f.league.id);
    if (!entry || !extraAdmite(entry, f)) continue;
    const enJuego = isLive(f);
    const deHoy = isFinal(f) && diaMadrid(new Date(f.fixture.date)) === hoy;
    if (!enJuego && !deHoy) continue;
    const g = porLiga.get(entry.leagueId) ??
      { slug: slugExtra(entry.leagueId), name: entry.name, live: [], finishedToday: [] };
    (enJuego ? g.live : g.finishedToday).push(f);
    porLiga.set(entry.leagueId, g);
  }
  const porHora = (a: Fixture, b: Fixture) => Date.parse(a.fixture.date) - Date.parse(b.fixture.date);
  return [...porLiga.values()].map((g) => ({
    ...g,
    live: g.live.sort(porHora),
    finishedToday: g.finishedToday.sort((a, b) => porHora(b, a)),
  }));
}
