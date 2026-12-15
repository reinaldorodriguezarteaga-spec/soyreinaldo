"use server";

import { LALIGA } from "@/lib/sports/competitions";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Da de alta al usuario en una liga de clubes si aún no tiene ninguna: la
 * pública ("Quiniela LaLiga 2026-27") sin fricción. Quien ya entró por
 * invitación a una liga privada — la comunidad de Pacha, p.ej. — se queda
 * solo en la suya y no aparece en la clasificación general.
 */
async function ensureLeague(supabase: SupabaseClient) {
  await supabase.rpc("lq_ensure_league");
}

export type SaveResult =
  | { ok: true }
  | { ok: false; reason: "auth" | "locked" | "error"; message: string };

/**
 * Guarda (o actualiza) el marcador pronosticado de un partido de la quiniela
 * de clubes. El candado de 30 min lo impone la RLS de `lq_predictions`; aquí
 * solo traducimos el error a un motivo legible. De paso da de alta al usuario
 * en su liga (idempotente) para que aparezca en el ranking.
 */
export async function savePrediction(
  matchId: number,
  scoreHome: number,
  scoreAway: number,
): Promise<SaveResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "auth", message: "Inicia sesión" };

  if (
    !Number.isInteger(scoreHome) ||
    !Number.isInteger(scoreAway) ||
    scoreHome < 0 ||
    scoreAway < 0 ||
    scoreHome > 99 ||
    scoreAway > 99
  ) {
    return { ok: false, reason: "error", message: "Marcador inválido" };
  }

  // Alta en la liga solo con partidos de LaLiga: quien juega solo la
  // Champions (otra quiniela, counts_for_scoring = false) no debe aparecer
  // con 0 puntos en la clasificación de LaLiga.
  const { data: partido } = await supabase
    .from("lq_matches")
    .select("counts_for_scoring")
    .eq("id", matchId)
    .maybeSingle<{ counts_for_scoring: boolean }>();
  if (partido?.counts_for_scoring) await ensureLeague(supabase);

  const { error } = await supabase.from("lq_predictions").upsert({
    user_id: user.id,
    match_id: matchId,
    score_home: scoreHome,
    score_away: scoreAway,
  });

  if (error) {
    // La RLS rechaza inserciones/updates a <30 min del kickoff.
    if (/row-level security|policy|violates/i.test(error.message)) {
      return { ok: false, reason: "locked", message: "Cerrado (falta <30min)" };
    }
    return { ok: false, reason: "error", message: "No se pudo guardar" };
  }
  return { ok: true };
}

/** Alta explícita en la quiniela (botón "Unirme", sin código). */
export async function joinQuinielaLiga(): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };
  const { error } = await supabase.rpc("lq_ensure_league");
  return { ok: !error };
}

export type PicksResult =
  | { ok: true }
  | { ok: false; reason: "auth" | "locked" | "error"; message: string };

/**
 * Guarda las selecciones especiales de temporada (campeón, pichichi, hasta 3
 * descendidos). La RLS bloquea la escritura una vez arrancada LaLiga. De paso
 * da de alta al usuario en su liga.
 */
export async function saveSeasonPicks(
  championTeam: number | null,
  pichichiName: string,
  relegatedTeams: number[],
): Promise<PicksResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "auth", message: "Inicia sesión" };

  const rel = [
    ...new Set(relegatedTeams.filter((n) => Number.isInteger(n) && n > 0)),
  ].slice(0, 3);

  await ensureLeague(supabase);

  const { error } = await supabase.from("lq_season_picks").upsert({
    user_id: user.id,
    competition: "laliga",
    season: LALIGA.season,
    champion_team: championTeam,
    pichichi_name: pichichiName.trim() || null,
    relegated_teams: rel,
  });

  if (error) {
    if (/row-level security|policy|violates/i.test(error.message)) {
      return {
        ok: false,
        reason: "locked",
        message: "Los picks ya están cerrados (LaLiga arrancó)",
      };
    }
    return { ok: false, reason: "error", message: "No se pudo guardar" };
  }
  return { ok: true };
}

/**
 * Guarda los picks especiales "de mitad de temporada" (Zamora, máximo
 * asistidor, MVP, equipo menos goleado, equipo más goleador). A diferencia
 * de `saveSeasonPicks`, la RLS de `lq_midseason_picks` los bloquea al
 * arrancar la jornada 6, no la 1 — dan más margen porque se deciden mejor
 * tras ver algo de forma.
 */
export async function saveMidseasonPicks(
  bestGk: string,
  bestAssist: string,
  bestDefenseTeam: number | null,
  bestAttackTeam: number | null,
  mvp: string,
): Promise<PicksResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "auth", message: "Inicia sesión" };

  await ensureLeague(supabase);

  const { error } = await supabase.from("lq_midseason_picks").upsert({
    user_id: user.id,
    competition: "laliga",
    season: LALIGA.season,
    best_gk_name: bestGk.trim() || null,
    best_assist_name: bestAssist.trim() || null,
    best_defense_team: bestDefenseTeam,
    best_attack_team: bestAttackTeam,
    mvp_name: mvp.trim() || null,
  });

  if (error) {
    if (/row-level security|policy|violates/i.test(error.message)) {
      return {
        ok: false,
        reason: "locked",
        message: "Estos picks ya están cerrados (empezó la jornada 6)",
      };
    }
    return { ok: false, reason: "error", message: "No se pudo guardar" };
  }
  return { ok: true };
}
