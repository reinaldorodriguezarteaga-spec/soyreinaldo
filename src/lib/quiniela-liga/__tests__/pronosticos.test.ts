import { expect, it } from "vitest";
import { limiteInicio, progresoJornada } from "../pronosticos";

it("excluye los inicios a 20 y 30 minutos y admite un milisegundo después", () => {
  const ahora = Date.parse("2026-12-15T12:00Z");
  const inicios = [1200000, 1800000, 1800001].map(ms => ahora + ms);
  expect(inicios.filter(t => t > limiteInicio(ahora))).toEqual([inicios[2]]);
});

it("cuenta el 0-0 y cada guardado una vez, sin exigir partidos cerrados en blanco", () => {
  const partidos = [
    { id: 1, locked: true, prediction: { home: 0, away: 0 } },
    { id: 2, locked: true, prediction: null },
    { id: 3, locked: false, prediction: null },
  ];
  expect(progresoJornada(partidos, new Set())).toEqual({ hechos: 1, total: 2 });
  expect(progresoJornada(partidos, new Set([1, 3, 3]))).toEqual({ hechos: 2, total: 2 });
});
