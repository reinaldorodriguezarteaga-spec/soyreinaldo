import { describe, expect, it } from "vitest";
import { cuantosMostrar, urlConParametro } from "../url-estado";

describe("urlConParametro", () => {
  it("pone, cambia y quita un parámetro conservando los demás", () => {
    const base = "https://x.com/liga/laliga/equipo/529?temporada=2026#t";
    expect(urlConParametro(base, "tab", "finalizados")).toBe("/liga/laliga/equipo/529?temporada=2026&tab=finalizados#t");
    expect(urlConParametro("https://x.com/liga/laliga/equipo/529?temporada=2026&tab=jugadores#t", "tab", null)).toBe("/liga/laliga/equipo/529?temporada=2026#t");
  });
});

describe("cuantosMostrar", () => {
  it("10 por defecto, múltiplos de 10 y nunca más del total (salvo el primer bloque)", () => {
    expect(cuantosMostrar(null, 38)).toBe(10);
    expect(cuantosMostrar("20", 38)).toBe(20);
    expect(cuantosMostrar("25", 38)).toBe(30);
    expect(cuantosMostrar("90", 38)).toBe(38);
    expect(cuantosMostrar("abc", 4)).toBe(4);
  });
});
