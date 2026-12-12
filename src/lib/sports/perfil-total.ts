import { competicionEs, isFinal, type Fixture, type MinuteMap, type TeamSeasonStats } from "./api-football";
import { COMPETITIONS } from "./competitions";

/**
 * Selector de competición del "Perfil de la temporada" (13-dic, pedido del
 * dueño: en la ficha del Barça solo salían los números de LaLiga). Las
 * competiciones salen de los partidos que la ficha ya tiene cargados, sin
 * llamadas extra a la API; los números de cada una, del mismo
 * `/teams/statistics` (y la misma caché) que su propia ficha.
 */
export type CompeticionPerfil = { leagueId: number; season: number; nombre: string };

/**
 * Competiciones de esta temporada en las que el equipo ya ha jugado algún
 * partido. Primero la de la página; luego las demás, de más a menos partidos.
 *
 * "Esta temporada": la `season` de nuestra config para esa competición, o la
 * de la página si no es nuestra. Sin esa regla se colaba la Supercopa del
 * año pasado (la de este año aún no se ha jugado y es lo último que hay).
 */
export function competicionesDelPerfil(
  partidos: Fixture[],
  teamId: number,
  actual: { leagueId: number; season: number; name: string },
): CompeticionPerfil[] {
  const cuenta = new Map<number, { c: CompeticionPerfil; n: number }>();
  for (const f of partidos) {
    if (f.teams.home.id !== teamId && f.teams.away.id !== teamId) continue;
    if (!isFinal(f) || f.league.season == null) continue;
    // Los amistosos de verano ("Friendlies Clubs") no son una competición.
    if (/friendl/i.test(f.league.name)) continue;
    const nuestra = COMPETITIONS.find((c) => c.leagueId === f.league.id);
    const season = nuestra?.season ?? actual.season;
    if (f.league.season !== season) continue;
    const previo = cuenta.get(f.league.id);
    if (previo) previo.n += 1;
    else
      cuenta.set(f.league.id, {
        c: { leagueId: f.league.id, season, nombre: nuestra?.name ?? competicionEs(f.league.name) },
        n: 1,
      });
  }
  const resto = [...cuenta.values()]
    .filter((x) => x.c.leagueId !== actual.leagueId)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.c);
  return [{ leagueId: actual.leagueId, season: actual.season, nombre: actual.name }, ...resto];
}

type Trio = { home: number; away: number; total: number };
const trio = (xs: Trio[]): Trio => ({
  home: xs.reduce((a, x) => a + (x?.home ?? 0), 0),
  away: xs.reduce((a, x) => a + (x?.away ?? 0), 0),
  total: xs.reduce((a, x) => a + (x?.total ?? 0), 0),
});

function sumaMinutos(maps: (MinuteMap | undefined)[]): MinuteMap {
  const out: MinuteMap = {};
  for (const m of maps) {
    for (const [k, b] of Object.entries(m ?? {})) {
      const t = (out[k]?.total ?? 0) + (b?.total ?? 0);
      out[k] = { total: t, percentage: null };
    }
  }
  return out;
}

const media = (goles: number, jugados: number) =>
  jugados > 0 ? (goles / jugados).toFixed(1) : "0.0";

/**
 * Suma los perfiles (ya puestos al día con `perfilAlDia`) de varias
 * competiciones. La forma y la racha no se pueden sumar: salen de los
 * partidos de esas competiciones en orden. La racha solo se da si están
 * todos los partidos (si la lista viene recortada, mejor no enseñarla que
 * dar una mal).
 */
export function sumarPerfiles(
  perfiles: TeamSeasonStats[],
  partidos: Fixture[],
  teamId: number,
  competiciones: CompeticionPerfil[],
): TeamSeasonStats {
  const [base] = perfiles;
  const played = trio(perfiles.map((p) => p.fixtures.played));
  const gf = trio(perfiles.map((p) => p.goals.for.total));
  const ga = trio(perfiles.map((p) => p.goals.against.total));

  const formaciones = new Map<string, number>();
  for (const p of perfiles)
    for (const l of p.lineups ?? [])
      formaciones.set(l.formation, (formaciones.get(l.formation) ?? 0) + l.played);

  const scored = perfiles.reduce((a, p) => a + (p.penalty?.scored?.total ?? 0), 0);
  const missed = perfiles.reduce((a, p) => a + (p.penalty?.missed?.total ?? 0), 0);

  const temporada = new Map(competiciones.map((c) => [c.leagueId, c.season]));
  const jugados = partidos
    .filter(
      (f) =>
        (f.teams.home.id === teamId || f.teams.away.id === teamId) &&
        isFinal(f) &&
        f.goals.home != null &&
        f.goals.away != null &&
        f.league.season != null &&
        temporada.get(f.league.id) === f.league.season,
    )
    .sort((a, b) => Date.parse(a.fixture.date) - Date.parse(b.fixture.date));
  let forma = "";
  let racha = 0;
  let mejorRacha = 0;
  for (const f of jugados) {
    const casa = f.teams.home.id === teamId;
    const mios = casa ? f.goals.home! : f.goals.away!;
    const suyos = casa ? f.goals.away! : f.goals.home!;
    if (mios > suyos) {
      forma += "W";
      racha += 1;
      mejorRacha = Math.max(mejorRacha, racha);
    } else {
      forma += mios === suyos ? "D" : "L";
      racha = 0;
    }
  }
  const completos = jugados.length >= played.total;

  return {
    ...base,
    league: { id: 0, name: "Todas las competiciones", season: base.league.season, logo: "" },
    form: forma || null,
    fixtures: {
      played,
      wins: trio(perfiles.map((p) => p.fixtures.wins)),
      draws: trio(perfiles.map((p) => p.fixtures.draws)),
      loses: trio(perfiles.map((p) => p.fixtures.loses)),
    },
    goals: {
      for: {
        total: gf,
        average: {
          home: media(gf.home, played.home),
          away: media(gf.away, played.away),
          total: media(gf.total, played.total),
        },
        minute: sumaMinutos(perfiles.map((p) => p.goals.for.minute)),
      },
      against: {
        total: ga,
        average: {
          home: media(ga.home, played.home),
          away: media(ga.away, played.away),
          total: media(ga.total, played.total),
        },
        minute: sumaMinutos(perfiles.map((p) => p.goals.against.minute)),
      },
    },
    biggest: { ...base.biggest, streak: { ...base.biggest?.streak, wins: completos ? mejorRacha : 0 } },
    clean_sheet: trio(perfiles.map((p) => p.clean_sheet)),
    failed_to_score: trio(perfiles.map((p) => p.failed_to_score)),
    penalty: {
      scored: { total: scored, percentage: null },
      missed: { total: missed, percentage: null },
      total: scored + missed,
    },
    lineups: [...formaciones.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([formation, n]) => ({ formation, played: n })),
    cards: {
      yellow: sumaMinutos(perfiles.map((p) => p.cards?.yellow)),
      red: sumaMinutos(perfiles.map((p) => p.cards?.red)),
    },
  };
}
