import { describe, expect, it } from "vitest";
import { despertarDe, type Fixture } from "../api-football";

const AHORA = Date.parse("2026-12-10T12:00:00Z");
const fx = (fecha: string, estado = "NS") =>
  ({ fixture: { id: 1, date: fecha, status: { short: estado, elapsed: null } } }) as unknown as Fixture;

describe("despertarDe (sueño del cron del directo)", () => {
  it("despierta 30 min antes del primer partido por jugar", () => {
    expect(despertarDe([fx("2026-12-10T21:00:00Z"), fx("2026-12-10T18:00:00Z")], AHORA))
      .toBe(Date.parse("2026-12-10T17:30:00Z"));
  });
  it("ya, si hay un partido en juego o a punto de empezar", () => {
    expect(despertarDe([fx("2026-12-10T12:20:00Z")], AHORA)).toBe(AHORA);
    expect(despertarDe([fx("2026-12-10T10:00:00Z", "2H")], AHORA)).toBe(AHORA);
  });
  it("nunca, si todo está jugado o pasó sin jugarse", () => {
    expect(despertarDe([fx("2026-12-09T20:00:00Z", "FT"), fx("2026-12-01T20:00:00Z", "PST")], AHORA))
      .toBe(Infinity);
    expect(despertarDe([], AHORA)).toBe(Infinity);
  });
});
