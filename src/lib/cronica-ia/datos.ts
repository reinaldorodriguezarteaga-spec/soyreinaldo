import {
  getFixtureCards,
  getFixtureGoals,
  getFixturePlayers,
  getFixtureStatistics,
  reconcileGoals,
  standingsCacheKey,
  type Fixture,
  type FixtureCard,
  type FixtureGoal,
  type StandingRow,
  type TeamPlayers,
  type TeamStatistics,
} from "@/lib/sports/api-football";
import type { Competition } from "@/lib/sports/competitions";
import { conTildes } from "@/lib/sports/nombres";
import { readCache } from "@/lib/sports/sports-cache";

/**
 * Ficha de un partido terminado para que Nemotron redacte el borrador
 * (12-dic-2026). Todo lo que el modelo puede contar sale de aquí: si un dato
 * no está en la ficha, no existe para él.
 */

export const BARCA_ID = 529;

export type FichaPartido = {
  competicion: string;
  ronda: string | null;
  fecha: string;
  estadio: string | null;
  local: string;
  visitante: string;
  marcador: string;
  barcaEsLocal: boolean;
  resultadoBarca: "victoria" | "empate" | "derrota";
  /** En orden, con el marcador tras cada gol (calculado aquí, no por la IA). */
  goles: {
    minuto: number | null;
    equipo: string;
    esDelBarca: boolean;
    jugador: string;
    tipo: string;
    asistencia: string | null;
    marcador: string;
  }[];
  /** ¿Fue el Barça perdiendo en algún momento? (para no inventar remontadas). */
  barcaFuePerdiendo: boolean;
  /** ¿Fue el Barça ganando en algún momento? */
  barcaFueGanando: boolean;
  expulsiones: { minuto: number | null; equipo: string; jugador: string }[];
  estadisticas: { dato: string; local: string | number; visitante: string | number }[];
  /** Notas del Barça: todos los que jugaron, de mejor a peor nota. */
  notasBarca: { jugador: string; minutos: number | null; nota: number | null; goles: number; asistencias: number }[];
  /** Los tres mejores del rival. */
  mejoresRival: { jugador: string; nota: number | null }[];
  /** Puesto del Barça en la tabla de la competición tras el partido. */
  tabla: {
    competicion: string;
    puesto: number;
    puntos: number;
    jugados: number;
    lider: string;
    puntosLider: number;
    segundo: string | null;
    puntosSegundo: number | null;
  } | null;
};

const ESTADISTICAS: [string, string][] = [
  ["Ball Possession", "Posesión"],
  ["Total Shots", "Tiros"],
  ["Shots on Goal", "Tiros a puerta"],
  ["expected_goals", "Goles esperados (xG)"],
  ["Corner Kicks", "Córners"],
  ["Fouls", "Faltas"],
  ["Passes %", "Acierto en el pase"],
  ["Goalkeeper Saves", "Paradas"],
];

const TIPO_GOL: Record<string, string> = {
  "Normal Goal": "gol",
  Penalty: "penalti",
  "Own Goal": "autogol",
};

const RONDAS: [RegExp, string][] = [
  [/^Regular Season - (\d+)$/i, "Jornada $1"],
  [/^League Stage - (\d+)$/i, "Fase liga, jornada $1"],
  [/^Group (\w) - (\d+)$/i, "Grupo $1, jornada $2"],
  [/^Knockout Round Play-offs$/i, "Play-off de octavos"],
  [/^Round of 16$/i, "Octavos de final"],
  [/^Quarter-finals$/i, "Cuartos de final"],
  [/^Semi-finals$/i, "Semifinales"],
  [/^Final$/i, "Final"],
  [/^Round of 32$/i, "Dieciseisavos de final"],
];

export function rondaEnEspanol(ronda: string | null | undefined): string | null {
  if (!ronda) return null;
  for (const [re, es] of RONDAS) if (re.test(ronda)) return ronda.replace(re, es);
  return ronda;
}

