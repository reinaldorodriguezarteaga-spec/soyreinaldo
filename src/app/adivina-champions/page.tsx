import { comunidadJornada, partidosPropios } from "../adivina/partidos/datos";
import Reintentar from "../adivina/reintentar";
import Aficion from "../adivina/partidos/aficion";
import type { Baremo } from "@/lib/quiniela-liga/scoring";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { T } from "@/components/EnApp";
import { createClient } from "@/lib/supabase/server";
import LqMatchCard, { type LqMatchCardData } from "../adivina/match-card";
import { getBaremoPublico } from "@/lib/quiniela-liga/baremo";
import { puntosPronostico } from "@/lib/quiniela-liga/scoring";
import { ANFITRION_ID, type PronosticoAnfitrion } from "@/lib/quiniela-liga/anfitrion";
import { COMPETICION_CHAMPIONS, JORNADAS_CHAMPIONS, TEMPORADA_CHAMPIONS } from "@/lib/quiniela-liga/champions";

export const metadata: Metadata = {
  title: "Adivina el marcador de la Champions 2026-27 | Soy Reinaldo",
  description:
    "Adivina los partidos de la Champions League jornada a jornada, de la fase liga a la final, y compite en la clasificación. Gratis.",
  alternates: { canonical: "/adivina-champions" },
};

/**
 * Quiniela de la Champions (21-oct, migración 084). Mismos pronósticos y
 * tarjetas que la de LaLiga, pero con clasificación propia y general: todo
 * el que pronostica entra.
 */

const LOCK_LEAD_MS = 30 * 60 * 1000;
const LIVE_STATES = ["1H", "HT", "2H", "ET", "BT", "P", "LIVE"];

type FilaRanking = { user_id: string; nombre: string; puntos: number; exactos: number; aciertos: number; jugados: number };

