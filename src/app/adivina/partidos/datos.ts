import { LALIGA } from "@/lib/sports/competitions";
import type { ComunidadPartido } from "@/lib/quiniela-liga/resumen";
import type { createClient } from "@/lib/supabase/server";
import { getMyClubLeagues, pickLeague } from "@/lib/quiniela-liga/leagues";
import { getBaremoDeLiga } from "@/lib/quiniela-liga/baremo";

export const COMPETITION = "laliga";
export const SEASON = LALIGA.season;
export const TOTAL_JORNADAS = 38;

export async function ligaActiva(userId: string, liga?: string) {
  const active = pickLeague(await getMyClubLeagues(userId), liga);
  return { active, baremo: await getBaremoDeLiga(active?.id) };
}

type TeamRow = { id: number; name: string; logo: string | null };
type MatchRow = {
  id: number;
  matchday: number | null;
  kickoff_at: string;
  score_home: number | null;
  score_away: number | null;
  finished: boolean;
  counts_for_scoring: boolean;
  status: string | null;
  live_minute: number | null;
  home: TeamRow | null;
  away: TeamRow | null;
};

export async function partidosPropios(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string | null,
  jornada: number,
  competition = COMPETITION,
  season = SEASON,
) {
  const { data: matchesData, error } = await supabase
    .from("lq_matches")
    .select(
      `id, matchday, kickoff_at, score_home, score_away, finished, counts_for_scoring, status, live_minute,
       home:team_home(id, name, logo), away:team_away(id, name, logo)`,
    )
    .eq("competition", competition)
    .eq("season", season)
    .eq("matchday", jornada)
    .order("kickoff_at", { ascending: true })
    .returns<MatchRow[]>();
  const matches = matchesData ?? [];

  const matchIds = matches.map((m) => m.id);
  const pronosticos = userId && matchIds.length
    ? await supabase.from("lq_predictions")
        .select("match_id, score_home, score_away")
        .eq("user_id", userId)
        .in("match_id", matchIds)
        .returns<{ match_id: number; score_home: number; score_away: number }[]>()
    : { data: [], error: null };

  const propios = new Map((pronosticos.data ?? []).map(p => [
    p.match_id, { home: p.score_home, away: p.score_away },
  ]));
  return {
    partidos: matches.flatMap(m => m.home && m.away ? [{
      ...m, home: m.home, away: m.away, prediction: propios.get(m.id) ?? null,
    }] : []),
    errorPartidos: !!error || matchesData == null,
    errorPronosticos: !!pronosticos.error || pronosticos.data == null,
  };
}

export async function comunidadJornada(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: number[],
) {
  const comunidad = new Map<number, ComunidadPartido>();
  if (!ids.length) return comunidad;
  try {
    const { data, error } = await supabase.rpc("lq_pronostico_comunidad_lote", { p_match_ids: ids })
      .abortSignal(AbortSignal.timeout(2000))
      .returns<(ComunidadPartido & { match_id: number })[]>();
    if (!error && Array.isArray(data)) {
      for (const fila of data) comunidad.set(fila.match_id, fila);
    } else console.warn("[afición] Lote no disponible");
  } catch {
    console.warn("[afición] Lote no disponible");
  }
  return comunidad;
}
