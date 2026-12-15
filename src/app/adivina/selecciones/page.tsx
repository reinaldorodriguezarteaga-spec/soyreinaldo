import { EDICION_LALIGA } from "@/lib/quiniela-liga/temporada";
import { LALIGA } from "@/lib/sports/competitions";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SeleccionesView, {
  type SeleccionMatch,
  type SeleccionMember,
} from "./selecciones-view";
import {
  getMyClubLeagues,
  pickLeague,
} from "@/lib/quiniela-liga/leagues";
import LeagueSwitcher from "../league-switcher";
import { getBaremoDeLiga } from "@/lib/quiniela-liga/baremo";
import { T } from "@/components/EnApp";

export const metadata = {
  title: `Selecciones · Adivina el marcador LaLiga ${EDICION_LALIGA} | Soy Reinaldo`,
};

/** Liga pública "Quiniela LaLiga 2026-27": el destino por defecto. */
const PUBLIC_LEAGUE_ID = "9f992fa0-5f45-4204-87a7-b4c5feda6ae1";
const LIVE_STATES = ["1H", "HT", "2H", "ET", "BT", "P", "LIVE"];

type TeamMini = { name: string; logo: string | null } | null;
type MatchRow = {
  id: number;
  kickoff_at: string;
  score_home: number | null;
  score_away: number | null;
  finished: boolean;
  status: string | null;
  live_minute: number | null;
  home: TeamMini;
  away: TeamMini;
};
type LbRow = { user_id: string; display_name: string };

export default async function QuinielaLigaSeleccionesPage({
  searchParams,
}: {
  searchParams: Promise<{ liga?: string }>;
}) {
  const { liga } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?redirect=" + encodeURIComponent("/adivina/selecciones" + (liga ? "?liga=" + encodeURIComponent(liga) : "")));

  // Solo se ven los pronósticos de la gente de TU liga (además, la RLS de
  // lq_predictions no deja leerlos hasta que el partido ha empezado).
  const leagues = await getMyClubLeagues(user.id);
  const active = pickLeague(leagues, liga);

  const nowIso = new Date().toISOString();

  const [{ data: lb }, { data: matchRows }] = await Promise.all([
    supabase.rpc("lq_leaderboard", { p_league_id: active?.id ?? PUBLIC_LEAGUE_ID }),
    supabase
      .from("lq_matches")
      .select(
        `id, kickoff_at, score_home, score_away, finished, status, live_minute,
         home:team_home(name, logo), away:team_away(name, logo)`,
      )
      .eq("competition", "laliga")
      .eq("season", LALIGA.season)
      .lte("kickoff_at", nowIso)
      .order("kickoff_at", { ascending: false })
      .limit(30)
      .returns<MatchRow[]>(),
  ]);

  // Las normas de ESTA liga: los puntos de cada pick se pintan con su baremo.
  const baremo = await getBaremoDeLiga(active?.id ?? PUBLIC_LEAGUE_ID);

  const members: SeleccionMember[] = ((lb ?? []) as LbRow[]).map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
  }));

  const matches = matchRows ?? [];
  const matchIds = matches.map((m) => m.id);

  const picksByMatch = new Map<number, Map<string, { home: number; away: number }>>();
  if (matchIds.length > 0) {
    const { data: preds } = await supabase
      .from("lq_predictions")
      .select("user_id, match_id, score_home, score_away")
      .in("match_id", matchIds);
    for (const p of preds ?? []) {
      let m = picksByMatch.get(p.match_id);
      if (!m) {
        m = new Map();
        picksByMatch.set(p.match_id, m);
      }
      m.set(p.user_id, { home: p.score_home, away: p.score_away });
    }
  }

  const seleccionMatches: SeleccionMatch[] = matches.map((m) => ({
    id: m.id,
    kickoffAt: m.kickoff_at,
    homeName: m.home?.name ?? "—",
    homeLogo: m.home?.logo ?? null,
    awayName: m.away?.name ?? "—",
    awayLogo: m.away?.logo ?? null,
    scoreHome: m.score_home,
    scoreAway: m.score_away,
    finished: m.finished,
    live: m.status != null && LIVE_STATES.includes(m.status),
    minute: m.live_minute,
    compLabel: "LaLiga",
    picks: picksByMatch.get(m.id) ?? new Map(),
  }));

  return (
    <main className="page">
      <section className="phero" style={{ paddingTop: 8, paddingBottom: 16 }}>
        <div className="wrap">
          <p className="eyebrow">
            <T>
              {active && !active.isPublic
                ? `${active.name} · LaLiga ${EDICION_LALIGA}`
                : `Adivina el marcador · LaLiga ${EDICION_LALIGA}`}
            </T>
          </p>
          <h1 className="phero__title" style={{ fontSize: "clamp(2rem,5vw,3.2rem)" }}>
            Selecciones
          </h1>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 12 }}>
        <div className="wrap">
          <LeagueSwitcher
            leagues={leagues}
            active={active}
            basePath="/adivina/selecciones"
          />
          {!baremo && <p>Puntos pendientes.</p>}
          <SeleccionesView
            matches={seleccionMatches}
            members={members}
            currentUserId={user.id}
            baremo={baremo}
          />
        </div>
      </section>
    </main>
  );
}
