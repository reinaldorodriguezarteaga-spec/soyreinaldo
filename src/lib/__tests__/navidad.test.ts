import { describe, expect, it } from "vitest";
import { esNavidad, SCRIPT_NAVIDAD } from "../navidad";

/** Ejecuta el script del <head> con una fecha y un ajuste guardado. */
function correr(fecha: Date, guardado: string | null) {
  const dataset: Record<string, string> = {};
  class Fecha extends Date {
    constructor() {
      super(fecha.getTime());
    }
  }
  new Function("document", "localStorage", "Date", SCRIPT_NAVIDAD)(
    { documentElement: { dataset } },
    { getItem: () => guardado },
    Fecha,
  );
  return Object.keys(dataset).sort();
}

describe("Navidad", () => {
  const dias: [Date, boolean][] = [
    [new Date(2026, 10, 30, 23), false],
    [new Date(2026, 11, 1), true],
    [new Date(2026, 11, 24), true],
    [new Date(2027, 0, 6, 23), true],
    [new Date(2027, 0, 7), false],
  ];

  it("del 1 de diciembre a Reyes, y el script dice lo mismo", () => {
    for (const [d, si] of dias) {
      expect(esNavidad(d)).toBe(si);
      expect(correr(d, null)).toEqual(si ? ["fiestas", "navidad"] : []);
    }
  });

  it("quien los quita no los ve, pero conserva el ajuste", () => {
    expect(correr(new Date(2026, 11, 24), "no")).toEqual(["fiestas"]);
  });
});
