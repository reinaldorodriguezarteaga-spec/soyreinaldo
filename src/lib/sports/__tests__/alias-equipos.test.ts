import { describe, expect, it } from "vitest";
import { busquedaDeEquipo } from "../alias-equipos";

describe("busquedaDeEquipo", () => {
  it("traduce abreviaturas y apodos", () => {
    expect(busquedaDeEquipo("psg")).toBe("Paris Saint Germain");
    expect(busquedaDeEquipo("PSG ")).toBe("Paris Saint Germain");
    expect(busquedaDeEquipo("Paris Saint-Germain")).toBe("Paris Saint Germain");
    expect(busquedaDeEquipo("Barça")).toBe("Barcelona");
    expect(busquedaDeEquipo("Atlético de Madrid")).toBe("Atletico Madrid");
    expect(busquedaDeEquipo("Man Utd")).toBe("Manchester United");
    expect(busquedaDeEquipo("spurs")).toBe("Tottenham");
    expect(busquedaDeEquipo("City")).toBe("Manchester City");
    expect(busquedaDeEquipo("Borusia")).toBe("Borussia Dortmund");
    expect(busquedaDeEquipo("borussia")).toBe("Borussia Dortmund");
    expect(busquedaDeEquipo("Dortmund")).toBe("Borussia Dortmund");
    expect(busquedaDeEquipo("united")).toBe("Manchester United");
  });
  it("deja lo demás tal cual", () => {
    expect(busquedaDeEquipo("Chelsea")).toBe("Chelsea");
    expect(busquedaDeEquipo("betis")).toBe("betis");
  });
});