export default async function QuinielaChampionsPage({
  searchParams,
}: {
  searchParams: Promise<{ j?: string; vista?: string }>;
}) {
  const { j, vista } = await searchParams;
  const baremo = await getBaremoPublico();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Jornadas con partidos y la actual (la del próximo partido, o la última).
  const { data: todas, error: errorCalendario } = await supabase
    .from("lq_matches")
    .select("matchday, kickoff_at")
    .eq("competition", COMPETICION_CHAMPIONS)
    .eq("season", TEMPORADA_CHAMPIONS)
    .order("kickoff_at", { ascending: true })
    .returns<{ matchday: number; kickoff_at: string }[]>();
  const conPartidos = new Set((todas ?? []).map((m) => m.matchday));
  // Server Component: una lectura de la hora por petición (decide cierres).
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const proxima = (todas ?? []).find((m) => new Date(m.kickoff_at).getTime() > now)?.matchday;
  const actual = proxima ?? (todas ?? []).at(-1)?.matchday;
  const pedida = Number(j);
  const jornada = conPartidos.has(pedida) ? pedida : actual;
  const etiqueta = !jornada ? "Partidos" : JORNADAS_CHAMPIONS.find((x) => x.n === jornada)?.largo ?? `Jornada ${jornada}`;
  const enRanking = vista === "clasificacion";

  return (
    <main className="page">
      <section className="phero" style={{ paddingTop: 8, paddingBottom: 24 }}>
        <div className="wrap">
          {/* Misma píldora de vuelta que en la quiniela de LaLiga (tabs.tsx). */}
          <Link
            href="/adivina?todas=1"
            className="chip-pill chip-pill--accent"
            style={{ marginBottom: 12, fontWeight: 600 }}
          >
            <ArrowLeft className="ico-txt" aria-hidden /> <T>Todas las ligas</T>
          </Link>
          <p className="eyebrow"><T>Adivina el marcador · Champions League 2026-27</T></p>
          <h1 className="phero__title" style={{ fontSize: "clamp(2.2rem,6vw,4rem)" }}>
            {enRanking ? "Clasificación" : etiqueta}
          </h1>
          <nav className="qc-vistas" aria-label="Secciones">
            <Link href="/adivina-champions" className={`chip-pill${enRanking ? "" : " on"}`}>
              Partidos
            </Link>
            <Link href="/adivina-champions?vista=clasificacion" className={`chip-pill${enRanking ? " on" : ""}`}>
              Clasificación
            </Link>
          </nav>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 20 }}>
        <div className="wrap">
          {enRanking ? (
            baremo ? <Ranking yo={user?.id ?? null} exacto={baremo.exacto} acierto={baremo.acierto} /> : <Aviso texto="Puntos pendientes." />
          ) : errorCalendario || !todas ? (
            <Aviso texto="No se pudo cargar el calendario." />
          ) : !jornada ? (
            <p>Aún no hay partidos programados.</p>
          ) : (
            <>
              <nav aria-label="Jornadas" className="-mx-6 overflow-x-auto px-6 sm:mx-0 sm:px-0">
                <ul className="flex min-w-max gap-2" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {JORNADAS_CHAMPIONS.filter((x) => conPartidos.has(x.n)).map((x) => (
                    <li key={x.n}>
                      <Link href={`/adivina-champions?j=${x.n}`} className={`chip-pill${x.n === jornada ? " on" : ""}`}>
                        {x.corto}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <p className="hint" style={{ marginTop: 16 }}>
                Se guarda solo al completar el marcador y cada partido se cierra 30 minutos antes.{" "}
                {baremo ? <><b>Marcador exacto {baremo.exacto} pts</b>, acertar el ganador {baremo.acierto} pts.</> : "Puntos pendientes."} En las
                eliminatorias cuenta el resultado del partido con prórroga, sin penaltis.
                {!user && (
                  <>
                    {" "}
                    <Link href={`/login?redirect=${encodeURIComponent("/adivina-champions?j=" + jornada)}`}>Entra</Link> <T>para jugar.</T>
                  </>
                )}
              </p>
              <Partidos jornada={jornada} userId={user?.id ?? null} now={now} baremo={baremo} />
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function Aviso({ texto }: { texto: string }) {
  return <div role="alert" className="panel mt-6">{texto} <Reintentar /></div>;
}

async function Partidos({ jornada, userId, now, baremo }: {
  jornada: number;
  userId: string | null;
  now: number;
  baremo: Baremo | null;
}) {
  const supabase = await createClient();
  const { partidos: matches, errorPartidos, errorPronosticos } = await partidosPropios(
    supabase, userId, jornada, COMPETICION_CHAMPIONS, TEMPORADA_CHAMPIONS,
  );
  if (errorPartidos) return <Aviso texto="No se pudieron cargar los partidos." />;
  if (errorPronosticos) return (
    <>
      <Aviso texto="No se pudieron cargar tus pronósticos." />
      <ul>{matches.map(m => <li key={m.id}>{m.home.name} {m.score_home != null && m.score_away != null ? `${m.score_home}–${m.score_away}` : "–"} {m.away.name}</li>)}</ul>
    </>
  );
  const ids = matches.map(m => m.id);
  const comunidad = comunidadJornada(supabase, ids);
  const { data: anf } = userId !== ANFITRION_ID && ids.length
    ? await supabase.rpc("lq_pronosticos_anfitrion", { p_match_ids: ids })
    : { data: null };
  const anfitrion = new Map<number, PronosticoAnfitrion>();
  for (const a of (anf ?? []) as { match_id: number; hecho: boolean; score_home: number | null; score_away: number | null }[]) {
    anfitrion.set(a.match_id, { hecho: a.hecho, home: a.score_home, away: a.score_away });
  }

  const etiqueta = JORNADAS_CHAMPIONS.find((x) => x.n === jornada)?.corto ?? `J${jornada}`;
  const cards: LqMatchCardData[] = matches.map((m) => {
    const p = m.prediction;
    const conMarcador = m.score_home != null && m.score_away != null;
    return {
      id: m.id,
      kickoffAt: m.kickoff_at,
      compLabel: `Champions · ${etiqueta}`,
      home: m.home,
      away: m.away,
      aficion: <Aficion lote={comunidad} partido={m} />,
      prediction: p,
      locked: !userId || new Date(m.kickoff_at).getTime() - LOCK_LEAD_MS <= now,
      sinSesion: userId ? undefined : `/adivina-champions?j=${jornada}`,
      live: { scoreHome: m.score_home, scoreAway: m.score_away, finished: m.finished, status: m.status, minute: m.live_minute },
      points: baremo && m.finished && conMarcador && p ? puntosPronostico(p, { home: m.score_home!, away: m.score_away! }, baremo) : null,
      anfitrion: anfitrion.get(m.id) ?? null,
    };
  });

  if (cards.length === 0) {
    return (
      <div className="panel" style={{ marginTop: 24, padding: 32, textAlign: "center", borderStyle: "dashed", color: "var(--text-dim)" }}>
        Aún no hay partidos en esta ronda.
      </div>
    );
  }
  const enVivo = cards.some((c) => c.live.status != null && LIVE_STATES.includes(c.live.status));
  return (
    <>
      {enVivo && (
        <p className="eyebrow" style={{ marginTop: 16 }}>
          <span className="livepulse" style={{ marginRight: 8 }} /> Hay partidos en juego
        </p>
      )}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {cards.map((c) => (
          <LqMatchCard key={c.id} match={c} />
        ))}
      </div>
    </>
  );
}

async function Ranking({ yo, exacto, acierto }: { yo: string | null; exacto: number; acierto: number }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("lq_ranking_competicion", {
    p_comp: COMPETICION_CHAMPIONS,
    p_season: TEMPORADA_CHAMPIONS,
    p_exacto: exacto,
    p_acierto: acierto,
  });
  if (error || !data) return <Aviso texto="No se pudo cargar la clasificación." />;
  const filas = (data ?? []) as FilaRanking[];
  if (filas.length === 0) {
    return (
      <div className="panel" style={{ padding: 32, textAlign: "center", borderStyle: "dashed", color: "var(--text-dim)" }}>
        La clasificación arranca con el primer partido terminado. ¡Adivina la próxima jornada!
      </div>
    );
  }
  const mia = yo ? filas.findIndex((f) => f.user_id === yo) : -1;
  const visibles = filas.slice(0, 100);
  return (
    <div className="panel" style={{ padding: 8 }}>
      {mia >= 100 && (
        <p className="hint" style={{ padding: "8px 10px" }}>
          Vas <b>{mia + 1}º</b> con {filas[mia].puntos} puntos.
        </p>
      )}
      <ol className="ao-clasif">
        {visibles.map((f, i) => (
          <li key={f.user_id} className={f.user_id === yo ? "is-yo" : ""}>
            <span className="ao-clasif__pos">{i + 1}</span>
            <span className="ao-clasif__n">{f.nombre}</span>
            <span className="ao-clasif__p">
              {f.exactos} exactos · {f.jugados} PJ · <b>{f.puntos}</b>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
