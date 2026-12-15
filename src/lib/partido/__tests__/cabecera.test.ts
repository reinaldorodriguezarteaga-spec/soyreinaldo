import { expect, it } from "vitest";
import { estadoCabecera } from "../cabecera";

const score = { penalty: { home: 4, away: 3 } };

it.each([
  ["HT", 45, true, false, "Descanso"],
  ["2H", 72, true, false, "72'"],
  ["FT", 90, false, true, "Finalizado"],
  ["NS", null, false, false, "Por jugarse"],
] as const)("estado %s sin tanda", (short, elapsed, live, final, texto) => {
  expect(estadoCabecera({ short, elapsed }, score, live, final)).toEqual({ texto, tanda: null });
});

it.each(["P", "PEN"] as const)("separa la tanda en %s solo con ambos datos", short => {
  const estado = (datos?: Parameters<typeof estadoCabecera>[1]) =>
    estadoCabecera({ short, elapsed: 120 }, datos, short === "P", short === "PEN");
  const texto = short === "P" ? "Penaltis" : "Finalizado";
  expect(estado(score)).toEqual({ texto, tanda: "(4-3 p.)" });
  expect(estado()).toEqual({ texto, tanda: null });
  expect(estado({ penalty: { home: 0, away: null } }).tanda).toBeNull();
  expect(estado({ penalty: { home: 0, away: 1 } }).tanda).toBe("(0-1 p.)");
});
