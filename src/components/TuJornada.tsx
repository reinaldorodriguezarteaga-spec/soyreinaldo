import { Completar, InvitarLiga } from "./AccionesJornada";
import { enlaceInvitacion } from "@/lib/quiniela-liga/league-utils";
import { LALIGA } from "@/lib/sports/competitions";
import Link from "next/link";
import { cache, Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { getMyClubLeagues, leagueHref, pickLeague, type ClubLeague } from "@/lib/quiniela-liga/leagues";
import { limiteInicio } from "@/lib/quiniela-liga/pronosticos";
import { pendientesDeJornada, posicion } from "@/lib/quiniela-liga/resumen";

type FilaLiga = { user_id: string; display_name: string | null; total_points: number };

/** Hasta 12 filas: el cuadro iguala el alto de «Mi equipo» y lo que no cabe
 * se funde hacia abajo (15-dic, pedido del dueño), sin pisar el enlace. */
const FILAS_TABLA = 12;

async function Clasificacion({ id, liga }: { id: string; liga: ClubLeague }) {
  const db = await createClient();
  let filas: FilaLiga[];
  let fila;
  try {
    const { data, error } = await db.rpc("lq_leaderboard", { p_league_id: liga.id });
    if (error || !data) return null;
    filas = data as FilaLiga[];
    fila = posicion(filas, id);
  } catch {
    return null;
  }
  if (!fila) return null;
  return (
    <div className="jornada-home__liga">
      <p className="jornada-home__resumen">
        {liga.name} · <strong>{fila.puesto}.º de {fila.total} · {fila.puntos} pts</strong>
        {fila.diferencia && <> · {fila.diferencia}</>}
      </p>
      <ol className="jornada-home__tabla" aria-label={`Clasificación de ${liga.name}`}>
        {filas.slice(0, FILAS_TABLA).map((f, i) => (
          <li key={f.user_id} className={f.user_id === id ? "yo" : undefined}>
            <span className="pos">{i + 1}</span>
            <span className="nom">{f.user_id === id ? "Tú" : f.display_name ?? "Sin nombre"}</span>
            <span className="pts">{f.total_points}</span>
          </li>
        ))}
      </ol>
      <Link className="jornada-home__ver" href={leagueHref("/adivina/ranking", liga)}>
        Ver clasificación →
      </Link>
    </div>
  );
}

export const cargarJornada = cache(async (id: string) => {
  const db = await createClient();
  const ahora = Date.now();
  const [ligas, historial, siguiente] = await Promise.all([
    getMyClubLeagues(id),
    db.from("lq_predictions").select("match_id").eq("user_id", id).limit(1),
    db.from("lq_matches").select("matchday").eq("competition", "laliga").eq("season", LALIGA.season)
      .or("status.is.null,status.not.in.(PST,CANC,ABD)")
      .eq("counts_for_scoring", true).eq("finished", false).not("matchday", "is", null)
      .gt("kickoff_at", new Date(limiteInicio(ahora)).toISOString())
      .order("kickoff_at").limit(1).maybeSingle(),
  ]);
  const j = siguiente.data?.matchday;
  if (!j || !historial.data) return null;
  const liga = pickLeague(ligas);
  const href = leagueHref(`/adivina/partidos?j=${j}`, liga);
  if (!historial.data.length) return { j, liga, href, juega: false, p: null };

  const { data } = await db.from("lq_matches").select("kickoff_at, lq_predictions(match_id)")
    .eq("competition", "laliga").eq("season", LALIGA.season)
    .or("status.is.null,status.not.in.(PST,CANC,ABD)").eq("matchday", j)
    .eq("counts_for_scoring", true).eq("finished", false).eq("lq_predictions.user_id", id);
  if (!data?.length) return null;
  return { j, liga, href, juega: true, p: pendientesDeJornada(data, ahora) };
});

export default async function TuJornada({ id, compacta }: { id: string; compacta: boolean }) {
  const datos = await cargarJornada(id);
  if (!datos) return null;
  const { j, liga, href, p } = datos;
  const invitar = <InvitarLiga ruta={enlaceInvitacion(liga)} />;
  if (!datos.juega) {
    return (
      <div className="panel jornada-home gap-2">
        <Link href={href}>Adivina el marcador de la J{j} →</Link>
        {invitar}
      </div>
    );
  }
  if (compacta) {
    return (
      <div className="panel jornada-home jornada-home--breve gap-2">
        {p ? <Completar href={href}>
          J{j} · {p.faltan === 1 ? "Falta 1" : `Faltan ${p.faltan}`} · <span>cierra en </span>{p.plazo} · Completar →
        </Completar> : <Link href={leagueHref("/adivina/ranking", liga)}>J{j} · Completa ✓ · Ver clasificación →</Link>}
        {invitar}
      </div>
    );
  }
  return (
    <section className="panel jornada-home">
      <div className="jornada-home__fila">
        <div>
          <h2>Tu jornada</h2>
          {p ? <><strong>{p.faltan === 1 ? "Te falta 1" : `Te faltan ${p.faltan}`} de la J{j}</strong> · cierra en {p.plazo}</>
            : <strong>J{j} completa ✓</strong>}
        </div>
        {p && <Completar className="btn btn--accent" href={href}>Completar</Completar>}
      </div>
      {liga && <Suspense fallback={null}><Clasificacion id={id} liga={liga} /></Suspense>}
      {invitar}
    </section>
  );
}
