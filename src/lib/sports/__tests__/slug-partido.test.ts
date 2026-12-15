import { describe, expect, it } from "vitest";
import { slugDelPartido } from "../widget-data";

describe("slugDelPartido", () => {
  it("enlaza a la competición del partido, no a la del equipo", () => {
    expect(slugDelPartido(48, "champions")).toBe("carabao-cup"); // Liverpool en la Carabao
    expect(slugDelPartido(143, "laliga")).toBe("copa-del-rey"); // Atlético en Copa
  });
  it("sin página propia, la del equipo", () => {
    expect(slugDelPartido(78, "laliga")).toBe("laliga");
  });
});
