import { describe, expect, it } from "vitest";
import { ANFITRION_ID } from "../anfitrion";
import { datoCarnet, lineaAficion, modoPortada, pendientesDeJornada, posicion, tendencia } from "../resumen";

describe("Modo de portada según el saque del principal", () => {
  it.each([
    [2, "NS", "A"], [4, "NS", "B"], [3, "NS", "A"], [-5, "2H", "A"],
    [-1, "FT", "A"], [-3, "AET", "A"], [-5, "FT", "A"], [-6, "FT", "B"], [1, "PST", "B"],
  ] as const)("%i h, %s → %s", (h, estado, modo) => {
    const partido = { inicio: h * 3600000, estado, directo: estado === "2H" };
    expect(modoPortada({ partido, ahora: 0 })).toBe(modo);
  });
  it("sin partido", () => expect(modoPortada({ partido: null, ahora: 0 })).toBe("B"));
});

it("cuenta solo pendientes abiertos y usa el primer cierre, incluso desordenados", () => {
  const partido = (min: number, hecho = false) => ({
    kickoff_at: new Date(min * 60000).toISOString(), lq_predictions: hecho ? [{}] : [],
  });
  expect(pendientesDeJornada([partido(400), partido(30), partido(31, true), partido(150)], 0))
    .toEqual({ faltan: 2, plazo: "2 h" });
  expect(pendientesDeJornada([partido(31)], 0)?.plazo).toBe("1 min");
  expect(pendientesDeJornada([partido(30 + 72 * 60)], 0)?.plazo).toBe("3 días");
  expect(pendientesDeJornada([partido(30), partido(40, true)], 0)).toBeNull();
});

it("posición y distancia solo con filas reales de la liga", () => {
  const yo = { user_id: "yo", total_points: 10 };
  const rei = (total_points: number) => ({ user_id: ANFITRION_ID, total_points });
  expect(posicion([], "yo")).toBeNull();
  expect(posicion([yo], "yo")?.diferencia).toBeNull();
  expect(posicion([rei(16), yo], "yo")).toEqual({ puesto: 2, total: 2, puntos: 10, diferencia: "a 6 de Reinaldo" });
  expect(posicion([yo, rei(4)], "yo")?.diferencia).toBe("+6 a Reinaldo");
  expect(posicion([yo, rei(10)], "yo")?.diferencia).toBe("empatado con Reinaldo");
  expect(posicion([rei(4)], ANFITRION_ID)?.diferencia).toBeNull();
});

it("el carnet reserva porcentajes para diez partidos o más", () => {
  expect(datoCarnet(1, 9, "aciertos")).toBe("1 acierto de 9");
  expect(datoCarnet(3, 7, "exactos")).toBe("3 exactos de 7");
  expect(datoCarnet(5, 10, "aciertos")).toBe("5 aciertos de 10 · 50 %");
});

it("la afición muestra 1-X-2 hasta que se publica el marcador", () => {
  const c = { total: 10, local: 5, empate: 3, visitante: 2, marcador: null, marcador_n: null };
  expect(tendencia(null)).toBe("—");
  expect(tendencia(c)).toBe("50% 30% 20%");
  expect(tendencia({ ...c, marcador: "2-1", marcador_n: 2 })).toBe("2–1");
});

it("muestra la afición desde tres pronósticos y conserva el reparto tras el saque", () => {
  const c = { total: 3, local: 2, empate: 1, visitante: 0, marcador: null, marcador_n: null };
  expect(lineaAficion(undefined, "Barça", "Sevilla")).toBeNull();
  expect(lineaAficion({ ...c, total: 2, empate: 0 }, "Barça", "Sevilla")).toBeNull();
  const reparto = "La afición (3 votos): 67 % Barça · 33 % empate · 0 % Sevilla";
  expect(lineaAficion(c, "Barça", "Sevilla")).toBe(reparto);
  expect(lineaAficion({ ...c, marcador: "2-1", marcador_n: 2 }, "Barça", "Sevilla"))
    .toBe(reparto + " · lo más repetido: 2-1 (2 de 3)");
});

it("oculta muestras pequeñas y no inventa una moda ni un ganador en el triple empate", () => {
  const c = { total: 3, local: 1, empate: 1, visitante: 1, marcador: "1-0", marcador_n: 1 };
  for (const total of [0, 1, 2]) expect(lineaAficion({ ...c, total }, "A", "B")).toBeNull();
  const linea = lineaAficion(c, "A", "B")!;
  expect(linea).toContain("empate en cabeza");
  expect(linea).not.toContain("repetido");
  expect(tendencia(c)).not.toContain("1–0");
  expect([...linea.matchAll(/(\d+) %/g)].reduce((s, m) => s + Number(m[1]), 0)).toBe(100);
  expect(lineaAficion({ ...c, total: 16, local: 8, empate: 4, visitante: 4, marcador_n: 4 }, "A", "B")).toContain("4 de 16");
});

it("no desempata dos marcadores igualmente repetidos", () => {
  const c = { total: 4, local: 2, empate: 0, visitante: 2, marcador: null, marcador_n: null };
  const linea = lineaAficion(c, "A", "B");
  expect(linea).toContain("empate en cabeza");
  expect(linea).not.toContain("repetido");
});
