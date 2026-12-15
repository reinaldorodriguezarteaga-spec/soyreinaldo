import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { admiteMetrica, eventoDe, eventos, medir, eventoVital, resumenWeb } from "../metricas";

describe("Métricas anónimas", () => {
  it("comparte la lista cerrada con la función SQL", () => {
    const sql = readFileSync("supabase/migrations/130-metricas-y-reservas.sql", "utf8");
    const lista = sql.match(/p_evento not in \(([^)]+)\)/)?.[1];
    expect(lista?.match(/[a-z_]+/g)).toEqual(eventos);
    for (const evento of eventos) expect(eventoDe({ evento })).toBe(evento);
  });

  it("descarta eventos desconocidos y campos adicionales", () => {
    for (const body of [null, {}, "clave_leida", { evento: ["clave_leida"] },
      { evento: "CLAVE_LEIDA" }, { evento: "clave_leida", usuario: "prueba" }]) {
      expect(eventoDe(body)).toBeUndefined();
    }
  });

  it("limita cada huella y acota la memoria sin expulsar las activas", () => {
    expect(admiteMetrica(59, 10000)).toBe(true);
    expect(admiteMetrica(60, 1)).toBe(false);
    expect(admiteMetrica(0, 10000)).toBe(false);
    expect(admiteMetrica(0, 9999)).toBe(true);
  });

  it("solo envía el evento y tolera errores del navegador", async () => {
    const sendBeacon = vi.fn().mockReturnValueOnce(true).mockImplementation(() => { throw Error(); });
    vi.stubGlobal("navigator", { sendBeacon });
    try {
      medir("continuar_clic");
      const [url, blob] = sendBeacon.mock.calls[0];
      expect(url).toBe("/api/metrica");
      expect(JSON.parse(await blob.text())).toEqual({ evento: "continuar_clic" });
      expect(() => medir("continuar_clic")).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Velocidad real y uso semanal", () => {
  it.each([["LCP", 2500, 4000], ["INP", 200, 500], ["CLS", 0.1, 0.25]] as const)(
    "%s incluye ambos límites y solo se envía una vez en la muestra", (nombre, bueno, medio) => {
      const clasificar = (n: number) => eventoVital(nombre, n, 0.199, new Set());
      expect(clasificar(bueno)).toBe(nombre.toLowerCase() + "_bueno");
      expect(clasificar(medio)).toBe(nombre.toLowerCase() + "_mejorable");
      expect(clasificar(medio + 0.001)).toBe(nombre.toLowerCase() + "_malo");
      expect(eventoVital(nombre, bueno, 0.2, new Set())).toBeUndefined();
      expect(eventoVital(nombre, medio, 0, new Set([nombre]))).toBeUndefined();
    });
  it("omite otras métricas y no inventa porcentajes sin datos", () => {
    expect(eventoVital("FCP", 1, 0, new Set())).toBeUndefined();
    const vacio = resumenWeb([], "2026-12-15");
    expect(vacio.filas).toEqual([]);
    expect(vacio.velocidad.every(v => v.porcentaje === null)).toBe(true);
  });
  it("rellena huecos y compara semanas completas incluyendo hoy", () => {
    const { filas, velocidad, dias } = resumenWeb([
      { dia: "2026-12-01", evento: "lcp_bueno", n: 90 },
      { dia: "2026-12-02", evento: "lcp_bueno", n: 2 },
      { dia: "2026-12-08", evento: "lcp_bueno", n: 4 },
      { dia: "2026-12-09", evento: "lcp_bueno", n: 2 },
      { dia: "2026-12-15", evento: "lcp_bueno", n: 1 },
      { dia: "2026-12-15", evento: "lcp_malo", n: 1 },
    ], "2026-12-15");
    expect(dias[0]).toBe("2026-11-18");
    expect(filas[0]).toMatchObject({ actual: 3, anterior: 6, cambio: -50 });
    expect(filas[0].serie.slice(-7)).toEqual([2, 0, 0, 0, 0, 0, 1]);
    expect(filas[1].cambio).toBeNull();
    expect(velocidad[0]).toEqual({ vital: "lcp", total: 4, porcentaje: 75 });
  });
});
