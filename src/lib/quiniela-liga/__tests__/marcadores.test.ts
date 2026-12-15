import { expect, it } from "vitest";
import { balanceJornada, resultadoJornada } from "../marcadores";
import { primerPendiente } from "../pronosticos";
import { ultimoDuelo } from "../forma";

it("salta partidos cerrados, guardados y empates a cero", () => {
  const abiertos = [1, 2, 3, 4].map(id => ({
    id, locked: id === 1, prediction: id === 2 ? { home: 0, away: 0 } : null,
  }));
  expect(primerPendiente(abiertos, new Set([3]))).toBe(4);
  expect(primerPendiente(abiertos, new Set([3, 4]))).toBeUndefined();
});

it("respeta el orden local/visitante del último duelo de la temporada", () => {
  const a = { id: 1, name: "A" };
  const b = { id: 2, name: "B" };
  const partido = { local: 2, visitante: 1, golesLocal: 0, golesVisitante: 2, kickoffAt: "2026-10-10" };
  expect(ultimoDuelo([partido, { ...partido, local: 3 }, {
    ...partido, local: 1, visitante: 2, kickoffAt: "2026-09-10",
  }], a, b)).toEqual({ fecha: "2026-10-10", local: "B", visitante: "A", golesLocal: 0, golesVisitante: 2 });
  expect(ultimoDuelo([], a, b)).toBeNull();
});

it.each([{ exacto: 5, acierto: 2 }, { exacto: 3, acierto: 1 }])(
  "comparte el baremo $exacto/$acierto y solo suma finales con pronóstico", baremo => {
    const partido = { finished: true, counts_for_scoring: true, prediction: { home: 0, away: 0 }, score_home: 0, score_away: 0 };
    const exacto = resultadoJornada(partido, baremo);
    const signo = resultadoJornada({ ...partido, score_home: 1, score_away: 1 }, baremo);
    const fallo = resultadoJornada({ ...partido, score_home: 1 }, baremo);
    const directo = resultadoJornada({ ...partido, finished: false }, baremo);
    const sinJugar = resultadoJornada({ ...partido, prediction: null }, baremo);
    expect(directo).toEqual({ oficial: null, points: null, tipo: null });
    expect(sinJugar).toEqual({ oficial: partido.prediction, points: null, tipo: null });
    expect(balanceJornada([directo, sinJugar]).total).toBeNull();
    expect(balanceJornada([fallo]).total).toBe(0);
    expect(balanceJornada([exacto, signo, fallo, directo, sinJugar]))
      .toEqual({ total: baremo.exacto + baremo.acierto, exactos: 1 });
  },
);

it("distingue signo y exacto aunque valgan lo mismo y excluye jornadas sin puntuación", () => {
  const m = { finished: true, counts_for_scoring: true, prediction: { home: 2, away: 1 }, score_home: 1, score_away: 0 };
  const baremo = { exacto: 2, acierto: 2 };
  expect(resultadoJornada(m, baremo).tipo).toBe("acierto");
  expect(resultadoJornada({ ...m, counts_for_scoring: false }, baremo)).toEqual({
    oficial: { home: 1, away: 0 }, points: null, tipo: null,
  });
});
