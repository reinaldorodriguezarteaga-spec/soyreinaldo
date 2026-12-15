import { createClient } from "@/lib/supabase/server";
import { LOCK_LEAD_MS } from "@/lib/quiniela-liga/pronosticos";
import { tendencia, type ComunidadPartido } from "@/lib/quiniela-liga/resumen";
import { cardsFromEvents, goalsFromEvents, reconcileGoals, type Fixture } from "./api-football";
import { LALIGA } from "./competitions";
import { filasDirecto } from "./directo";
import { fixtureLigero, type HomeFixture, type HomeWidgetData } from "./widget-data";

// La misma lectura en memoria que usa el directo. Nunca completar eventos
// ausentes con getFixturesEvents: eso consumiría cuota del proveedor.
export async function aligerarDirecto(datos: HomeWidgetData) {
  const filas = datos.groups.length ? await filasDirecto() : null;
  function resumir(f: HomeFixture): HomeFixture {
    const eventos = filas?.get(f.fixture.id)?.events;
    const ligero = fixtureLigero(f);
    // Las ligas extra pueden traer la fila entera del cron.
    if ("events" in ligero) delete ligero.events;
    if (!eventos?.length) return ligero;
    const goals = reconcileGoals(goalsFromEvents(eventos), {
      homeId: f.teams.home.id, awayId: f.teams.away.id,
      scoreHome: f.goals.home, scoreAway: f.goals.away,
    });
    const reds = cardsFromEvents(eventos).filter(c => c.expulsion);
    return { ...ligero, ev: { goals, reds } };
  }
  return { ...datos, groups: datos.groups.map(g => ({
    ...g, live: g.live.map(resumir), finishedToday: g.finishedToday.map(resumir),
  })) };
}

type Marcador = { match_id: number; score_home: number | null; score_away: number | null };
export type Pronosticos = Record<number, {
  cierre: number; mio: string | null; anfitrion: string; aficion: string;
}>;

function resultado(p?: Marcador) {
  return p?.score_home != null && p.score_away != null ? p.score_home + "-" + p.score_away : null;
}

// Fuera de cualquier caché compartida, también al elegir otro día.
export async function pronosticosPortada(partidos: Fixture[]): Promise<Pronosticos> {
  const ids = [...new Set(partidos.filter(f => f.league.id === LALIGA.leagueId).map(f => f.fixture.id))];
  if (!ids.length) return {};
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return {};
  const [liga, propios, anfitrion, comunidad] = await Promise.all([
    db.from("lq_matches").select("id,kickoff_at").in("id", ids).eq("counts_for_scoring", true),
    db.from("lq_predictions").select("match_id,score_home,score_away").eq("user_id", user.id)
      .in("match_id", ids).returns<Marcador[]>(),
    db.rpc("lq_pronosticos_anfitrion", { p_match_ids: ids }),
    db.rpc("lq_pronostico_comunidad_lote", { p_match_ids: ids }),
  ]);
  if (!liga.data || !propios.data) return {};
  const anfitriones = (anfitrion.data ?? []) as (Marcador & { hecho: boolean })[];
  const aficion = (comunidad.data ?? []) as (ComunidadPartido & { match_id: number })[];
  const mapa: Pronosticos = {};
  for (const { id, kickoff_at } of liga.data) {
    const rei = anfitriones.find(p => p.match_id === id);
    mapa[id] = {
      cierre: Date.parse(kickoff_at) - LOCK_LEAD_MS,
      mio: resultado(propios.data.find(p => p.match_id === id)),
      anfitrion: resultado(rei) ?? (rei?.hecho ? "Oculto" : "—"),
      aficion: tendencia(aficion.find(p => p.match_id === id) ?? null),
    };
  }
  return mapa;
}
