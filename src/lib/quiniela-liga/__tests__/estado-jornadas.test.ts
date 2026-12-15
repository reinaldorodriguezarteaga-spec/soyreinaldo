import { describe, expect, it } from "vitest";
import { estadoJornadas } from "../estado-jornadas";

const partidos = (matchday: number, cantidad: number, finished: boolean) =>
  Array.from({ length: cantidad }, () => ({ matchday, finished, status: finished ? "FT" : "NS" }));

describe("estado de las jornadas", () => {
  it("permite consultar el adelanto de J23 sin dar por terminada la jornada", () => {
    expect(estadoJornadas([
      ...partidos(16, 10, true),
      ...partidos(17, 10, false),
      ...partidos(23, 1, true),
      ...partidos(23, 9, false),
    ])).toEqual({ conPartidos: [16, 23], terminadas: [16], ultimaTerminada: 16, ultimaConPartidos: 23 });
  });

  const excluidos = ["PST", "ABD", "CANC"].map(status => ({ matchday: 17, finished: false, status }));
  it("no cierra jornadas sin partidos ni con todos aplazados", () => {
    const vacio = { conPartidos: [], terminadas: [], ultimaTerminada: null, ultimaConPartidos: null };
    expect(estadoJornadas([])).toEqual(vacio);
    expect(estadoJornadas(excluidos)).toEqual(vacio);
  });

  it("los excluidos no impiden cerrar la jornada", () => {
    expect(estadoJornadas([...excluidos, ...partidos(17, 7, true)]).ultimaTerminada).toBe(17);
  });
});
