import { describe, expect, it } from "vitest";
import { competicionesDelPerfil, sumarPerfiles } from "../perfil-total";
import { COMPETITIONS } from "../competitions";
import type { Fixture, TeamSeasonStats } from "../api-football";

const BARCA = 529;
const LALIGA = COMPETITIONS.find((c) => c.slug === "laliga")!;
const CHAMPIONS = COMPETITIONS.find((c) => c.slug === "champions")!;
const SUPERCOPA = COMPETITIONS.find((c) => c.slug === "supercopa")!;

let n = 0;
function partido(
  fecha: string,
  local: number,
  gl: number,
  gv: number,
  liga = LALIGA.leagueId,
  season = LALIGA.season,
  estado = "FT",
): Fixture {
  return {
    fixture: { id: ++n, date: fecha, status: { short: estado } },
    league: { id: liga, name: `Liga ${liga}`, season },
    teams: { home: { id: local }, away: { id: local === BARCA ? 1 : BARCA } },
    goals: { home: gl, away: gv },
  } as unknown as Fixture;
}

const c = (home: number, away: number) => ({ home, away, total: home + away });
function perfil(o: {
  liga: number;
  jugados: [number, number];
  v: [number, number];
  gf: [number, number];
  ga: [number, number];
  min: Record<string, number>;
  pen: [number, number];
  forms: [string, number][];
}): TeamSeasonStats {
  return {
    league: { id: o.liga, name: "", season: 2026, logo: "" },
    team: { id: BARCA, name: "Barcelona", logo: "" },
    form: "W",
    fixtures: { played: c(...o.jugados), wins: c(...o.v), draws: c(0, 0), loses: c(o.jugados[0] - o.v[0], o.jugados[1] - o.v[1]) },
    goals: {
      for: {
        total: c(...o.gf),
        average: { home: "", away: "", total: "" },
        minute: Object.fromEntries(Object.entries(o.min).map(([k, t]) => [k, { total: t, percentage: "x" }])),
      },
      against: { total: c(...o.ga), average: { home: "", away: "", total: "" }, minute: {} },
    },
    biggest: { streak: { wins: 9, draws: 0, loses: 0 } },
    clean_sheet: c(1, 0),
    failed_to_score: c(0, 0),
    penalty: { scored: { total: o.pen[0], percentage: null }, missed: { total: o.pen[1], percentage: null }, total: o.pen[0] + o.pen[1] },
    lineups: o.forms.map(([formation, played]) => ({ formation, played })),
    cards: { yellow: {}, red: {} },
  } as unknown as TeamSeasonStats;
}

describe("competicionesDelPerfil", () => {
  it("la de la página primero, luego las demás por partidos, sin la Supercopa del año pasado", () => {
    const partidos = [
      partido("2026-01-10T19:00:00Z", BARCA, 2, 1, SUPERCOPA.leagueId, SUPERCOPA.season - 1),
      partido("2026-09-01T19:00:00Z", BARCA, 1, 0, CHAMPIONS.leagueId, CHAMPIONS.season),
      partido("2026-09-08T19:00:00Z", BARCA, 1, 0, CHAMPIONS.leagueId, CHAMPIONS.season),
      partido("2026-09-10T19:00:00Z", BARCA, 3, 0, 999, LALIGA.season),
      partido("2026-09-12T19:00:00Z", BARCA, 3, 0),
      { ...partido("2026-07-28T19:00:00Z", BARCA, 5, 0, 667, LALIGA.season), league: { id: 667, name: "Friendlies Clubs", season: LALIGA.season } } as unknown as Fixture,
      partido("2026-12-30T19:00:00Z", BARCA, 0, 0, 998, LALIGA.season, "NS"),
    ];
    const r = competicionesDelPerfil(partidos, BARCA, LALIGA);
    expect(r.map((x) => x.leagueId)).toEqual([LALIGA.leagueId, CHAMPIONS.leagueId, 999]);
    expect(r[1].nombre).toBe(CHAMPIONS.name);
    expect(r[2].nombre).toBe("Liga 999");
  });

  it("las competiciones que no son nuestras salen en español (el Mundial no era «World Cup»)", () => {
    const mundial = { ...partido("2026-07-10T19:00:00Z", BARCA, 2, 0, 1, LALIGA.season), league: { id: 1, name: "World Cup", season: LALIGA.season } } as unknown as Fixture;
    const r = competicionesDelPerfil([mundial], BARCA, LALIGA);
    expect(r[1].nombre).toBe("Mundial");
  });
});

describe("sumarPerfiles", () => {
  const liga = perfil({ liga: 140, jugados: [2, 1], v: [2, 1], gf: [6, 2], ga: [1, 1], min: { "0-15": 3, "76-90": 2 }, pen: [2, 1], forms: [["4-3-3", 2], ["4-2-3-1", 1]] });
  const ucl = perfil({ liga: 2, jugados: [1, 1], v: [1, 0], gf: [3, 1], ga: [0, 2], min: { "76-90": 4, "91-105": 1 }, pen: [1, 0], forms: [["4-2-3-1", 2]] });
  const ops = [
    { leagueId: 140, season: 2026, nombre: "LaLiga" },
    { leagueId: 2, season: 2026, nombre: "Champions" },
  ];
  const partidos = [
    partido("2026-08-20T19:00:00Z", BARCA, 3, 0, 140, 2026),
    partido("2026-08-27T19:00:00Z", 1, 1, 2, 140, 2026),
    partido("2026-09-02T19:00:00Z", BARCA, 3, 0, 2, 2026),
    partido("2026-09-10T19:00:00Z", 1, 2, 1, 2, 2026),
    partido("2026-09-14T19:00:00Z", BARCA, 3, 1, 140, 2026),
  ];

  it("suma balance, goles, tramos, penaltis y formaciones", () => {
    const t = sumarPerfiles([liga, ucl], partidos, BARCA, ops);
    expect(t.fixtures.played).toEqual({ home: 3, away: 2, total: 5 });
    expect(t.fixtures.wins.total).toBe(4);
    expect(t.goals.for.total.total).toBe(12);
    expect(t.goals.against.total.total).toBe(4);
    expect(t.goals.for.minute["76-90"].total).toBe(6);
    expect(t.goals.for.minute["0-15"].total).toBe(3);
    expect(t.goals.for.minute["91-105"].total).toBe(1);
    expect(t.penalty).toMatchObject({ total: 4, scored: { total: 3 } });
    expect(t.lineups[0]).toEqual({ formation: "4-2-3-1", played: 3 });
    expect(t.clean_sheet.total).toBe(2);
  });

  it("forma y racha salen de los partidos en orden", () => {
    const t = sumarPerfiles([liga, ucl], partidos, BARCA, ops);
    expect(t.form).toBe("WWWLW");
    expect(t.biggest.streak.wins).toBe(3);
  });

  it("si faltan partidos en la lista, no da racha", () => {
    const t = sumarPerfiles([liga, ucl], partidos.slice(1), BARCA, ops);
    expect(t.biggest.streak.wins).toBe(0);
  });
});
