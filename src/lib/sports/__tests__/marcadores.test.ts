import { expect, it } from "vitest";
import { agruparCompeticion, detectarGoles, estadoPartido, falta, partidoDestacado, tituloDestacado, tuPartido } from "../marcadores";
import { LALIGA } from "../competitions";
import type { FixtureStatusShort } from "../api-football";
import type { CalendarFixture } from "../widget-data";

const hoy = "2026-12-15";
function partido(id: number, short: FixtureStatusShort = "NS", elapsed: number | null = null): CalendarFixture {
  const equipo = { name: "", logo: "", winner: null };
  return {
    fixture: { id, date: hoy + "T20:00Z", status: { short, elapsed, long: "" }, venue: { name: null, city: null } },
    league: { id: LALIGA.leagueId, name: "", logo: "logo", round: "" },
    teams: { home: { ...equipo, id }, away: { ...equipo, id: id + 1 } },
    goals: { home: 0, away: 0 }, ev: null, competitionLabel: "Liga", linkSlug: LALIGA.slug,
  };
}

it("agrupa por id en orden de aparición y un amistoso no hereda el enlace de su equipo", () => {
  const amistoso = partido(3);
  amistoso.league.id = -1;
  amistoso.competitionLabel = "Amistoso";
  const a = partido(1), b = partido(2);
  expect(agruparCompeticion([a, amistoso, b])).toMatchObject([
    { nombre: LALIGA.name, logo: "logo", slug: LALIGA.slug, fixtures: [a, b] },
    { nombre: "Amistoso", slug: undefined, fixtures: [amistoso] },
  ]);
});

it("prioriza el orden de favoritos incluso de visitante o al terminar y solo usa el Barça de hoy", () => {
  const barca = partido(529, "2H"), final = partido(7, "FT"), proximo = partido(10);
  const lista = [barca, final, proximo];
  expect(tuPartido(lista, { equipos: [8, 529] }, hoy)).toBe(final);
  expect(tuPartido(lista, { equipos: [10, 8] }, hoy)).toBe(proximo);
  expect(tuPartido(lista, { equipos: [100] }, hoy)).toBe(barca);
  expect(tuPartido(lista, { equipos: [] }, hoy)).toBe(barca);
  barca.fixture.date = hoy + "T23:10Z";
  expect(tuPartido(lista, { equipos: [] }, hoy)).toBeUndefined();
  expect(tuPartido([partido(529, "PST")], { equipos: [] }, hoy)).toBeUndefined();
});

it("compara por partido y lado sin celebrar la primera carga, repeticiones ni correcciones a la baja", () => {
  const a = partido(1, "2H"), b = partido(2, "2H");
  const dos = { ...a, goals: { home: 0, away: 2 } };
  const ambos = { ...b, goals: { home: 1, away: 1 } };
  expect(detectarGoles([], [dos]).size).toBe(0);
  expect(detectarGoles([a, b], [ambos, dos])).toEqual(new Map([[1, ["away"]], [2, ["home", "away"]]]));
  expect(detectarGoles([dos, ambos], [a, ambos]).size).toBe(0);
});

it("usa la hora de Madrid y el tiempo restante redondeado al minuto", () => {
  expect(estadoPartido(partido(1)).texto).toBe("21:00");
  expect(falta(292 * 60000 - 1)).toBe("4 h 52 min");
});

it.each([
  ["2H", 67, "67′", 67 / 90], ["HT", null, "Desc.", 0.5], ["2H", 96, "96′", 1],
  ["ET", 105, "105′", 105 / 120], ["BT", 105, "Desc.", 105 / 120],
  ["P", 120, "Pen.", 1], ["PEN", 120, "Fin", 0], ["FT", 90, "Fin", 0],
] as const)("estado y progreso de %s en el minuto %s", (short, elapsed, texto, progreso) => {
  expect(estadoPartido(partido(1, short, elapsed))).toMatchObject({ texto, progreso });
});

it("Mi equipo va antes que cualquier favorito, y cada caso lleva su título", () => {
  const athletic = partido(531, "1H"), barca = partido(529), psg = partido(85);
  const seguidos = { equipos: [85, 531, 529], miEquipo: 529 };
  expect(partidoDestacado([athletic, psg, barca], seguidos)).toBe(barca);
  // Sin partido de mi equipo: por orden de estrella, no por orden de lista.
  expect(partidoDestacado([athletic, psg], seguidos)).toBe(psg);
  expect(partidoDestacado([partido(529, "PST"), athletic], seguidos)).toBe(athletic);
  expect(tituloDestacado(barca, seguidos)).toBe("★ Tu equipo");
  expect(tituloDestacado(athletic, seguidos)).toBe("★ Tu favorito");
  expect(tituloDestacado(barca, { equipos: [] })).toBe("Partido del día");
});
