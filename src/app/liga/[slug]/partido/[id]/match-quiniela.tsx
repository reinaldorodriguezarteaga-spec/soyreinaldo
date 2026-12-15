import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getMyClubLeagues, leagueHref, pickLeague } from "@/lib/quiniela-liga/leagues";
import { puntosPronostico } from "@/lib/quiniela-liga/scoring";
import { cache } from "react";
import { getBaremoDeLiga } from "@/lib/quiniela-liga/baremo";
import { tendencia, repartoAficion } from "@/lib/quiniela-liga/resumen";
import { limiteInicio } from "@/lib/quiniela-liga/pronosticos";
import { notasReinaldo } from "./match-notas-aficion";
import { T } from "@/components/EnApp";

type Pred = { user_id: string; score_home: number; score_away: number };
type Props = {
  fixtureId: number;
  played: boolean;
  goles: { home: number | null; away: number | null };
};

// Solo durante esta petición. La RLS decide qué marcadores son visibles.
const cargar = cache(async (fixtureId: number) => {
  const db = await createClient();
  const { data: partido } = await db.from("lq_matches")
    .select("counts_for_scoring, kickoff_at, matchday")
    .eq("id", fixtureId).maybeSingle();
  if (!partido) return null;
  const champions = !partido.counts_for_scoring;
  const [{ data: { user } }, { data: c }, { data: anfitrion }] = await Promise.all([
    db.auth.getUser(),
    db.rpc("lq_pronostico_comunidad", { p_match_id: fixtureId }).maybeSingle<Comunidad>(),
    db.rpc("lq_pronosticos_anfitrion", { p_match_ids: [fixtureId] }),
  ]);
  const anf = anfitrion?.[0] as { hecho: boolean; score_home: number | null; score_away: number | null } | undefined;
  const comunidad = c && c.total >= MIN_PARA_COMUNIDAD ? c : null;
  const liga = user && !champions ? pickLeague(await getMyClubLeagues(user.id)) : null;
  const consulta = db.from("lq_predictions").select("user_id, score_home, score_away").eq("match_id", fixtureId);
  const { data } = user
    ? await (liga ? consulta : consulta.eq("user_id", user.id)).returns<Pred[]>()
    : { data: [] };
  const preds = data ?? [];
  const mio = preds.find(p => p.user_id === user?.id);
  const baremo = preds.length ? await getBaremoDeLiga(liga?.id) : null;
  const j = partido.matchday ? `?j=${partido.matchday}` : "";
  const href = champions ? "/adivina-champions" + j : leagueHref("/adivina/partidos" + j, liga);
  const enPlazo = Date.parse(partido.kickoff_at) > limiteInicio(Date.now());
  return { enPlazo, champions, user, comunidad, anf, liga, preds, mio, baremo, href };
});

export async function FilaQuiniela({ fixtureId, played, final, goles, conNotas }: Props & {
  final: boolean; conNotas: boolean;
}) {
  const [datos, notas] = await Promise.all([
    cargar(fixtureId), final && conNotas ? notasReinaldo(fixtureId) : [],
  ]);
  const enlaceNotas = notas.length ? <a href="#notas-reinaldo">Notas de Reinaldo ↓</a> : null;
  if (!datos || (!datos.user && !datos.anf?.hecho)) {
    return enlaceNotas && <div className="pron-fila">{enlaceNotas}</div>;
  }
  const { enPlazo, mio, baremo, anf, comunidad, href, champions } = datos;
  const abierto = !played && enPlazo;
  const pts = final && mio && baremo && goles.home != null && goles.away != null
    ? puntosPronostico({ home: mio.score_home, away: mio.score_away }, { home: goles.home, away: goles.away }, baremo)
    : null;
  return (
    <div className="pron-fila">
      <div className="pron-fila__datos">
        <span><small>Tú</small>{mio ? `${mio.score_home}–${mio.score_away}` : "—"}{pts != null && ` · ${pts} pts`}{final && mio && !baremo && " · Puntos pendientes"}</span>
        <span><small>Reinaldo</small>{anf?.score_home != null && anf.score_away != null
          ? `${anf.score_home}–${anf.score_away}` : anf?.hecho ? "Oculto" : "—"}</span>
        <span><small>Afición{comunidad && ` · ${comunidad.total} votos`}{comunidad && (comunidad.marcador_n ?? 0) < 2 && " · 1 X 2"}</small>
          {tendencia(comunidad)}
        </span>
      </div>
      {abierto && <Link href={href}>{mio ? "Editar pronóstico" : "Haz tu pronóstico"} →</Link>}
      {!abierto && champions && <Link href={href}>Quiniela de Champions →</Link>}
      {enlaceNotas}
    </div>
  );
}

