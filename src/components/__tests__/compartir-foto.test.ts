import { describe, expect, it } from "vitest";
import { aNombreDeArchivo } from "../CompartirFoto";

describe("aNombreDeArchivo", () => {
  it("quita tildes y signos sin romper las palabras", () => {
    expect(aNombreDeArchivo("Atlético de Madrid Champions League · Temporada 2026-27")).toBe(
      "atletico-de-madrid-champions-league-temporada-2026-27",
    );
    expect(aNombreDeArchivo("Lamine Yamal · Todas las competiciones")).toBe("lamine-yamal-todas-las-competiciones");
  });
  it("nunca vacío", () => {
    expect(aNombreDeArchivo("· ·")).toBe("foto");
  });
});
