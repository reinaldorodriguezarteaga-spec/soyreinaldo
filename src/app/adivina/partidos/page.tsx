import Link from "next/link";
import { Suspense } from "react";
import RetosPendientes from "@/components/RetosPendientes";
import OfertaAvisos from "@/components/OfertaAvisos";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { COMPETITIONS_BY_SLUG } from "@/lib/sports/competitions";
import LqMatchCard, { type LqMatchCardData } from "../match-card";
import { getMyClubLeagues, leagueHref, pickLeague, type ClubLeague } from "@/lib/quiniela-liga/leagues";
import { getBaremoDeLiga } from "@/lib/quiniela-liga/baremo";
import { puntosPronostico } from "@/lib/quiniela-liga/scoring";
import { cargarForma } from "@/lib/quiniela-liga/forma-datos";
import { ultimoCaraACara } from "@/lib/quiniela-liga/cara-a-cara";
import { ANFITRION_ID, type PronosticoAnfitrion } from "@/lib/quiniela-liga/anfitrion";
import { T } from "@/components/EnApp";

// La descripción no cita puntos a propósito: el baremo lo fija cada liga en
// la BD y aquí se quedaría desfasado (pasó con el 3/1 tras subir a 5/2).
export const metadata = {
  title: "Marcadores · Adivina el marcador LaLiga 2026-27 | Soy Reinaldo",
  description:
    "Adivina los resultados de LaLiga 2026-27 jornada a jornada y compite en la clasificación pública. Gratis.",
};

const COMPETITION = "laliga";
const SEASON = 2026;
const TOTAL_JORNADAS = 38;
const LOCK_LEAD_MS = 30 * 60 * 1000;
const LIVE_STATES = ["1H", "HT", "2H", "ET", "BT", "P", "LIVE"];

type TeamRow = { id: number; name: string; logo: string | null };
type MatchRow = {
  id: number;
  matchday: number | null;
  kickoff_at: string;
  score_home: number | null;
  score_away: number | null;
  finished: boolean;
  status: string | null;
  live_minute: number | null;
  home: TeamRow | null;
  away: TeamRow | null;
};

