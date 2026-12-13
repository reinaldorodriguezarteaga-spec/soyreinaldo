import { describe, expect, it } from "vitest";
import { compararConReinaldo } from "../notas-aficion";

const jugadores = [
  { id: 1, nombre: "Pedri" },
  { id: 2, nombre: "Raphinha" },
  { id: 3, nombre: "Lamine Yamal" },
  { id: 4, nombre: "Koundé" },
];

describe("compararConReinaldo", () => {
  it("cuenta coincidencias de medio punto y la mayor diferencia (más de 1 punto)", () => {
    const r = compararConReinaldo(
      jugadores,
      { 1: { media: 8.2 }, 2: { media: 8.4 }, 3: { media: 7 }, 4: { media: 6 } },
      { 1: 8, 2: 6, 3: 7.5 },
    );
    expect(r.comunes).toBe(3);
    expect(r.coinciden).toBe(2);
    expect(r.mayor).toEqual({ nombre: "Raphinha", reinaldo: 6, aficion: 8.4 });
  });

  it("sin diferencias de más de un punto no hay «mayor»", () => {
    const r = compararConReinaldo(jugadores, { 1: { media: 7 } }, { 1: 8 });
    expect(r).toEqual({ comunes: 1, coinciden: 0, mayor: null });
  });
});
