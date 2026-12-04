import { describe, expect, it } from "vitest";
import type { Fixture } from "@/lib/sports/api-football";
import { avisosDeCambio } from "../avisos-directo";

const fx = (estado: string, gl: number, gv: number, minuto = 30) => ({
  fixture: { id: 7, status: { short: estado, elapsed: minuto } },
  goals: { home: gl, away: gv },
  teams: { home: { id: 157, name: "Bayern München" }, away: { id: 180, name: "SC Paderborn 07" } },
}) as unknown as Fixture;

describe("avisosDeCambio", () => {
  it("gol del local, a los dos equipos", () => {
    const [a, ...resto] = avisosDeCambio(fx("1H", 0, 0), fx("1H", 1, 0, 23));
    expect(resto).toEqual([]);
    expect(a).toMatchObject({ evento: "gol", equipos: [157, 180] });
    expect(a.payload.title).toBe("⚽ Gol del Bayern München");
    expect(a.payload.body).toBe("Bayern München 1–0 SC Paderborn 07 · min 23");
  });
  it("sin fila anterior no anuncia goles que ya venían de antes", () => {
    expect(avisosDeCambio(undefined, fx("2H", 2, 0))).toEqual([]);
  });
  it("inicio y final", () => {
    expect(avisosDeCambio(fx("NS", 0, 0), fx("1H", 0, 0))[0]).toMatchObject({ evento: "inicio" });
    expect(avisosDeCambio(fx("2H", 2, 1), fx("FT", 2, 1))[0].payload.title).toBe("🏁 Final: Bayern München 2–1 SC Paderborn 07");
  });
  it("un minuto más sin goles no avisa", () => {
    expect(avisosDeCambio(fx("1H", 1, 0, 30), fx("1H", 1, 0, 31))).toEqual([]);
  });
});
