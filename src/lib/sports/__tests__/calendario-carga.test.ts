import { medianocheMadrid, siguienteSaque, vistaHoy } from "../hoy";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../directo-extras", () => ({ gruposDirectoExtras: async () => [] }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("../api-football", async (original) => ({
  ...await original<typeof import("../api-football")>(),
  getCompetitionUpcomingFixtures: vi.fn(),
  getExtraLeagueUpcoming: vi.fn(),
  getTeamFixtures: vi.fn(),
  getCompetitionFixturesWindow: vi.fn(),
  getCompetitionFinishedFixtures: vi.fn(),
  getFixturesEvents: vi.fn(),
}));
import { getCompetitionUpcomingFixtures, getExtraLeagueUpcoming, getTeamFixtures, getCompetitionFixturesWindow, getCompetitionFinishedFixtures, getFixturesEvents, type Fixture } from "../api-football";
import { COMPETITIONS_BY_SLUG } from "../competitions";
import { getHomeWidgetData, getUpcomingCalendar } from "../widget-data";

const fixture = (id: number, name = "LaLiga"): Fixture => ({
  fixture: { id, date: new Date(Date.now() + 2 * 86_400_000).toISOString(), status: { short: "NS", long: "", elapsed: null }, venue: { name: null, city: null } },
  league: { id: 140, name, logo: "", round: "Regular Season" },
  teams: { home: { id: 1, name: "A", logo: "", winner: null }, away: { id: 2, name: "B", logo: "", winner: null } },
  goals: { home: null, away: null },
});

beforeEach(() => {
  vi.mocked(getCompetitionFixturesWindow).mockReset().mockResolvedValue([]);
  vi.mocked(getCompetitionFinishedFixtures).mockReset().mockResolvedValue([]);
  vi.mocked(getFixturesEvents).mockReset().mockResolvedValue(new Map());
  vi.mocked(getCompetitionUpcomingFixtures).mockReset().mockResolvedValue([]);
  vi.mocked(getExtraLeagueUpcoming).mockReset().mockResolvedValue([]);
  vi.mocked(getTeamFixtures).mockReset().mockResolvedValue({ team: null, recent: [], upcoming: [] });
});

describe("carga del calendario", () => {
  it("inicia las fuentes independientes sin esperar a la competición lenta", async () => {
    let resolve!: (value: Fixture[]) => void;
    vi.mocked(getCompetitionUpcomingFixtures).mockReturnValue(new Promise((r) => { resolve = r; }));
    const result = getUpcomingCalendar([COMPETITIONS_BY_SLUG.laliga], [{ id: 529, name: "Barcelona", homeCompetitionSlug: "laliga" }], [{ id: 541, linkSlug: "laliga" }]);
    expect(getExtraLeagueUpcoming).toHaveBeenCalled();
    expect(getTeamFixtures).toHaveBeenCalledWith(529, { last: 0, next: 4 });
    expect(getTeamFixtures).toHaveBeenCalledWith(541, { last: 0, next: 4 });
    resolve([]);
    expect(await result).toEqual([]);
  });

  it("mantiene la prioridad de competición y los favoritos al deduplicar", async () => {
    vi.mocked(getCompetitionUpcomingFixtures).mockResolvedValue([fixture(1)]);
    vi.mocked(getTeamFixtures).mockResolvedValue({ team: null, recent: [], upcoming: [fixture(1, "Otro nombre"), fixture(2)] });
    const days = await getUpcomingCalendar([COMPETITIONS_BY_SLUG.laliga], [{ id: 529, name: "Barcelona", homeCompetitionSlug: "laliga" }], [{ id: 529, linkSlug: "laliga" }]);
    expect(days[0].dateKey).toBe("favoritos");
    const normales = days.slice(1).flatMap((d) => d.fixtures);
    expect(normales.map((f) => f.fixture.id)).toEqual([1, 2]);
    expect(normales[0].competitionLabel).toBe(COMPETITIONS_BY_SLUG.laliga.name);
  });

  it("no enseña días ya pasados", async () => {
    const viejo = fixture(3);
    viejo.fixture.date = new Date(Date.now() - 3 * 86_400_000).toISOString();
    vi.mocked(getCompetitionUpcomingFixtures).mockResolvedValue([viejo, fixture(4)]);
    const days = await getUpcomingCalendar([COMPETITIONS_BY_SLUG.laliga], [], []);
    expect(days.flatMap((d) => d.fixtures).map((f) => f.fixture.id)).toEqual([4]);
  });

  it("los favoritos sin llamada propia salen del calendario de las competiciones", async () => {
    const delCity = fixture(5);
    delCity.teams.home.id = 50;
    vi.mocked(getCompetitionUpcomingFixtures).mockResolvedValue([delCity]);
    const favs = Array.from({ length: 9 }, (_, i) => ({ id: 900 + i, linkSlug: "laliga" }));
    favs.push({ id: 50, linkSlug: "premier" });
    const days = await getUpcomingCalendar([COMPETITIONS_BY_SLUG.laliga], [], favs);
    expect(getTeamFixtures).not.toHaveBeenCalledWith(50, expect.anything());
    expect(days[0].dateKey).toBe("favoritos");
    expect(days[0].fixtures.map((f) => f.fixture.id)).toEqual([5]);
  });
});

