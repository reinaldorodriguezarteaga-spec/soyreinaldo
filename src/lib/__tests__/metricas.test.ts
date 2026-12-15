import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { admiteMetrica, eventoDe, eventos, medir } from "../metricas";

describe("Métricas anónimas", () => {
  it("comparte la lista cerrada con la función SQL", () => {
    const sql = readFileSync("supabase/migrations/128-metricas-diarias.sql", "utf8");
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
