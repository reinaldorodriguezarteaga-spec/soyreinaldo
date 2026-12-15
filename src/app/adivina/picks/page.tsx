import { EDICION_LALIGA } from "@/lib/quiniela-liga/temporada";
import { LALIGA } from "@/lib/sports/competitions";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PicksForm, { type PickTeam } from "./picks-form";
import MidseasonPicksForm from "./midseason-picks-form";
import { T } from "@/components/EnApp";

export const metadata = {
  title: `Selecciones especiales · Adivina el marcador LaLiga ${EDICION_LALIGA} | Soy Reinaldo`,
};

type TeamMini = { id: number; name: string } | null;
type MdRow = { home: TeamMini; away: TeamMini };

export default async function QuinielaLigaPicksPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?redirect=/adivina/picks");

  // Los 20 equipos de LaLiga salen de la jornada 1 (todos juegan).
  const { data: mdRows } = await supabase
    .from("lq_matches")
    .select("home:team_home(id, name), away:team_away(id, name)")
    .eq("competition", "laliga")
    .eq("season", LALIGA.season)
    .eq("matchday", 1)
    .returns<MdRow[]>();

  const byId = new Map<number, PickTeam>();
  for (const r of mdRows ?? []) {
    if (r.home) byId.set(r.home.id, r.home);
    if (r.away) byId.set(r.away.id, r.away);
  }
  const teams = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));

  // Un único candado para TODOS los picks especiales: cierran al arrancar
  // la jornada 6 (antes campeón/pichichi/descensos cerraban en la jornada 1,
  // unificado a petición del dueño — ver migración 034).
  const [{ data: pick }, { data: midPick }, { data: matchday6Started }] =
    await Promise.all([
      supabase
        .from("lq_season_picks")
        .select("champion_team, pichichi_name, relegated_teams")
        .eq("user_id", user.id)
        .eq("competition", LALIGA.slug)
        .eq("season", LALIGA.season)
        .maybeSingle(),
      supabase
        .from("lq_midseason_picks")
        .select("best_gk_name, best_assist_name, best_defense_team, best_attack_team, mvp_name")
        .eq("user_id", user.id)
        .eq("competition", LALIGA.slug)
        .eq("season", LALIGA.season)
        .maybeSingle(),
      supabase.rpc("lq_matchday_started", {
        p_comp: "laliga",
        p_season: LALIGA.season,
        p_matchday: 6,
      }),
    ]);

  const initial = {
    champion: pick?.champion_team ?? null,
    pichichi: pick?.pichichi_name ?? "",
    relegated: (pick?.relegated_teams ?? []) as number[],
  };
  const locked = matchday6Started === true;

  const midInitial = {
    bestGk: midPick?.best_gk_name ?? "",
    bestAssist: midPick?.best_assist_name ?? "",
    bestDefenseTeam: midPick?.best_defense_team ?? null,
    bestAttackTeam: midPick?.best_attack_team ?? null,
    mvp: midPick?.mvp_name ?? "",
  };
  const midLocked = locked;

  return (
    <main className="page">
      <section className="phero" style={{ paddingTop: 8, paddingBottom: 20 }}>
        <div className="wrap">
          <p className="eyebrow"><T>Adivina el marcador · LaLiga {EDICION_LALIGA}</T></p>
          <h1 className="phero__title" style={{ fontSize: "clamp(2rem,5vw,3.4rem)" }}>
            Selecciones especiales
          </h1>
          <p className="phero__lede" style={{ marginTop: 8 }}>
            Aciertos que suman a tu clasificación. Cada bloque se bloquea en
            un momento distinto — mira la fecha límite de cada uno.
          </p>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 16, paddingBottom: 16 }}>
        <div className="wrap" style={{ maxWidth: 620 }}>
          <div className="shead" style={{ marginBottom: 16 }}>
            <div>
              <p className="eyebrow">Temporada completa</p>
              <h2 style={{ fontFamily: "var(--font-display-stack)", fontWeight: 900, textTransform: "uppercase", fontSize: "1.6rem", margin: 0 }}>
                Campeón, pichichi y descensos
              </h2>
            </div>
            <span className="sh-note">editables hasta que arranque LaLiga</span>
          </div>
          <PicksForm teams={teams} initial={initial} locked={locked} />
        </div>
      </section>

      <section className="section" style={{ paddingTop: 8 }}>
        <div className="wrap" style={{ maxWidth: 620 }}>
          <div className="shead" style={{ marginBottom: 16 }}>
            <div>
              <p className="eyebrow">Más margen</p>
              <h2 style={{ fontFamily: "var(--font-display-stack)", fontWeight: 900, textTransform: "uppercase", fontSize: "1.6rem", margin: 0 }}>
                Picks de mitad de temporada
              </h2>
            </div>
            <span className="sh-note">
              editables hasta que arranque la jornada 6
            </span>
          </div>
          <MidseasonPicksForm teams={teams} initial={midInitial} locked={midLocked} />
        </div>
      </section>
    </main>
  );
}
