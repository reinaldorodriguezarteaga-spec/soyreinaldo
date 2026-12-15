import { LALIGA } from "@/lib/sports/competitions";
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { equiposEnEspanol } from "@/lib/sports/nombres";
import { jornadaChampions } from "@/lib/quiniela-liga/champions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Re-sincroniza la FECHA de los partidos de la quiniela de clubes.
 *
 * Por qué hace falta: cuando LaLiga aplaza un partido, API-Football le cambia
 * la fecha pero `lq_matches.kickoff_at` se queda con la vieja. Y la ventana de
 * la ingesta en vivo (`lq_matches_pending_ingest`, de −4h a +5min, más los que
 * sigan en juego — migración 052) se calcula
 * sobre NUESTRA fecha — así que el partido pasa desapercibido el día que se
 * juega de verdad y se queda sin marcador para siempre. Le pasó a
 * Celta-Osasuna de la jornada 1, movido del 16 al 27 de agosto.
 *
 * Una sola llamada a API-Football por competición (`/fixtures?league&season`,
 * 380 partidos de una vez), y solo toca las filas cuya fecha ha cambiado.
 * No toca marcadores: de eso ya se encarga la ingesta.
 *
 * Auth: header `Authorization: Bearer ${CRON_SECRET}`, igual que las otras
 * rutas de cron. Lo llama el job de pg_cron `fechas-lq` (migración 043).
 */

/** Competiciones de la quiniela de clubes: slug en BD → liga/temporada API.
 * La Champions (21-oct) además CREA los partidos que falten —las
 * eliminatorias aparecen según avanza el sorteo— y van con
 * counts_for_scoring = false: es otra quiniela (migración 084). */
const COMPETITIONS = [
  { competition: "laliga", leagueId: 140, season: LALIGA.season, crear: false },
  { competition: "champions", leagueId: 2, season: 2026, crear: true },
];

type ApiFixture = {
  fixture: { id: number; date: string; status?: { short: string } };
  league?: { round: string };
  teams?: { home: { id: number; name: string; logo: string }; away: { id: number; name: string; logo: string } };
  goals?: { home: number | null; away: number | null };
};

/** Da de alta los partidos (y equipos) que aún no estén. Nunca pisa filas
 * existentes: de los cambios de fecha se encarga el bucle de abajo y de los
 * marcadores, la ingesta. */
async function crearPartidos(
  supabase: SupabaseClient,
  c: (typeof COMPETITIONS)[number],
  list: ApiFixture[],
): Promise<number> {
  const nuevos = list
    .map((f) => ({ f: equiposEnEspanol(f), jornada: f.league ? jornadaChampions(f.league.round) : null }))
    .filter((x): x is { f: ApiFixture & Required<Pick<ApiFixture, "teams">>; jornada: number } => x.jornada != null && !!x.f.teams);
  if (nuevos.length === 0) return 0;
  const equipos = new Map<number, { id: number; name: string; logo: string }>();
  // Solo las columnas de lq_teams: el equipo del API trae también `winner`.
  for (const { f } of nuevos) {
    for (const t of [f.teams.home, f.teams.away]) equipos.set(t.id, { id: t.id, name: t.name, logo: t.logo });
  }
  const { error: errEquipos } = await supabase
    .from("lq_teams")
    .upsert([...equipos.values()], { onConflict: "id", ignoreDuplicates: true });
  if (errEquipos) throw new Error(`lq_teams: ${errEquipos.message}`);
  const FINAL = ["FT", "AET", "PEN"];
  const { data, error } = await supabase
    .from("lq_matches")
    .upsert(
      nuevos.map(({ f, jornada }) => {
        const terminado = FINAL.includes(f.fixture.status?.short ?? "");
        return {
          id: f.fixture.id,
          competition: c.competition,
          season: c.season,
          matchday: jornada,
          round: f.league?.round ?? null,
          team_home: f.teams.home.id,
          team_away: f.teams.away.id,
          kickoff_at: f.fixture.date,
          status: f.fixture.status?.short ?? null,
          finished: terminado,
          score_home: terminado ? (f.goals?.home ?? null) : null,
          score_away: terminado ? (f.goals?.away ?? null) : null,
          counts_for_scoring: false,
        };
      }),
      { onConflict: "id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw new Error(`lq_matches: ${error.message}`);
  return data?.length ?? 0;
}

export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (
    !process.env.CRON_SECRET ||
    auth !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!supabaseUrl || !serviceRoleKey || !apiKey) {
    return NextResponse.json({ error: "Missing env vars" }, { status: 500 });
  }
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const moved: { id: number; from: string; to: string }[] = [];
  const errors: string[] = [];
  let creados = 0;

  for (const c of COMPETITIONS) {
    try {
      const res = await fetch(
        `https://v3.football.api-sports.io/fixtures?league=${c.leagueId}&season=${c.season}`,
        { headers: { "x-apisports-key": apiKey }, cache: "no-store" },
      );
      const body = (await res.json()) as {
        response?: ApiFixture[];
        errors?: unknown;
      };
      const list = body.response ?? [];
      console.log(
        `[apif] fixtures?league=${c.leagueId} status=${res.status} fixtures=${list.length}`,
      );
      if (list.length === 0) {
        errors.push(`${c.competition}: la API no devolvió partidos`);
        continue;
      }
      if (c.crear) creados += await crearPartidos(supabase, c, list);

      // Solo los que aún no han terminado: reescribir la fecha de un partido
      // ya jugado no aporta nada y arriesga a pisar datos buenos.
      const { data: rows } = await supabase
        .from("lq_matches")
        .select("id, kickoff_at, status")
        .eq("competition", c.competition)
        .eq("season", c.season)
        .eq("finished", false)
        .returns<{ id: number; kickoff_at: string; status: string | null }[]>();

      const nuestros = new Map((rows ?? []).map((r) => [r.id, r]));

      for (const f of list) {
        const fila = nuestros.get(f.fixture.id);
        if (!fila) continue;
        const actual = fila.kickoff_at;
        // Un aplazado/suspendido/cancelado que el API vuelve a programar
        // (NS/TBD): hay que quitarle esa marca, o la ingesta (que no pide los
        // PST/ABD/CANC) no lo vería nunca y no puntuaría. 13-oct: el
        // Rayo–Athletic de la J8 quedó ABD esperando fecha nueva.
        const apiEstado = f.fixture.status?.short ?? null;
        const reprogramado =
          !!fila.status &&
          ["PST", "ABD", "CANC"].includes(fila.status) &&
          !!apiEstado &&
          !["PST", "ABD", "CANC"].includes(apiEstado);
        // Comparamos por instante, no por texto: los formatos difieren.
        const mismaHora = new Date(actual).getTime() === new Date(f.fixture.date).getTime();
        if (mismaHora && !reprogramado) continue;
        const { error } = await supabase
          .from("lq_matches")
          .update(
            reprogramado
              ? { kickoff_at: f.fixture.date, status: apiEstado }
              : { kickoff_at: f.fixture.date },
          )
          .eq("id", f.fixture.id);
        if (error) {
          errors.push(`${f.fixture.id}: ${error.message}`);
          continue;
        }
        moved.push({ id: f.fixture.id, from: actual, to: f.fixture.date });
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }

  return NextResponse.json({
    ok: errors.length === 0,
    moved: moved.length,
    creados,
    changes: moved,
    errors,
  });
}
