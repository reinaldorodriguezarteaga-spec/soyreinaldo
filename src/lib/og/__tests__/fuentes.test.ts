import { afterEach, expect, it, vi } from "vitest";
import { extraerUrlTTF } from "../fuentes";

const url = "https://fonts.gstatic.com/s/archivo/v1/regular.ttf";

it("extrae solo el recurso TrueType, con o sin comillas", () => {
  expect(extraerUrlTTF(`src: url(a.woff2) format('woff2'), url(${url}) format('truetype');`)).toBe(url);
  expect(extraerUrlTTF(`src: url( "${url}" )\n format("truetype")`)).toBe(url);
  expect(extraerUrlTTF(`url(${url}) format('woff2')`)).toBeNull();
  expect(extraerUrlTTF("")).toBeNull();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("comparte una carga de los tres pesos entre solicitudes", async () => {
  const { fuentes } = await import("../fuentes");
  const pedir = vi.fn(async (ruta: string) => new Response(
    ruta === url ? new Uint8Array([0, 1, 0, 0]) : `url(${url}) format('truetype')`,
  ));
  vi.stubGlobal("fetch", pedir);
  const carga = fuentes();
  expect(fuentes()).toBe(carga);
  expect((await carga).map(f => [f.name, f.weight])).toEqual([
    ["Archivo", 400], ["Archivo", 700], ["Saira Condensed", 800],
  ]);
  expect(pedir).toHaveBeenCalledTimes(6);
});

it("deja que Next elija su fuente si falla la red", async () => {
  const { fuentes, fuentesOG } = await import("../fuentes");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sin conexión")));
  expect(await fuentes()).toEqual([]);
  expect(await fuentesOG()).toBeUndefined();
});