it("muestra el final recién recibido del directo antes del refresco del calendario", async () => {
  const final = fixture(7);
  final.fixture.date = new Date().toISOString();
  final.fixture.status.short = "FT";
  final.goals = { home: 2, away: 1 };
  vi.mocked(getCompetitionFixturesWindow).mockResolvedValue([final]);
  const result = await getHomeWidgetData([COMPETITIONS_BY_SLUG.laliga]);
  expect(result.groups[0].live).toEqual([]);
  expect(result.groups[0].finishedToday[0].goals).toEqual({ home: 2, away: 1 });
  expect(getFixturesEvents).not.toHaveBeenCalled();
});

it.each([[true, false], [false, true], [true, true], [false, false]])(
  "Hoy solo anuncia vacío con éxito de ambas fuentes (error de directo %s, calendario %s)", async (directo, calendario) => {
    if (directo) vi.mocked(getCompetitionFixturesWindow).mockRejectedValue(new Error());
    if (calendario) vi.mocked(getCompetitionUpcomingFixtures).mockRejectedValue(new Error());
    const fallo = vi.fn();
    const competiciones = [COMPETITIONS_BY_SLUG.laliga];
    const datos = await getHomeWidgetData(competiciones);
    const dias = await getUpcomingCalendar(competiciones, [], [], fallo);
    expect(vistaHoy(datos, dias, !!fallo.mock.calls.length).vacio).toBe(!directo && !calendario);
  },
);

it("arranca al saque sin grupo visible, reemplaza el calendario y se apaga al terminar", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-15T17:45:00Z"));
    const partido = fixture(42);
    const saque = Date.now() + 900_000;
    partido.fixture.date = new Date(saque).toISOString();
    vi.mocked(getCompetitionFixturesWindow).mockResolvedValue([partido]);
    vi.mocked(getCompetitionUpcomingFixtures).mockResolvedValue([partido]);
    const ligas = [COMPETITIONS_BY_SLUG.laliga];
    const dias = await getUpcomingCalendar(ligas, []);
    expect(siguienteSaque(null, dias, "2026-12-15")).toBe(saque);
    expect(await getHomeWidgetData(ligas)).toMatchObject({ groups: [], needsPolling: false, proximoSaque: saque });
    vi.setSystemTime(saque);
    for (const estado of ["NS", "1H", "HT", "2H", "FT"] as const) {
      partido.fixture.status.short = estado;
      const datos = await getHomeWidgetData(ligas);
      expect(datos.needsPolling).toBe(estado !== "FT");
      // Con la hora ya cumplida, el directo lo enseña aunque el proveedor
      // siga diciendo NS (19-dic), así que deja de repetirse en el calendario.
      expect(vistaHoy(datos, dias, false).calendario.length).toBe(0);
      expect(datos.groups.flatMap(g => [...g.live, ...g.finishedToday]).map(f => f.fixture.id)).toEqual([42]);
    }
    expect(getFixturesEvents).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

it("no pierde el partido entre la hora de inicio y el «en juego» del proveedor", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-19T20:03:00Z"));
    const barsa = fixture(1570495);
    barsa.fixture.date = "2026-12-19T20:00:00Z";
    barsa.teams.home = { id: 529, name: "Barcelona", logo: "", winner: null };
    const aplazado = fixture(7);
    aplazado.fixture.date = "2026-12-19T16:30:00Z";
    // Los «próximos» ya no lo traen: solo la ventana del directo, todavía NS.
    vi.mocked(getCompetitionFixturesWindow).mockResolvedValue([barsa, aplazado]);
    const ligas = [COMPETITIONS_BY_SLUG.laliga];
    const datos = await getHomeWidgetData(ligas);
    expect(datos.groups[0].live.map(f => f.fixture.id)).toEqual([1570495]);
    expect(datos.needsPolling).toBe(true);
    const dias = await getUpcomingCalendar(ligas, []);
    expect(vistaHoy(datos, dias, false).vacio).toBe(false);
  } finally { vi.useRealTimers(); }
});

it.each([["2026-03-28T23:00Z", 23], ["2026-10-24T22:00Z", 25]])(
  "ajusta medianoche de Madrid en el cambio horario %s", (fecha, horas) => {
    const inicio = Date.parse(fecha);
    expect(medianocheMadrid(inicio) - inicio).toBe(horas * 3600000);
  },
);