async function currentJornada(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<number> {
  const nowIso = new Date().toISOString();
  const { data: next } = await supabase
    .from("lq_matches")
    .select("matchday")
    .eq("competition", COMPETITION)
    .eq("season", SEASON)
    .gt("kickoff_at", nowIso)
    .order("kickoff_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (next?.matchday) return next.matchday;
  const { data: last } = await supabase
    .from("lq_matches")
    .select("matchday")
    .eq("competition", COMPETITION)
    .eq("season", SEASON)
    .order("kickoff_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return last?.matchday ?? 1;
}

async function cargarJornada(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  j?: string,
) {
  const parsed = Number(j);
  const jornada =
    Number.isInteger(parsed) && parsed >= 1 && parsed <= TOTAL_JORNADAS
      ? parsed
      : await currentJornada(supabase);

  const { data: matchesData, error } = await supabase
    .from("lq_matches")
    .select(
      `id, matchday, kickoff_at, score_home, score_away, finished, status, live_minute,
       home:team_home(id, name, logo), away:team_away(id, name, logo)`,
    )
    .eq("competition", COMPETITION)
    .eq("season", SEASON)
    .eq("matchday", jornada)
    .order("kickoff_at", { ascending: true })
    .returns<MatchRow[]>();
  const matches = matchesData ?? [];

  const matchIds = matches.map((m) => m.id);
  const ahora = Date.now();
  const [pronosticos, { data: anf }, duelos] = await Promise.all([
    matchIds.length
      ? supabase
          .from("lq_predictions")
          .select("match_id, score_home, score_away")
          .eq("user_id", userId)
          .in("match_id", matchIds)
      : { data: [], error: null },
    userId !== ANFITRION_ID && matchIds.length
      ? supabase.rpc("lq_pronosticos_anfitrion", { p_match_ids: matchIds })
      : { data: null },
    // Solo partidos futuros con ambos equipos, con la misma caché de un día.
    Promise.all(
      matches
        .filter((m) => m.home && m.away && new Date(m.kickoff_at).getTime() > ahora)
        .map(async (m) => [m.id, await ultimoCaraACara(m.home!.id, m.away!.id)] as const),
    ),
  ]);
  return {
    jornada,
    matches,
    errorPartidos: !!error || matchesData == null,
    pronosticos,
    anf,
    caraACara: new Map(duelos),
  };
}

export default async function QuinielaLigaPartidosPage({
  searchParams,
}: {
  searchParams: Promise<{ j?: string; liga?: string }>;
}) {
  const { j, liga } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?redirect=/adivina/partidos");

  const [
    { active, baremo },
    { jornada, matches, errorPartidos, pronosticos, anf, caraACara },
    { count: totalPredictions },
    forma,
  ] = await Promise.all([
    getMyClubLeagues(user.id).then(async (leagues) => {
      const active = pickLeague(leagues, liga);
      return { active, baremo: await getBaremoDeLiga(active?.id) };
    }),
    cargarJornada(supabase, user.id, j),
    // Solo LaLiga, sin contar los pronósticos de Champions.
    supabase
      .from("lq_predictions")
      .select("match_id, lq_matches!inner(counts_for_scoring)", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("lq_matches.counts_for_scoring", true),
    cargarForma(supabase, COMPETITION, SEASON),
  ]);

  const errorPronosticos = pronosticos.error || pronosticos.data == null;
  const predByMatch = new Map<number, { home: number; away: number }>();
  for (const p of pronosticos.data ?? []) {
    predByMatch.set(p.match_id, { home: p.score_home, away: p.score_away });
  }

  const anfitrionPorPartido = new Map<number, PronosticoAnfitrion>();
  if (anf) {
    for (const a of anf as {
      match_id: number;
      hecho: boolean;
      score_home: number | null;
      score_away: number | null;
    }[]) {
      anfitrionPorPartido.set(a.match_id, { hecho: a.hecho, home: a.score_home, away: a.score_away });
    }
  }

  const compName = COMPETITIONS_BY_SLUG[COMPETITION]?.name ?? "LaLiga";
  // Server Component: se renderiza una vez por petición, así que leer la
  // hora aquí es correcto y necesario (decide qué partidos están cerrados).
  // La regla apunta a componentes de cliente, donde sí rompería el render.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  const cards: LqMatchCardData[] = matches
    .filter((m) => m.home && m.away)
    .map((m) => {
      const kickoff = new Date(m.kickoff_at).getTime();
      const pred = predByMatch.get(m.id) ?? null;
      const hasScore = m.score_home != null && m.score_away != null;
      const points =
        m.finished && hasScore && pred
          ? puntosPronostico(
              pred,
              { home: m.score_home!, away: m.score_away! },
              baremo,
            )
          : null;
      return {
        id: m.id,
        kickoffAt: m.kickoff_at,
        compLabel: `${compName} · J${m.matchday ?? jornada}`,
        // La forma solo antes de empezar: es para decidir el pronóstico.
        home: { ...m.home!, forma: kickoff > now ? (forma.get(m.home!.id) ?? null) : null },
        away: { ...m.away!, forma: kickoff > now ? (forma.get(m.away!.id) ?? null) : null },
        prediction: pred,
        locked: kickoff - LOCK_LEAD_MS <= now,
        live: {
          scoreHome: m.score_home,
          scoreAway: m.score_away,
          finished: m.finished,
          status: m.status,
          minute: m.live_minute,
        },
        points,
        anfitrion: anfitrionPorPartido.get(m.id) ?? null,
        caraACara: caraACara.get(m.id) ?? null,
      };
    });

  const anyLive = cards.some(
    (c) => c.live.status != null && LIVE_STATES.includes(c.live.status),
  );

  return (
    <main className="page">
      <section className="phero" style={{ paddingTop: 8, paddingBottom: 24 }}>
        <div className="wrap">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">
                {anyLive && <span className="livepulse" style={{ marginRight: 8 }} />}
                <T>Adivina el marcador</T> · {compName} 2026-27
              </p>
              <h1 className="phero__title" style={{ fontSize: "clamp(2.2rem,6vw,4rem)" }}>
                Jornada {jornada}
              </h1>
            </div>
            <div style={{ color: "var(--text-dim)" }}>
              <span className="display" style={{ fontSize: "1.6rem", color: "var(--accent)" }}>
                {totalPredictions ?? 0}
              </span>
              <span> marcadores</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 20 }}>
        <div className="wrap">
          <JornadaTabs active={jornada} league={active} />

          <div style={{ marginTop: 16 }}>
            <Suspense fallback={null}>
              <RetosPendientes />
            </Suspense>
            <div style={{ marginTop: 12 }}>
              <OfertaAvisos
                clave="pronosticos"
                texto="Te recordamos los partidos que te falten por jugar y te avisamos si te retan a un duelo."
              />
            </div>
          </div>

          <p className="hint" style={{ marginTop: 16 }}>
            Se guarda solo al completar el marcador. Cada partido se cierra 30
            minutos antes del inicio. <b>Marcador exacto {baremo.exacto} pts</b>,
            acertar el ganador {baremo.acierto} {baremo.acierto === 1 ? "pt" : "pts"}.
            {(!active || active.isPublic) && " Entras automáticamente en la clasificación pública."}
          </p>

          {errorPartidos || errorPronosticos ? (
            <div className="panel mt-6" role="alert">
              {errorPartidos ? "No se pudieron cargar los partidos." : "No se pudieron cargar tus pronósticos."}{" "}
              <a href={leagueHref(`/adivina/partidos?j=${jornada}`, active)}>Volver a intentarlo</a>
            </div>
          ) : cards.length === 0 ? (
            <div
              className="panel"
              style={{
                marginTop: 24,
                padding: 32,
                textAlign: "center",
                borderStyle: "dashed",
                color: "var(--text-dim)",
              }}
            >
              No hay partidos en esta jornada todavía.
            </div>
          ) : (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {cards.map((c) => (
                <LqMatchCard key={c.id} match={c} maxPuntos={baremo.exacto} />
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function JornadaTabs({ active, league }: { active: number; league: ClubLeague | null }) {
  return (
    <nav
      aria-label="Jornadas"
      className="-mx-6 overflow-x-auto px-6 sm:mx-0 sm:px-0"
    >
      <ul
        className="flex min-w-max gap-2"
        style={{ listStyle: "none", padding: 0, margin: 0 }}
      >
        {Array.from({ length: TOTAL_JORNADAS }, (_, i) => i + 1).map((n) => (
          <li key={n}>
            <Link
              href={leagueHref(`/adivina/partidos?j=${n}`, league)}
              aria-current={n === active ? "page" : undefined}
              className={`chip-pill${n === active ? " on" : ""}`}
            >
              J{n}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
