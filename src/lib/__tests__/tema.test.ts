import { describe, expect, it } from "vitest";
import { leerTema, temaEfectivo } from "../tema";

describe("tema", () => {
  it("por defecto, oscuro", () => {
    expect(leerTema(null)).toBe("oscuro");
    expect(leerTema("raro")).toBe("oscuro");
  });
  it("sistema sigue al aparato", () => {
    expect(temaEfectivo("sistema", true)).toBe("claro");
    expect(temaEfectivo("sistema", false)).toBe("oscuro");
  });
  it("una elección fija manda sobre el aparato", () => {
    expect(temaEfectivo("claro", false)).toBe("claro");
    expect(temaEfectivo("oscuro", true)).toBe("oscuro");
  });
});
