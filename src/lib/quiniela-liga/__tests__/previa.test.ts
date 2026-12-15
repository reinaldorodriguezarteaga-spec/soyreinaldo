import { describe, expect, it } from "vitest";
import { textoPrevia, type DatosPrevia } from "../previa";

const base: DatosPrevia = {
  fixtureId: 42,
  tabla: { filas: [], localId: 1, visitanteId: 2 },
  local: "Barcelona",
  visitante: "Girona",
  formaLocal: null,
  formaVisitante: null,
  caraACara: null,
  comunidad: null,
  anfitrionHecho: null,
  anfitrionNombre: "Reinaldo",
};

describe("previa automática", () => {
  it("sin datos no dice nada", () => {
    expect(textoPrevia(base)).toEqual([]);
  });

  it("puesto, DG y racha resumida", () => {
    const t = textoPrevia({
      ...base,
      tabla: { ...base.tabla, filas: [fila(1, 1, 33), fila(2, 14, 14)] },
      formaLocal: { puesto: 1, dg: 12, racha: ["V", "D", "V", "E", "V"] },
      formaVisitante: { puesto: 14, dg: -3, racha: ["D"] },
    });
    expect(t[0]).toBe(
      "Barcelona llega 1º (+12 de diferencia de goles) y suma 3 victorias, 1 empate y 1 derrota en sus últimos 5. Girona marcha 14º (-3 de diferencia de goles) y suma 1 derrota en su último partido. El líder, Barcelona, tiene 19 puntos de ventaja sobre Girona.",
    );
  });

  it("diferencia de goles cero", () => {
    const t = textoPrevia({ ...base, tabla: { ...base.tabla, filas: [fila(2, 15, 13)] }, formaVisitante: { puesto: 15, dg: 0, racha: [] } });
    expect(t[0]).toBe("Girona marcha 15º (sin diferencia de goles).");
  });

  it("racha viva de 3 o más", () => {
    const t = textoPrevia({ ...base, formaLocal: { puesto: null, dg: null, racha: ["D", "V", "V", "V", "V"] } });
    expect(t[0]).toBe("Barcelona encadena 4 victorias seguidas.");
    const e = textoPrevia({ ...base, formaLocal: { puesto: 5, dg: 0, racha: ["E", "E", "E"] } });
    expect(e[0]).toContain("encadena 3 empates seguidos");
  });

  it("cara a cara, comunidad y anfitrión", () => {
    const t = textoPrevia({
      ...base,
      caraACara: { fecha: "2026-03-15T20:00:00Z", local: "Girona", visitante: "Barcelona", golesLocal: 2, golesVisitante: 4 },
      comunidad: { total: 20, local: 13, empate: 4, visitante: 3 },
      anfitrionHecho: true,
    });
    expect(t).toEqual([[
      "El último cara a cara, en marzo de 2026, terminó Girona 2–4 Barcelona.",
      "En la liga, el 65% de la comunidad da ganador a Barcelona.",
      "Reinaldo ya ha dejado su marcador: ¿le ganas?",
    ].join(" ")]);
  });

  it("comunidad: empate favorito o dividida", () => {
    expect(textoPrevia({ ...base, comunidad: { total: 10, local: 3, empate: 5, visitante: 2 } })[0]).toBe(
      "En la liga, el 50% de la comunidad ve empate.",
    );
    expect(textoPrevia({ ...base, comunidad: { total: 8, local: 4, empate: 0, visitante: 4 } })[0]).toBe(
      "En la liga, la comunidad está dividida (8 marcadores).",
    );
  });
});

type Fila = DatosPrevia["tabla"]["filas"][number];

function balance(played: number, win: number, gf = 0, gc = 0) {
  return { played, win, draw: 0, lose: played - win, goals: { for: gf, against: gc } };
}

function fila(id: number, rank: number, points: number, datos: Partial<Fila> = {}): Fila {
  return {
    team: { id, name: String(id), logo: "" }, rank, points, goalsDiff: 0, form: null,
    all: balance(16, 8, 24, 16), ...datos,
  };
}

