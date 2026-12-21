import { Search, Trophy } from "lucide-react";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  getCompetitionAllFixtures,
  edicionTerminada,
  getCompetitionFinishedFixtures,
  getCompetitionStandings,
  getCompetitionFixturesWindow,
  getCompetitionPlayerStats,
  teamAttackDefenseFromFixtures,
  isFinal,
  isLive,
  type Fixture,
  type PlayerStatLeader,
  type StandingRow,
} from "@/lib/sports/api-football";
import { attachEvents, type WcFixture } from "@/lib/sports/widget-data";
import { COMPETITIONS_BY_SLUG, resolveSeason, type Competition } from "@/lib/sports/competitions";
import { isFavorited } from "@/app/actions/favorites";
import FavoriteStar from "@/components/FavoriteStar";
import LigaTabs, { type LigaTab } from "./liga-tabs";
import SeasonSelect from "./season-select";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const competition = COMPETITIONS_BY_SLUG[slug];
  if (!competition) return {};
  return {
    title: `${competition.name} | Soy Reinaldo`,
    description: `${competition.name}: próximos partidos, tabla de clasificación y estadísticas en vivo — goleadores, asistencias y más.`,
    // Sin canónica, cada pestaña (?v=tabla, ?v=jugadores…) y cada ?season=
    // se ven como páginas distintas con el mismo contenido — el aviso
    // "Duplicada: el usuario no ha indicado ninguna versión canónica".
    alternates: { canonical: `/liga/${competition.slug}` },
  };
}

export type LigaData = {
  fixtures: Fixture[];
  finished: Fixture[];
  standings: StandingRow[];
  today: WcFixture[];
  scorers: PlayerStatLeader[];
  assists: PlayerStatLeader[];
  ratings: PlayerStatLeader[];
  cards: PlayerStatLeader[];
  /** Goleadores/asistidores con partidos que el API aún no había sumado. */
  adelantado: boolean;
  attackDefense: { attack: StandingRow[]; defense: StandingRow[] };
};

function normalizeView(v: string | undefined): LigaTab | null {
  if (v === "envivo" || v === "live" || v === "marcador") return "envivo";
  if (v === "tabla" || v === "clasificacion") return "tabla";
  if (v === "jugadores" || v === "players") return "jugadores";
  if (v === "stats" || v === "estadisticas" || v === "equipos") return "stats";
  if (v === "goleadores" || v === "estadisticas-jugadores") return "goleadores";
  if (v === "finalizados" || v === "resultados") return "finalizados";
  return v ? "partidos" : null;
}

