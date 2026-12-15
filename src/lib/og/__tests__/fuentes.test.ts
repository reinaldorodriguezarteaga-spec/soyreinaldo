import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("node:fs/promises");
  vi.resetModules();
});

it("comparte una carga de los tres pesos entre solicitudes", async () => {
  const { fuentes } = await import("../fuentes");
  const carga = fuentes();
  expect(fuentes()).toBe(carga);
  expect((await carga).map(f => [f.name, f.weight])).toEqual([
    ["Archivo", 400], ["Archivo", 700], ["Saira Condensed", 800],
  ]);
});

it("deja que Next elija su fuente si falla la lectura", async () => {
  vi.doMock("node:fs/promises", () => ({ readFile: vi.fn().mockRejectedValue(new Error("Sin archivo")) }));
  const { fuentes, fuentesOG } = await import("../fuentes");
  expect(await fuentes()).toEqual([]);
  expect(await fuentesOG()).toBeUndefined();
});
