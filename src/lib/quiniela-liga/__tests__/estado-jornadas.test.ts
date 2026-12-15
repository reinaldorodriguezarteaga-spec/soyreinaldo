import { describe, expect, it } from "vitest";
import { cierreJornada, estadoJornadas } from "../estado-jornadas";

const partidos = (matchday: number, cantidad: number, finished: boolean) =>
  Array.from({ length: cantidad }, () => ({ matchday, kickoff_at: new Date(matchday * 86400000).toISOString(), finished, status: finished ? "FT" : "NS" }));

describe("estado de las jornadas", () => {
  it("permite consultar el adelanto de J23 sin dar por terminada la jornada", () => {
    expect(estadoJornadas([
      ...partidos(16, 10, true),
      ...partidos(17, 10, false),
      ...partidos(23, 1, true),
      ...partidos(23, 9, false),
    ])).toEqual({ conPartidos: [16, 23], terminadas: [16], ultimaTerminada: 16, ultimaConPartidos: 23 });
  });

  const excluidos = ["PST", "ABD", "CANC"].map(status => ({ kickoff_at: "", matchday: 17, finished: false, status }));
  it("no cierra jornadas sin partidos ni con todos aplazados", () => {
    const vacio = { conPartidos: [], terminadas: [], ultimaTerminada: null, ultimaConPartidos: null };
    expect(estadoJornadas([])).toEqual(vacio);
    expect(estadoJornadas(excluidos)).toEqual(vacio);
  });

  it("los excluidos no impiden cerrar la jornada", () => {
    expect(estadoJornadas([...excluidos, ...partidos(17, 7, true)]).ultimaTerminada).toBe(17);
  });
});

it("el último cierre puede ser J16 después de J23 y una jornada parcial no cierra", () => {
  const recuperada = partidos(16, 10, true);
  recuperada[0].kickoff_at = "2026-12-17T20:00:00Z";
  const estado = estadoJornadas([...recuperada, ...partidos(23, 10, true), ...partidos(25, 1, true)]);
  expect(estado.terminadas).toEqual([23, 16]);
  expect(estado.ultimaTerminada).toBe(16);
  expect(estado.ultimaConPartidos).toBe(16);
});

it("el resumen exige diez cruces y no toma la fecha de un suspendido como cierre", () => {
  const grupo = partidos(16, 9, true);
  expect(cierreJornada(grupo)).toBeNull();
  const suspendido = { ...grupo[0], status: "SUSP", finished: false, kickoff_at: "2030-01-01" };
  expect(cierreJornada([...grupo, suspendido])).toBe(Date.parse(grupo[0].kickoff_at));
});