export default async function LigaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ v?: string; season?: string }>;
}) {
  const { slug } = await params;
  const competition: Competition | undefined = COMPETITIONS_BY_SLUG[slug];
  if (!competition) notFound();

  const { v, season: seasonParam } = await searchParams;
  const selectedSeason = resolveSeason(competition, seasonParam);
  const effectiveCompetition: Competition = { ...competition, season: selectedSeason };
  // ¿La edición por defecto ya terminó? (eliminatorias, copas de verano…)
  const terminada = await edicionTerminada(competition).catch(() => false);

  let fixtures: Fixture[] = [];
  let finished: Fixture[] = [];
  let standings: StandingRow[] = [];
  let today: WcFixture[] = [];
  let players: {
    scorers: PlayerStatLeader[];
    assists: PlayerStatLeader[];
    ratings: PlayerStatLeader[];
    cards: PlayerStatLeader[];
    adelantado: boolean;
  } = { scorers: [], assists: [], ratings: [], cards: [], adelantado: false };

  try {
    const finishedP = getCompetitionFinishedFixtures(effectiveCompetition);
    const todayP = getCompetitionFixturesWindow(effectiveCompetition).then(attachEvents);
    const [fixturesR, finishedR, standingsR, todayR, playersR] = await Promise.all([
      // Todo el calendario (sports_cache, sin cuota): "Próximos partidos" se
      // navega por jornadas hasta el final de la temporada (15-oct).
      getCompetitionAllFixtures(effectiveCompetition),
      finishedP,
      getCompetitionStandings(effectiveCompetition),
      todayP,
      // Goleadores al día: suma lo que el ranking del API aún no cuenta, con
      // los partidos de hoy (en vivo, con eventos) pisando a los terminados.
      getCompetitionPlayerStats(
        effectiveCompetition,
        10,
        Promise.all([finishedP, todayP]).then(([fin, hoy]) => [...fin, ...hoy]),
      ),
    ]);
    // Próximos = todo lo no terminado; lo del día, en su versión fresca
    // (en vivo o recién acabado), igual que con los finalizados de abajo.
    const proximosById = new Map<number, Fixture>(
      fixturesR.filter((f) => !isFinal(f)).map((f) => [f.fixture.id, f]),
    );
    for (const f of todayR) {
      if (isFinal(f)) proximosById.delete(f.fixture.id);
      else proximosById.set(f.fixture.id, f);
    }
    fixtures = [...proximosById.values()].sort(
      (a, b) => new Date(a.fixture.date).getTime() - new Date(b.fixture.date).getTime(),
    );
    // `finished` viene de una caché que el cron refresca cada ~10 min — el
    // dueño reportó que un partido recién acabado tardaba en aparecer aquí
    // (y en la ficha de equipo, mismo síntoma). `today` es la ventana
    // ±12h/+14h con caché de 45s (la misma que usa la clasificación en
    // directo): se usa para PISAR/añadir la versión más fresca de cualquier
    // partido ya terminado dentro de esas 12h, antes de reordenar.
    const finishedById = new Map<number, Fixture>(finishedR.map((f) => [f.fixture.id, f]));
    for (const f of todayR) {
      if (isFinal(f)) finishedById.set(f.fixture.id, f);
    }
    finished = [...finishedById.values()].sort(
      (a, b) => new Date(b.fixture.date).getTime() - new Date(a.fixture.date).getTime(),
    );
    // competition.standingsMode === "table" para todo lo que hay en COMPETITIONS
    // hoy (solo LaLiga) → siempre fila plana, nunca por grupos.
    standings = (standingsR as StandingRow[] | null) ?? [];
    today = todayR;
    players = playersR;
  } catch {
    // estados vacíos en cada vista
  }

  const { scorers, assists, ratings, cards, adelantado } = players;
  const attackDefense = teamAttackDefenseFromFixtures(finished);

  const carryIds = today.filter(isLive).map((f) => f.fixture.id);
  const view = normalizeView(v) ?? (carryIds.length > 0 ? "envivo" : "partidos");
  const favorited = await isFavorited("competition", competition.slug);

  const data: LigaData = {
    fixtures,
    finished,
    standings,
    today,
    scorers,
    assists,
    ratings,
    cards,
    adelantado,
    attackDefense,
  };

  return (
    <main className="page">
      <section className="phero" style={{ paddingBottom: 24 }}>
        <div className="wrap">
          <p className="eyebrow">{competition.region === "Selecciones" ? "Selecciones" : "Fútbol de clubes"}</p>
          <div className="flex items-center gap-3">
            <h1 className="phero__title">
              {competition.name}
              <span className="dot">.</span>
            </h1>
            <FavoriteStar
              target={{ kind: "competition", slug: competition.slug, name: competition.name }}
              initialFavorited={favorited}
            />
          </div>
          {terminada && selectedSeason === competition.season ? (
            <p className="phero__lede">
              Edición mostrada:{" "}
              <b style={{ color: "var(--text)" }}>
                {competition.edicion ??
                  (competition.anual ? competition.season : `${competition.season}-${String(competition.season + 1).slice(2)}`)}
              </b>{" "}
              · terminada. La próxima aún no tiene calendario publicado; en cuanto salga, aparecerá aquí.
            </p>
          ) : (
            <p className="phero__lede">
              Próximos partidos, tabla de clasificación y estadísticas de la
              temporada — goleadores, asistencias y más, en vivo.
            </p>
          )}
          <div style={{ marginTop: 18, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Link href={`/liga/${competition.slug}/buscar`} className="btn btn--ghost">
              <Search className="ico-txt" aria-hidden /> Buscar equipo o jugador
            </Link>
            {competition.koStructure && (
              <Link href={`/liga/${competition.slug}/bracket`} className="btn btn--ghost">
                <Trophy className="ico-txt" aria-hidden /> Eliminatorias
              </Link>
            )}
            {competition.archivedSeasons?.length ? (
              <Suspense fallback={null}>
                <SeasonSelect
                  currentSeason={competition.season}
                  archivedSeasons={competition.archivedSeasons}
                  competitionSlug={competition.slug}
                  anual={competition.anual}
                  terminada={terminada}
                  etiquetas={competition.etiquetasTemporada}
                />
              </Suspense>
            ) : null}
          </div>
        </div>
      </section>

      {/* koStructure (con RegExp) no es serializable hacia un Client Component */}
      <LigaTabs
        competition={{ ...competition, season: selectedSeason, koStructure: undefined }}
        data={data}
        view={view}
      />
    </main>
  );
}
