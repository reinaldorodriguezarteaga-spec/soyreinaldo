import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Fixture } from "../api-football";

const { filas } = vi.hoisted(() => ({ filas: new Map<number, Fixture>() }));
vi.mock("../directo", () => ({ filasDirectoVigentes: async () => filas }));

import { gruposDirectoExtras } from "../directo-extras";
import { hrefPartido } from "../enlaces";

const partido = (id: number, liga: number, local: number, estado: string, fecha: string) => ({
  fixture: { id, date: fecha, status: { short: estado, elapsed: 50 } },
  league: { id: liga },
  goals: { home: 1, away: 0 },
  teams: { home: { id: local, name: "Local" }, away: { id: 999, name: "Visitante" } },
}) as unknown as Fixture;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T21:00:00+01:00"));
  filas.clear();
});
afterEach(() => vi.useRealTimers());

describe("gruposDirectoExtras", () => {
  it("enseña el Bayern en juego y deja fuera a los equipos que no seguimos", async () => {
    filas.set(1, partido(1, 78, 157, "2H", "2026-12-04T20:30:00+01:00"));
    filas.set(2, partido(2, 78, 160, "2H", "2026-12-04T20:30:00+01:00"));
    filas.set(3, partido(3, 140, 529, "2H", "2026-12-04T20:30:00+01:00"));
    const g = await gruposDirectoExtras();
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ slug: "extra-78", name: "Bundesliga" });
    expect(g[0].live.map((f) => f.fixture.id)).toEqual([1]);
  });

  it("los terminados de hoy van aparte y los de ayer no salen", async () => {
    filas.set(1, partido(1, 78, 157, "FT", "2026-12-04T15:30:00+01:00"));
    filas.set(2, partido(2, 78, 165, "FT", "2026-12-03T20:30:00+01:00"));
    const [g] = await gruposDirectoExtras();
    expect(g.live).toEqual([]);
    expect(g.finishedToday.map((f) => f.fixture.id)).toEqual([1]);
  });

  it("las ligas extra van sin enlace a la ficha", () => {
    expect(hrefPartido("extra-78", 1)).toBeNull();
    expect(hrefPartido("laliga", 5)).toBe("/liga/laliga/partido/5");
  });
});