export default async function MatchQuiniela({ fixtureId, played, goles, equipos }: Props & {
  equipos: { local: string; visitante: string };
}) {
  const datos = await cargar(fixtureId);
  if (!datos) return null;
  const { champions, comunidad, user, liga, preds, baremo, href } = datos;
  const bloqueComunidad = comunidad && <BloqueComunidad c={comunidad} equipos={equipos} />;
  if (champions || !user || !liga) {
    return (
      <Caja>
        {bloqueComunidad}
        <Link href={champions ? href : "/adivina"} className="btn btn--accent">
          <T>{champions ? "Adivina el marcador de la Champions" : "Entrar a Adivina el marcador"}</T> →
        </Link>
      </Caja>
    );
  }
  const supabase = await createClient();
  // Nombres de quienes han pronosticado (solo salen los visibles por RLS).
  const ids = preds.map((p) => p.user_id);
  const { data: perfiles } = ids.length > 1
    ? await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", ids)
        .returns<{ id: string; display_name: string | null }[]>()
    : { data: [] as { id: string; display_name: string | null }[] };
  const nombre = new Map(
    (perfiles ?? []).map((p) => [p.id, p.display_name ?? "Sin nombre"]),
  );

  const hayResultado = played && goles.home != null && goles.away != null && baremo;
  const marcador = { home: goles.home ?? 0, away: goles.away ?? 0 };

  const filas = preds
    .map((p) => ({
      id: p.user_id,
      nombre: nombre.get(p.user_id) ?? "Sin nombre",
      pron: { home: p.score_home, away: p.score_away },
      pts: hayResultado
        ? puntosPronostico(
            { home: p.score_home, away: p.score_away },
            marcador,
            baremo,
          )
        : null,
    }))
    .sort((a, b) => (b.pts ?? 0) - (a.pts ?? 0) || a.nombre.localeCompare(b.nombre, "es"));

  return (
    <Caja titulo={liga && !liga.isPublic ? liga.name : undefined}>
      {filas.length > 1 && (
        <div style={{ overflowX: "auto", marginBottom: 14 }}>
          <table className="board" style={{ minWidth: 280 }}>
            <thead>
              <tr>
                <th>Jugador</th>
                <th style={{ textAlign: "right" }}><T>Marcador</T></th>
                {hayResultado && <th className="pts">Pts</th>}
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} className={f.id === user.id ? "me" : undefined}>
                  <td className="who">{f.nombre}</td>
                  <td style={{ textAlign: "right" }} className="tabular-nums">
                    {f.pron.home}–{f.pron.away}
                  </td>
                  {hayResultado && <td className="pts">{f.pts}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {bloqueComunidad}

      <Link href={played ? leagueHref("/adivina/ranking", liga) : href} className="btn">
        <T>{played ? "Ver la clasificación" : "Jugar"}</T> <span className="arr">→</span>
      </Link>
    </Caja>
  );
}

type Comunidad = {
  total: number;
  local: number;
  empate: number;
  visitante: number;
  marcador: string | null;
  marcador_n: number | null;
};

/** Con menos pronósticos el porcentaje no dice nada. */
const MIN_PARA_COMUNIDAD = 3;

function BloqueComunidad({
  c,
  equipos,
}: {
  c: Comunidad;
  equipos: { local: string; visitante: string };
}) {
  const { partes, igualdad } = repartoAficion(c);
  const filas = [
    { etiqueta: `Gana ${equipos.local}`, n: c.local },
    { etiqueta: "Empate", n: c.empate },
    { etiqueta: `Gana ${equipos.visitante}`, n: c.visitante },
  ];
  return (
    <div style={{ margin: "0 0 16px" }}>
      <p
        className="mono"
        style={{
          margin: "0 0 8px",
          color: "var(--text-dim)",
          fontSize: "0.66rem",
          letterSpacing: "0.1em",
          textTransform: "uppercase",
        }}
      >
        <T>El marcador de la comunidad · </T>{c.total} <T>marcadores</T>
      </p>
      {igualdad && <p>Empate en cabeza</p>}
      {filas.map((f, i) => (
        <div key={f.etiqueta} style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0" }}>
          <span className="truncate" style={{ width: 150, flexShrink: 0, fontSize: "0.9rem" }}>
            {f.etiqueta}
          </span>
          <span
            aria-hidden
            style={{ flex: 1, height: 8, borderRadius: 4, background: "var(--line)", overflow: "hidden" }}
          >
            <span
              style={{
                display: "block",
                height: "100%",
                width: partes[i] + "%",
                background: "var(--accent)",
              }}
            />
          </span>
          <span className="tabular-nums" style={{ width: 42, textAlign: "right", fontSize: "0.9rem" }}>
            {partes[i] + "%"}
          </span>
        </div>
      ))}
      {c.marcador && (c.marcador_n ?? 0) >= 2 && (
        <p style={{ margin: "8px 0 0", fontSize: "0.88rem", color: "var(--text-dim)" }}>
          Marcador más repetido: <strong style={{ color: "var(--text)" }}>{c.marcador.replace("-", "–")}</strong>{" "}
          ({c.marcador_n} de {c.total})
        </p>
      )}
    </div>
  );
}

function Caja({
  children,
  titulo,
}: {
  children: React.ReactNode;
  titulo?: string;
}) {
  return (
    <div style={{ marginTop: 28 }}>
      <div className="shead">
        <h2>🏆 <T>Adivina el marcador</T></h2>
        {titulo && <span className="sh-note"><T>{titulo}</T></span>}
      </div>
      <div className="panel" style={{ padding: "18px 20px" }}>{children}</div>
    </div>
  );
}
