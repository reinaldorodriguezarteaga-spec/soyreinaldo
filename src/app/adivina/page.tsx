import { EDICION_LALIGA } from "@/lib/quiniela-liga/temporada";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyClubLeagues, type ClubLeague } from "@/lib/quiniela-liga/leagues";
import Reintentar from "./reintentar";
import JoinCodeForm from "./join-code-form";
import { getBaremoPublico } from "@/lib/quiniela-liga/baremo";
import { textoBaremo } from "@/lib/quiniela-liga/league-utils";
import { T } from "@/components/EnApp";
import { COMPETICION_CHAMPIONS, TEMPORADA_CHAMPIONS } from "@/lib/quiniela-liga/champions";

export const metadata = {
  alternates: { canonical: "/adivina" },
  title: "Elige tu liga | Soy Reinaldo",
  description:
    "Entra a la liga general de LaLiga o a la liga privada de tu comunidad.",
};

/** Id (estable) de la liga pública general. El CÓDIGO y el NOMBRE se leen
 * de la BD en vivo — el dueño puede renombrarlos desde el panel de admin de
 * liga, y un código hardcodeado aquí rompía el botón "Unirme" para todo el
 * mundo (incidente 18-ago: la liga pasó de LALIGA2627 a CONOS y el enlace
 * /unirse/LALIGA2627 daba "Liga no encontrada"). */
const PUBLIC_LEAGUE_ID = "9f992fa0-5f45-4204-87a7-b4c5feda6ae1";

type LbRow = { user_id: string; total_points: number };

type PrivatePreview = {
  id: string;
  name: string;
  description: string | null;
  member_count: number;
  /** Abierta a todos (migración 104): sin candado, y trae su código. */
  abierta: boolean;
  code: string | null;
};

/**
 * Portada del hub: elegir a qué quiniela entrar. La mayoría solo tendrá la
 * general, pero cada comunidad con liga privada (la de Pacha, la primera)
 * entra a la suya desde aquí.
 */
