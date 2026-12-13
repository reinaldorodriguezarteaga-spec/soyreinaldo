import { describe, expect, it } from "vitest";
import { insigniasJuegos, insigniasNuevas, mejorRacha, type FilaJuego } from "../insignias";
import { JUEGOS_DIARIOS } from "../reto-del-dia";

const fila = (dia: number, juego = "equipo", nivel = "medio"): FilaJuego => ({ juego, dia, nivel });
const de = (filas: FilaJuego[], ganados = 0) => Object.fromEntries(insigniasJuegos(filas, ganados).map((i) => [i.clave, i]));

describe("mejorRacha", () => {
  it("cuenta la racha más larga, con días repetidos y huecos", () => {
    expect(mejorRacha([])).toBe(0);
    expect(mejorRacha([5])).toBe(1);
    expect(mejorRacha([1, 2, 2, 3, 7, 8])).toBe(3);
    expect(mejorRacha([10, 9, 8, 1])).toBe(3);
  });
});

describe("insigniasJuegos", () => {
  it("sin partidas no hay ninguna, pero todas salen con su progreso", () => {
    const todas = insigniasJuegos([]);
    expect(todas).toHaveLength(6);
    expect(todas.every((i) => !i.conseguida && i.actual === 0)).toBe(true);
  });

  it("racha de 7 días da la de la semana, no la del mes", () => {
    const i = de(Array.from({ length: 7 }, (_, k) => fila(20 + k)));
    expect(i.semana.conseguida).toBe(true);
    expect(i.mes.conseguida).toBe(false);
    expect(i.mes.actual).toBe(7);
  });

  it("Todoterreno pide un reto de cada juego", () => {
    const juegos = JUEGOS_DIARIOS.map((j) => j.juego);
    expect(de(juegos.slice(1).map((j, k) => fila(k + 1, j))).todoterreno.conseguida).toBe(false);
    expect(de(juegos.map((j, k) => fila(k + 1, j))).todoterreno.conseguida).toBe(true);
  });

  it("Sin miedo cuenta solo el nivel difícil y el progreso no pasa del objetivo", () => {
    const filas = [...Array.from({ length: 12 }, (_, k) => fila(k + 1, "equipo", "dificil")), fila(30, "top10", "facil")];
    const i = de(filas);
    expect(i.valiente.conseguida).toBe(true);
    expect(i.valiente.actual).toBe(10);
    expect(i.veterano.actual).toBe(13);
  });

  it("el mejor del día lleva las veces", () => {
    expect(de([fila(1)], 0).mejor.conseguida).toBe(false);
    const i = de([fila(1)], 3);
    expect(i.mejor.conseguida).toBe(true);
    expect(i.mejor.veces).toBe(3);
  });
});

describe("insigniasNuevas", () => {
  it("da solo las que se acaban de conseguir", () => {
    const seis = Array.from({ length: 6 }, (_, k) => fila(k + 1));
    const nuevas = insigniasNuevas(insigniasJuegos(seis), insigniasJuegos([...seis, fila(7)]));
    expect(nuevas.map((n) => n.clave)).toEqual(["semana"]);
    expect(insigniasNuevas(insigniasJuegos([...seis, fila(7)]), insigniasJuegos([...seis, fila(7), fila(8)]))).toEqual([]);
  });
});