/** Lógica pura (probada): de lo que devuelve el API a la ficha compacta. */
export function armarFicha(
  fx: Fixture,
  competicion: Competition,
  goles: FixtureGoal[],
  tarjetas: FixtureCard[],
  estadisticas: TeamStatistics[],
  jugadores: TeamPlayers[],
  tabla: StandingRow[] | null,
): FichaPartido {
  const home = fx.teams.home;
  const away = fx.teams.away;
  const nombreEquipo = (id: number) => conTildes(id === home.id ? home.name : away.name);
  const gl = fx.goals.home ?? 0;
  const gv = fx.goals.away ?? 0;
  const barcaEsLocal = home.id === BARCA_ID;
  const golesBarca = barcaEsLocal ? gl : gv;
  const golesRival = barcaEsLocal ? gv : gl;

  const stat = (teamId: number, tipo: string) =>
    estadisticas.find((s) => s.team.id === teamId)?.statistics.find((x) => x.type === tipo)?.value ?? null;

  const jugaron = (teamId: number) =>
    (jugadores.find((t) => t.team.id === teamId)?.players ?? []).filter((p) => (p.minutes ?? 0) > 0);
  const porNota = <T extends { nota: number | null }>(a: T, b: T) => (b.nota ?? -1) - (a.nota ?? -1);
  const rivalId = barcaEsLocal ? away.id : home.id;

  // Nombre por el que se conoce al jugador («Raphinha», no «Raphael Dias
  // Belloli»): el del listado de notas del mismo partido, por id.
  const conocido = new Map<number, string>(jugadores.flatMap((t) => t.players.map((p) => [p.id, p.name] as const)));
  const nombre = (crudo: string | null, id?: number | null) =>
    crudo == null ? null : ((id != null && conocido.get(id)) || crudo);

  let h = 0;
  let a = 0;
  let fuePerdiendo = false;
  let fueGanando = false;
  const golesOrdenados = [...goles]
    .sort((x, y) => (x.minute ?? 0) - (y.minute ?? 0))
    .map((g) => {
      if (g.teamId === home.id) h++;
      else a++;
      const barca = barcaEsLocal ? h : a;
      const rival = barcaEsLocal ? a : h;
      if (barca < rival) fuePerdiendo = true;
      if (barca > rival) fueGanando = true;
      return {
        minuto: g.minute,
        equipo: nombreEquipo(g.teamId),
        esDelBarca: g.teamId === BARCA_ID,
        jugador: nombre(g.player, g.playerId) ?? "—",
        tipo: TIPO_GOL[g.detail] ?? g.detail,
        asistencia: nombre(g.assist, g.assistId),
        marcador: `${h}-${a}`,
      };
    });

  const fila = tabla?.find((r) => r.team.id === BARCA_ID);
  const lider = tabla?.find((r) => r.rank === 1);
  const segundo = tabla?.find((r) => r.rank === 2);

  return {
    competicion: competicion.name,
    ronda: rondaEnEspanol(fx.league.round),
    fecha: new Date(fx.fixture.date).toLocaleString("es-ES", {
      timeZone: "Europe/Madrid",
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    }),
    estadio: fx.fixture.venue?.name ?? null,
    local: conTildes(home.name),
    visitante: conTildes(away.name),
    marcador: `${gl}-${gv}`,
    barcaEsLocal,
    resultadoBarca: golesBarca > golesRival ? "victoria" : golesBarca === golesRival ? "empate" : "derrota",
    goles: golesOrdenados,
    barcaFuePerdiendo: fuePerdiendo,
    barcaFueGanando: fueGanando,
    expulsiones: tarjetas
      .filter((c) => c.expulsion)
      .map((c) => ({ minuto: c.minute, equipo: nombreEquipo(c.teamId), jugador: nombre(c.player, c.playerId) ?? "—" })),
    estadisticas: ESTADISTICAS.flatMap(([tipo, dato]) => {
      const l = stat(home.id, tipo);
      const v = stat(away.id, tipo);
      return l == null || v == null ? [] : [{ dato, local: l, visitante: v }];
    }),
    notasBarca: jugaron(BARCA_ID)
      .map((p) => ({ jugador: p.name, minutos: p.minutes, nota: p.rating, goles: p.goals, asistencias: p.assists }))
      .sort(porNota),
    mejoresRival: jugaron(rivalId)
      .map((p) => ({ jugador: p.name, nota: p.rating }))
      .sort(porNota)
      .slice(0, 3),
    tabla:
      fila && lider && competicion.standingsMode === "table"
        ? {
            competicion: competicion.name,
            puesto: fila.rank,
            puntos: fila.points,
            jugados: fila.all.played,
            lider: conTildes(lider.team.name),
            puntosLider: lider.points,
            segundo: segundo ? conTildes(segundo.team.name) : null,
            puntosSegundo: segundo?.points ?? null,
          }
        : null,
  };
}

/**
 * Carga lo necesario: unas 3 llamadas por partido del Barça. Estadísticas y
 * notas se piden SIN caché: en el Zaragoza-Barça (15-dic) la caché devolvió
 * las del descanso y el borrador salió con todos en 48 minutos.
 */
export async function cargarFicha(fx: Fixture, competicion: Competition): Promise<FichaPartido> {
  const id = fx.fixture.id;
  const [golesCrudos, tarjetas, estadisticas, jugadores, tabla] = await Promise.all([
    getFixtureGoals(id, 3600),
    getFixtureCards(id, 3600),
    getFixtureStatistics(id, 3600, true),
    getFixturePlayers(id, 3600, true),
    competicion.standingsMode === "table"
      ? readCache<StandingRow[]>(standingsCacheKey(competicion), 3 * 86_400)
      : Promise.resolve(null),
  ]);
  const goles = reconcileGoals(golesCrudos, {
    homeId: fx.teams.home.id,
    awayId: fx.teams.away.id,
    scoreHome: fx.goals.home,
    scoreAway: fx.goals.away,
  });
  return armarFicha(fx, competicion, goles, tarjetas, estadisticas, jugadores, tabla);
}