export default async function QuinielaLigaIndex({
  searchParams,
}: {
  searchParams: Promise<{ todas?: string }>;
}) {
  const { todas } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [leagues, baremo] = await Promise.all([
    user ? getMyClubLeagues(user.id) : [],
    getBaremoPublico(),
  ]);

  if (user && leagues.length === 1 && todas !== "1") {
    // Mismos requisitos que lq_ranking_competicion (084). Basta una fila
    // para saber si juega la Champions. Ante la duda, mostrar el selector.
    const { data, error } = await supabase
      .from("lq_predictions")
      .select("match_id, lq_matches!inner(id)")
      .eq("user_id", user.id)
      .eq("lq_matches.competition", COMPETICION_CHAMPIONS)
      .eq("lq_matches.season", TEMPORADA_CHAMPIONS)
      .eq("lq_matches.finished", true)
      .not("lq_matches.score_home", "is", null)
      .not("lq_matches.score_away", "is", null)
      .gte("lq_matches.matchday", 1)
      .lte("lq_matches.matchday", 99)
      .limit(1);
    if (!error && data?.length === 0) {
      const [l] = leagues;
      redirect(l.isPublic ? "/adivina/partidos" : `/adivina/partidos?liga=${encodeURIComponent(l.id)}`);
    }
  }

  const inPublic = leagues.some((l) => l.isPublic);
  const [{ data: publicLeague }, { data: anunciadas }, champions, stats] = await Promise.all([
    inPublic
      ? { data: null }
      : supabase.from("leagues").select("code, name, description").eq("id", PUBLIC_LEAGUE_ID).maybeSingle(),
    supabase.rpc("ligas_anunciadas"),
    baremo ? supabase.rpc("lq_ranking_competicion", {
      p_comp: COMPETICION_CHAMPIONS,
      p_season: TEMPORADA_CHAMPIONS,
      p_exacto: baremo.exacto,
      p_acierto: baremo.acierto,
    }) : { data: null, error: true },
    Promise.all(leagues.map(async (l) => {
      const { data, error } = await supabase.rpc("lq_leaderboard", { p_league_id: l.id });
      if (error || data == null) return undefined;
      const rows = data as LbRow[];
      const idx = rows.findIndex((r) => r.user_id === user?.id);
      return {
        pos: idx >= 0 ? idx + 1 : null,
        points: idx >= 0 ? rows[idx].total_points : 0,
        members: rows.length,
      };
    })),
  ]);

  const memberIds = new Set(leagues.map((l) => l.id));
  const featuredPrivate = ((anunciadas ?? []) as PrivatePreview[]).filter((p) => !memberIds.has(p.id));
  const filasChampions = (champions.data ?? []) as { user_id: string; puntos: number }[];
  const idxChampions = user ? filasChampions.findIndex((r) => r.user_id === user.id) : -1;

  return (
    <main className="page">
      <section className="phero" style={{ paddingBottom: 12 }}>
        <div className="wrap">
          <p className="eyebrow"><T>Adivina el marcador · LaLiga {EDICION_LALIGA}</T></p>
          <h1 className="phero__title" style={{ fontSize: "clamp(2.2rem,6vw,4rem)", marginTop: 12 }}>
            <T>Elige tu liga</T>
          </h1>
          <p className="phero__lede" style={{ marginTop: 8 }}>
            <T>
              Tus marcadores de LaLiga puntúan en todas tus ligas de esa competición,
              cada una con sus normas.
            </T>
          </p>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 20 }}>
        <div className="wrap" style={{ display: "grid", gap: 16 }}>
          {leagues.map((l, i) => (
            <LeagueCard key={l.id} league={l} stats={stats[i]} />
          ))}

          {!inPublic && !publicLeague && (
            <div className="panel" style={{ padding: 24 }}>
              <h2 style={{ margin: 0, fontSize: "1.3rem" }}>Liga general de LaLiga</h2>
              <p role="status">No hemos podido cargar la liga general. Inténtalo de nuevo.</p>
              <Reintentar />
            </div>
          )}

          {!inPublic && publicLeague && (
            <div className="panel" style={{ padding: 24 }}>
              <h2 style={{ margin: 0, fontSize: "1.3rem" }}><T>{publicLeague.name}</T></h2>
              <p style={{ color: "var(--text-dim)", margin: "8px 0 16px" }}>
                <T>
                  {publicLeague.description ??
                    `La general, abierta a todo el mundo. ${textoBaremo(baremo)}.`}
                </T>
              </p>
              <Link
                href={`/unirse/${encodeURIComponent(publicLeague.code)}`}
                className="btn btn--accent"
              >
                Unirme <span className="arr">→</span>
              </Link>
            </div>
          )}

          {featuredPrivate.map((p) => (
            <div key={p.id} className="panel" style={{ padding: 24 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: "1.3rem" }}><T>{p.name}</T></h2>
                {!p.abierta && (
                <span
                  style={{
                    fontFamily: "var(--font-mono-stack)",
                    fontSize: "0.7rem",
                    letterSpacing: "0.1em",
                    color: "var(--text-dim)",
                    border: "1px solid var(--line)",
                    borderRadius: 999,
                    padding: "3px 10px",
                  }}
                >
                  🔒 PRIVADO
                </span>
                )}
              </div>
              <p style={{ color: "var(--text-dim)", margin: "8px 0 16px" }}>
                <T>{p.description ?? "Liga privada de su comunidad."}</T>
                {p.member_count > 0 &&
                  ` · ${p.member_count} ${p.member_count === 1 ? "jugador" : "jugadores"}`}
              </p>
              {p.abierta && p.code ? (
                <Link href={`/unirse/${encodeURIComponent(p.code)}`} className="btn btn--accent">
                  Unirme <span className="arr">→</span>
                </Link>
              ) : (
                <Link href="#codigo" className="btn btn--accent">
                  Acceder <span className="arr">→</span>
                </Link>
              )}
            </div>
          ))}

          {!user && (
            <div className="panel" style={{ padding: 24 }}>
              <h2 style={{ margin: 0, fontSize: "1.3rem" }}>Entra para jugar</h2>
              <p style={{ color: "var(--text-dim)", margin: "8px 0 16px" }}>
                <T>Con tu cuenta guardas marcadores y apareces en la clasificación.</T>
              </p>
              <Link href="/login?redirect=/adivina" className="btn btn--accent">
                Iniciar sesión <span className="arr">→</span>
              </Link>
            </div>
          )}

          <div id="codigo" className="panel" style={{ padding: 24, scrollMarginTop: 90 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
              <T>¿Te han invitado a una liga privada?</T>
            </h2>
            <p style={{ color: "var(--text-dim)", margin: "8px 0 16px" }}>
              Escribe el código que te han pasado y entras a la de tu comunidad.
            </p>
            <JoinCodeForm />
          </div>

          <div className="panel qcard-champions" style={{ padding: 24 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: "1.3rem" }}>🏆 <T>Adivina el marcador de la Champions</T></h2>
              <span className="mono" style={{ fontSize: "0.7rem", letterSpacing: "0.1em", color: "var(--text-dim)" }}>
                2026-27 · OTRA COMPETICIÓN
              </span>
            </div>
            <p style={{ color: "var(--text-dim)", margin: "8px 0 16px" }}>
              <T>
                Adivina la Champions jornada a jornada, de la fase liga a la final, con su propia clasificación:
                aquí no suman los puntos de LaLiga.
              </T>
              {champions.error || champions.data == null
                ? " Clasificación no disponible."
                : idxChampions >= 0
                  ? ` Vas ${idxChampions + 1}.º de ${filasChampions.length} con ${filasChampions[idxChampions].puntos} puntos.`
                  : filasChampions.length > 0
                    ? ` Ya juegan ${filasChampions.length}.`
                    : ""}
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {(champions.error || champions.data == null) && <Reintentar />}
              <Link href="/adivina-champions" className="btn">
                <T>Jugar</T> <span className="arr">→</span>
              </Link>
              <Link href="/adivina-champions?vista=clasificacion" className="btn">
                Clasificación
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function LeagueCard({
  league,
  stats,
}: {
  league: ClubLeague;
  stats?: { pos: number | null; points: number; members: number };
}) {
  // Por id, no por código: el código es la llave de entrada (ver leagueHref).
  const base = league.isPublic
    ? "/adivina/partidos"
    : `/adivina/partidos?liga=${encodeURIComponent(league.id)}`;
  const ranking = league.isPublic
    ? "/adivina/ranking"
    : `/adivina/ranking?liga=${encodeURIComponent(league.id)}`;

  return (
    <div className="panel" style={{ padding: 24 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: "1.3rem" }}><T>{league.name}</T></h2>
        {!league.isPublic && (
          <span
            style={{
              fontFamily: "var(--font-mono-stack)",
              fontSize: "0.7rem",
              letterSpacing: "0.1em",
              color: "var(--text-dim)",
              border: "1px solid var(--line)",
              borderRadius: 999,
              padding: "3px 10px",
            }}
          >
            {league.role === "admin" ? `PRIVADA · ${league.code}` : "PRIVADA"}
          </span>
        )}
        {league.role === "admin" && (
          <span style={{ fontSize: "0.75rem", color: "var(--accent)" }}>Eres admin</span>
        )}
      </div>

      <p style={{ color: "var(--text-dim)", margin: "8px 0 16px" }}>
        <T>
          {league.description ??
            "Marcador exacto y acierto de ganador, más los picks especiales de temporada."}
        </T>
      </p>

      {stats ? (
        <p style={{ margin: "0 0 16px", fontSize: "0.9rem" }}>
          {stats.pos ? `Vas ${stats.pos}º` : "Sin puntuar todavía"} ·{" "}
          {stats.points} pts · {stats.members}{" "}
          {stats.members === 1 ? "jugador" : "jugadores"}
        </p>
      ) : (
        <p style={{ margin: "0 0 16px", fontSize: "0.9rem" }}>Clasificación no disponible. <Reintentar /></p>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link href={base} className="btn btn--accent">
          <T>Jugar</T> <span className="arr">→</span>
        </Link>
        <Link href={ranking} className="btn">
          Clasificación
        </Link>
        {(!league.isPublic || league.role === "admin") && (
          <Link href={`/adivina/liga/${encodeURIComponent(league.id)}`} className="btn">
            {league.role === "admin" ? "Gestionar" : "La liga"}
          </Link>
        )}
      </div>
    </div>
  );
}
