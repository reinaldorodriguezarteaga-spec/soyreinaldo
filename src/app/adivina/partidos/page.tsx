import { EDICION_LALIGA } from "@/lib/quiniela-liga/temporada";
import Aficion from "./aficion";
import { destinoAcceso } from "@/lib/destino-acceso";
import { limiteInicio } from "@/lib/quiniela-liga/pronosticos";
import Link from "next/link";
import { Suspense } from "react";
import RetosPendientes from "@/components/RetosPendientes";
import OfertaAvisos from "@/components/OfertaAvisos";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { COMPETITIONS_BY_SLUG } from "@/lib/sports/competitions";
import { PartidosJornada, TiraJornadas } from "./jornada";
import type { LqMatchCardData } from "../match-card";
import { leagueHref, type ClubLeague } from "@/lib/quiniela-liga/leagues";
import { COMPETITION, SEASON, TOTAL_JORNADAS, comunidadJornada, ligaActiva, partidosPropios } from "./datos";
import { posicion } from "@/lib/quiniela-liga/resumen";
import { resultadoJornada } from "@/lib/quiniela-liga/marcadores";
import { cargarFormaConHistorial } from "@/lib/quiniela-liga/forma-datos";
import { ultimoDuelo } from "@/lib/quiniela-liga/forma";
import { ANFITRION_ID, type PronosticoAnfitrion } from "@/lib/quiniela-liga/anfitrion";
import { T } from "@/components/EnApp";

// La descripción no cita puntos a propósito: el baremo lo fija cada liga en
// la BD y aquí se quedaría desfasado (pasó con el 3/1 tras subir a 5/2).
export const metadata = {
  title: `Marcadores · Adivina el marcador LaLiga ${EDICION_LALIGA} | Soy Reinaldo`,
  description:
    `Adivina los resultados de LaLiga ${EDICION_LALIGA} jornada a jornada y compite en la clasificación pública. Gratis.`,
};

const LIVE_STATES = ["1H", "HT", "2H", "ET", "BT", "P", "LIVE"];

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

  const datos = await partidosPropios(supabase, userId, jornada);
  const ids = datos.partidos.map(m => m.id);
  const comunidad = comunidadJornada(supabase, ids);
  const { data: anf } = await (
    userId !== ANFITRION_ID && ids.length
      ? supabase.rpc("lq_pronosticos_anfitrion", { p_match_ids: ids })
      : { data: null }
  );
  return { jornada, ...datos, anf, comunidad };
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
  if (!user) {
    const vista = new URLSearchParams({ liga: liga ?? "", j: j ?? "" });
    redirect("/login?redirect=" + encodeURIComponent(destinoAcceso("/adivina/partidos?" + vista)));
  }

  const [
    { active, baremo, puesto },
    { jornada, partidos, errorPartidos, errorPronosticos, anf, comunidad },
    { forma, historial },
  ] = await Promise.all([
    ligaActiva(user.id, liga).then(async datos => {
      const { data } = datos.active
        ? await supabase.rpc("lq_leaderboard", { p_league_id: datos.active.id })
        : { data: null };
      return { ...datos, puesto: data ? posicion(data, user.id) : null };
    }),
    cargarJornada(supabase, user.id, j),
    cargarFormaConHistorial(supabase, COMPETITION, SEASON),
  ]);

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

  const cards: LqMatchCardData[] = partidos.map((m) => {
    const kickoff = Date.parse(m.kickoff_at);
    const { points, tipo } = resultadoJornada(m, baremo);
    return {
      id: m.id,
      kickoffAt: m.kickoff_at,
      compLabel: `${compName} · J${m.matchday ?? jornada}`,
      // La forma solo antes de empezar: es para decidir el pronóstico.
      home: { ...m.home, forma: kickoff > now ? (forma.get(m.home.id) ?? null) : null },
      away: { ...m.away, forma: kickoff > now ? (forma.get(m.away.id) ?? null) : null },
      aficion: <Aficion lote={comunidad} partido={m} />,
      prediction: m.prediction,
      locked: kickoff <= limiteInicio(now),
      live: {
        scoreHome: m.score_home,
        scoreAway: m.score_away,
        finished: m.finished,
        status: m.status,
        minute: m.live_minute,
      },
      points,
      tipo,
      sinPuntos: !m.counts_for_scoring,
      anfitrion: anfitrionPorPartido.get(m.id) ?? null,
      caraACara: kickoff > now ? ultimoDuelo(historial, m.home, m.away) : null,
    };
  });

  const anyLive = cards.some(
    (c) => c.live.status != null && LIVE_STATES.includes(c.live.status),
  );

  return (
    <main className="page">
      <section className="phero" style={{ paddingTop: 8, paddingBottom: 24 }}>
        <div className="wrap">
          <p className="eyebrow">
            {anyLive && <span className="livepulse" style={{ marginRight: 8 }} />}
            <T>Adivina el marcador</T> · {compName} {EDICION_LALIGA}
          </p>
          <h1 className="phero__title" style={{ fontSize: "clamp(2.2rem,6vw,4rem)" }}>
            Jornada {jornada}
          </h1>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 20 }}>
        <div className="wrap">
          <PartidosJornada
            key={jornada}
            jornada={jornada}
            liga={active?.name ?? "Liga pública"}
            ligaId={active?.id}
            ranking={leagueHref("/adivina/ranking", active)}
            puesto={puesto}
            cards={errorPartidos || errorPronosticos ? [] : cards}
          >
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
              minutos antes del inicio. {baremo ? <><b>Marcador exacto {baremo.exacto} pts</b>,
              acertar el ganador {baremo.acierto} {baremo.acierto === 1 ? "pt" : "pts"}.</> : "Puntos pendientes."}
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
            ) : null}
          </PartidosJornada>
        </div>
      </section>
    </main>
  );
}

function JornadaTabs({ active, league }: { active: number; league: ClubLeague | null }) {
  return (
    <TiraJornadas active={active}>
      <ul
        className="flex min-w-max gap-2"
        style={{ listStyle: "none", paddingInline: "50%", margin: 0 }}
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
    </TiraJornadas>
  );
}
