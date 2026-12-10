import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Fixture } from "@/lib/sports/api-football";

const { cerca, cercaExtra, vivos, porIds, operaciones, previas, fallos, upserts, notificar, despertarEn } = vi.hoisted(() => ({
  cerca: vi.fn(), cercaExtra: vi.fn(), vivos: vi.fn(), porIds: vi.fn(), notificar: vi.fn(), despertarEn: vi.fn(),
  operaciones: [] as { tabla: string; accion: string; signal?: AbortSignal }[],
  previas: [] as { fixture_id: number; firma: string; data: Fixture; league_id?: number }[],
  upserts: [] as { fixture_id: number }[][],
  fallos: new Set<string>(),
}));
vi.mock("@/lib/sports/api-football", () => ({
  competicionConPartidoCerca: cerca, ligaExtraConPartidoCerca: cercaExtra,
  getPartidosEnJuego: vivos, getPartidosPorIdsEnVivo: porIds, momentoDespertarDirecto: despertarEn,
  isLive: (f: Fixture) => f.fixture.status.short === "1H",
  isFinal: (f: Fixture) => f.fixture.status.short === "FT",
}));
vi.mock("@/lib/sports/competitions", () => ({
  COMPETITIONS: [{ leagueId: 140 }],
  // Bundesliga, solo el Bayern (157).
  EXTRA_POR_LIGA: new Map([[78, { leagueId: 78, onlyTeamIds: [157] }]]),
  extraAdmite: (e: { onlyTeamIds: number[] }, f: Fixture) =>
    e.onlyTeamIds.includes(f.teams.home.id) || e.onlyTeamIds.includes(f.teams.away.id),
}));
vi.mock("@/lib/push/server", () => ({ notificarEquipo: notificar }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (tarea: () => unknown) => { void tarea(); },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: (tabla: string) => {
    const operacion = { tabla, accion: "", signal: undefined as AbortSignal | undefined };
    const query = {
      select: () => { operacion.accion = "select"; return query; },
      upsert: (filas: { fixture_id: number }[]) => { operacion.accion = "upsert"; upserts.push(filas); return query; },
      delete: () => { operacion.accion = "delete"; return query; },
      lt: () => query,
      abortSignal: (signal: AbortSignal) => { operacion.signal = signal; return query; },
      then: (resolve: (v: unknown) => unknown) => {
        operaciones.push(operacion);
        return Promise.resolve({ data: operacion.accion === "select" ? previas : null,
          error: fallos.has(`${tabla}:${operacion.accion}`) ? { message: "Fallo" } : null }).then(resolve);
      },
    };
    return query;
  } }),
}));
import { GET } from "../route";
import { despertar } from "@/lib/sports/sueno-directo";

