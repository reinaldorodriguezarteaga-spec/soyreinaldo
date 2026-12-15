import { expect, it, vi } from "vitest";
import { LALIGA } from "../competitions";
import type { FixtureEvent } from "../api-football";
import type { HomeFixture, HomeWidgetData } from "../widget-data";
import { aligerarDirecto, pronosticosPortada } from "../marcadores-servidor";

const { cliente, filas } = vi.hoisted(() => ({ cliente: vi.fn(), filas: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: cliente }));
vi.mock("../directo", () => ({ filasDirecto: filas }));

const fecha = "2026-12-15T20:00Z";
const partido = (id: number): HomeFixture => ({
  fixture: { id, date: fecha, status: { short: "2H", elapsed: 67, long: "" }, venue: { name: null, city: null } },
  league: { id: LALIGA.leagueId, name: "LaLiga", logo: "", round: "" },
  competition: LALIGA,
  teams: { home: { id: 1, name: "A", logo: "", winner: null }, away: { id: 2, name: "B", logo: "", winner: null } },
  goals: { home: 1, away: 0 }, ev: null,
});

it("lee el directo una vez, descarta el gol anulado y las amarillas y admite eventos ausentes", async () => {
  const evento = (type: string, detail: string, elapsed: number): FixtureEvent => ({
    type, detail, time: { elapsed, extra: null }, team: partido(1).teams.home,
    player: { id: 4, name: "Jugador" }, assist: { id: null, name: null },
  });
  filas.mockResolvedValue(new Map([[1, { events: [
    evento("Goal", "Normal Goal", 24), evento("Goal", "Normal Goal", 55),
    evento("Card", "Yellow Card", 60), evento("Card", "Red Card", 61),
  ] }]]));
  const datos: HomeWidgetData = {
    groups: [{ competition: LALIGA, live: [partido(1), partido(2)], finishedToday: [] }],
    actualizado: 1, parcial: false, needsPolling: true, finVentana: null, proximoSaque: null,
  };
  const [a, b] = (await aligerarDirecto(datos)).groups[0].live;
  expect(filas).toHaveBeenCalledTimes(1);
  expect(a.ev).toMatchObject({ goals: [{ minute: 24 }], reds: [{ minute: 61 }] });
  expect(b.ev).toBeNull();
});

it("no consulta Adivina sin sesión", async () => {
  cliente.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null } }) } });
  expect(await pronosticosPortada([partido(1)])).toEqual({});
});

it("consulta en lote, conserva el ocultamiento, el cierre y solo las filas de Adivina", async () => {
  const from = vi.fn((tabla: string) => {
    const data = tabla === "lq_matches" ? [{ id: 1, kickoff_at: fecha }, { id: 2, kickoff_at: fecha }]
      : [{ match_id: 1, score_home: 0, score_away: 2 }];
    return { select() { return this; }, in() { return this; }, eq() { return this; }, returns() { return this; }, data };
  });
  const rpc = vi.fn((nombre: string) => ({ data: nombre.endsWith("anfitrion")
    ? [{ match_id: 1, hecho: true, score_home: null, score_away: null }]
    : [{ match_id: 1, total: 4, marcador: "1-2", marcador_n: 3 }] }));
  cliente.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "yo" } } }) }, from, rpc });
  const extra = partido(4);
  extra.league.id = -1;
  const mapa = await pronosticosPortada([partido(1), partido(1), partido(2), partido(3), extra]);
  expect(from).toHaveBeenCalledTimes(2);
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(rpc).toHaveBeenCalledWith("lq_pronostico_comunidad_lote", { p_match_ids: [1, 2, 3] });
  expect(mapa[1]).toEqual({ mio: "0-2", anfitrion: "Oculto", aficion: "1–2", cierre: Date.parse("2026-12-15T19:30Z") });
  expect(mapa[2].mio).toBeNull();
  expect(mapa[3]).toBeUndefined();
});
