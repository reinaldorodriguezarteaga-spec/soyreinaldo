import { describe, expect, it } from "vitest";
import { evaluarSalud } from "../salud";

describe("evaluarSalud", () => {
  it("todo al día", () => {
    expect(evaluarSalud({ db: true, latidoS: 20, cacheMin: 8 })).toEqual({ ok: true, db: "ok", directo: "ok", cache: "ok" });
  });
  it("directo parado", () => {
    const r = evaluarSalud({ db: true, latidoS: 600, cacheMin: 8 });
    expect(r.ok).toBe(false);
    expect(r.directo).toBe("parado");
  });
  it("caché vieja", () => {
    expect(evaluarSalud({ db: true, latidoS: 10, cacheMin: 90 }).cache).toBe("vieja");
  });
  it("sin dato no cuenta como al día", () => {
    const r = evaluarSalud({ db: true, latidoS: null, cacheMin: null });
    expect(r).toMatchObject({ ok: false, directo: "desconocido", cache: "desconocido" });
  });
  it("sin BD", () => {
    expect(evaluarSalud({ db: false, latidoS: 5, cacheMin: 5 }).ok).toBe(false);
  });
});