const partido = (id: number, estado = "1H", liga = 140, local = 529) => ({
  fixture: { id, status: { short: estado, elapsed: 10 } },
  league: { id: liga }, goals: { home: 1, away: 0 },
  teams: { home: { id: local, name: "Local" }, away: { id: 1, name: "Visitante" } },
}) as Fixture;
const peticion = () => new Request("http://localhost/api/cron/directo", { headers: { authorization: "Bearer secreto" } });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.stubEnv("CRON_SECRET", "secreto");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ejemplo.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "servicio");
  operaciones.length = previas.length = upserts.length = 0;
  fallos.clear();
  cerca.mockReset().mockResolvedValue(true);
  cercaExtra.mockReset().mockResolvedValue(false);
  notificar.mockReset().mockResolvedValue(1);
  vivos.mockReset().mockResolvedValue([partido(1)]);
  porIds.mockReset().mockResolvedValue([partido(2, "FT")]);
  despertarEn.mockReset().mockResolvedValue(Infinity);
  despertar();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("cron del directo", () => {
  it("omite cierres por id sin presupuesto, pero guarda el marcador y el latido", async () => {
    cerca.mockImplementation(async () => { vi.setSystemTime(3_000); return true; });
    vivos.mockImplementation(async () => { vi.setSystemTime(9_000); return [partido(1)]; });
    previas.push({ fixture_id: 2, firma: "anterior", data: partido(2) });
    const r = await GET(peticion());
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ parcial: true, escritos: 1 });
    expect(porIds).not.toHaveBeenCalled();
    expect(operaciones.some((o) => o.tabla === "directo_latido")).toBe(true);
    expect(operaciones.every((o) => o.signal instanceof AbortSignal)).toBe(true);
  });
  it("sin partidos cerca no llama a API-Football y deja el latido", async () => {
    cerca.mockResolvedValue(false);
    expect(await (await GET(peticion())).json()).toMatchObject({ activas: 0, parcial: false });
    expect(vivos).not.toHaveBeenCalled();
    expect(porIds).not.toHaveBeenCalled();
    expect(operaciones.some((o) => o.tabla === "directo_latido")).toBe(true);
  });
  it("no da latido a una actualización que no se ha podido guardar", async () => {
    fallos.add("partidos_directo:upsert");
    expect(await (await GET(peticion())).json()).toMatchObject({ parcial: true, escritos: 0 });
    expect(operaciones.some((o) => o.tabla === "directo_latido")).toBe(false);
  });
  it("consulta una vez los desaparecidos si sobra tiempo", async () => {
    previas.push({ fixture_id: 2, firma: "anterior", data: partido(2) });
    expect(await (await GET(peticion())).json()).toMatchObject({ parcial: false, escritos: 2, terminados: 1 });
    expect(porIds).toHaveBeenCalledExactlyOnceWith([2], expect.any(AbortSignal));
  });
  it("se despierta por el Bayern y guarda solo los partidos de los equipos que enseñamos", async () => {
    cerca.mockResolvedValue(false);
    cercaExtra.mockResolvedValue(true);
    vivos.mockResolvedValue([partido(10, "1H", 78, 157), partido(11, "1H", 78, 160), partido(12, "1H", 39)]);
    expect(await (await GET(peticion())).json()).toMatchObject({ activas: 1, enJuego: 1 });
    expect(upserts.flat().filter((f) => "fixture_id" in f).map((f) => f.fixture_id)).toEqual([10]);
  });
  it("sigue despierto con un partido extra ya en juego aunque no esté en el calendario guardado", async () => {
    cerca.mockResolvedValue(false);
    previas.push({ fixture_id: 10, firma: "anterior", data: partido(10, "1H", 78, 157), league_id: 78 });
    vivos.mockResolvedValue([partido(10, "1H", 78, 157)]);
    expect(await (await GET(peticion())).json()).toMatchObject({ activas: 1, enJuego: 1 });
  });
  it("con la llamada hecha por otra liga, guarda también el partido extra en juego", async () => {
    vivos.mockResolvedValue([partido(1), partido(10, "1H", 78, 157)]);
    expect(await (await GET(peticion())).json()).toMatchObject({ enJuego: 2 });
  });
  it("avisa del gol del Bayern y no de los de LaLiga (esos salen de la ingesta)", async () => {
    previas.push(
      { fixture_id: 10, firma: "antes", data: { ...partido(10, "1H", 78, 157), goals: { home: 0, away: 0 } }, league_id: 78 },
      { fixture_id: 1, firma: "antes", data: { ...partido(1), goals: { home: 0, away: 0 } }, league_id: 140 },
    );
    vivos.mockResolvedValue([partido(1), partido(10, "1H", 78, 157)]);
    expect(await (await GET(peticion())).json()).toMatchObject({ avisos: 1 });
    expect(notificar).toHaveBeenCalledExactlyOnceWith([157, 1], expect.objectContaining({ tag: "gol-10" }), "gol");
  });
  it("sin partidos cerca se duerme: las vueltas siguientes solo dejan el latido", async () => {
    cerca.mockResolvedValue(false);
    despertarEn.mockResolvedValue(5 * 60_000); // primer partido: dentro de 5 min (menos 30)
    await GET(peticion());
    cerca.mockClear(); operaciones.length = 0;
    vi.setSystemTime(60_000);
    expect(await (await GET(peticion())).json()).toMatchObject({ dormido: true, activas: 0 });
    expect(cerca).not.toHaveBeenCalled();
    expect(operaciones.map((o) => o.tabla)).toEqual(["directo_latido"]);
    // Llegada la hora del partido, vuelve a mirar los calendarios.
    vi.setSystemTime(5 * 60_000);
    cerca.mockResolvedValue(true);
    expect(await (await GET(peticion())).json()).toMatchObject({ activas: 1, enJuego: 1 });
  });
  it("nunca duerme más de 10 min aunque no haya ningún partido a la vista", async () => {
    cerca.mockResolvedValue(false);
    await GET(peticion());
    cerca.mockClear();
    vi.setSystemTime(10 * 60_000 - 1);
    await GET(peticion());
    expect(cerca).not.toHaveBeenCalled();
    vi.setSystemTime(10 * 60_000);
    await GET(peticion());
    expect(cerca).toHaveBeenCalled();
  });
  it("si no sabe cuándo es el próximo partido, no duerme", async () => {
    cerca.mockResolvedValue(false);
    despertarEn.mockRejectedValue(new Error("sin caché"));
    await GET(peticion());
    cerca.mockClear();
    vi.setSystemTime(15_000);
    await GET(peticion());
    expect(cerca).toHaveBeenCalled();
  });
});