function previa(filas: Fila[], fixtureId = 42) {
  return textoPrevia({ ...base, fixtureId, tabla: { ...base.tabla, filas } });
}

describe("previa con la clasificación guardada", () => {
  const filas = [
    fila(3, 1, 37),
    fila(1, 2, 33, { all: balance(16, 11, 36, 12), home: balance(8, 6), away: balance(8, 5) }),
    fila(2, 3, 31, { all: { ...balance(16, 10, 24, 16), draw: 1, lose: 5 }, home: balance(8, 7), away: balance(8, 3) }),
  ];

  it("usa las medias globales, el campo correcto y las distancias al líder y al rival", () => {
    expect(previa(filas)).toEqual([
      "La diferencia entre ambos es de 2 puntos. Barcelona está a 4 puntos del liderato y Girona, a 6.",
      "Barcelona marca 2,25 goles por partido y encaja 0,75 de media. En casa, suma 6 victorias en 8 partidos. Girona promedia 1,5 goles a favor y 1 en contra por partido. A domicilio, ha ganado 3 de sus 8 partidos.",
    ]);
    expect(previa(filas, 43)).toEqual(previa(filas, 43));
    expect(previa(filas, 43)[0]).toContain("Barcelona tiene 2 puntos de ventaja sobre Girona.");
    expect(previa(filas, 43)[1]).toContain("A domicilio, suma 3 victorias en 8 partidos.");
  });

  it("empate a puntos, también con el líder", () => {
    expect(previa([fila(1, 2, 30), fila(2, 3, 30), fila(3, 1, 30)])[0]).toBe("Los dos llegan con 30 puntos. Ambos igualan al líder en puntos.");
    expect(previa([fila(1, 2, 29), fila(2, 3, 29), fila(3, 1, 30)])[0]).toContain("Ambos están a 1 punto del liderato.");
    expect(previa([fila(1, 2, 30), fila(2, 4, 29), fila(3, 1, 30)])[0]).toContain("Barcelona está empatado a puntos con el líder.");
  });

  it("mide el margen por ambos lados del corte explícito de descenso", () => {
    const corte = [fila(4, 17, 15), fila(5, 18, 14, { description: "Relegation - Segunda" })];
    expect(previa([fila(1, 16, 16), ...corte, fila(2, 19, 12, { description: "Relegation" })])[0]).toBe(
      "La diferencia entre ambos es de 4 puntos. Barcelona tiene 2 puntos de margen sobre el descenso. Girona está a 3 puntos del último equipo fuera del descenso.",
    );
    expect(previa([fila(1, 17, 14), fila(2, 18, 14, { description: "Relegation" })])[0]).toContain("igualado a puntos");
    expect(previa([fila(1, 17, 15), fila(2, 18, 14)])[0]).toBe("La diferencia entre ambos es de 1 punto.");
  });

  it("sin tabla en copa solo conserva la racha", () => {
    expect(textoPrevia({ ...base, formaLocal: { puesto: 1, dg: 5, racha: ["V", "V", "V"] } }))
      .toEqual(["Barcelona encadena 3 victorias seguidas."]);
  });

  it("sin fila rival conserva los datos propios, incluido el singular", () => {
    expect(previa([fila(1, 1, 3, { all: balance(1, 1, 1, 0), home: balance(1, 1) })])).toEqual([
      "Barcelona marca 1 gol por partido y encaja 0 de media. En casa, suma 1 victoria en 1 partido.",
    ]);
    expect(previa([fila(3, 1, 12)])).toEqual([]);
  });

  it("sin partidos ni desgloses no inventa medias, victorias ni empates", () => {
    expect(previa([fila(1, 1, 0, { all: balance(0, 0), home: balance(0, 0) }), fila(2, 2, 0, { all: balance(0, 0) })])).toEqual([]);
  });

  it("no compara grupos distintos", () => {
    expect(previa([fila(1, 1, 10, { group: "A" }), fila(2, 2, 9, { group: "B" })])).toHaveLength(1);
  });
});
