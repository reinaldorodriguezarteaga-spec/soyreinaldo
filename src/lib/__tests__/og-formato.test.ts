import { describe, expect, it } from "vitest";
import { formatoImagen, relleno } from "../og-formato";
import { TIPOS_AVISO } from "../push/tipos";

describe("formatoImagen", () => {
  it("por defecto es post de Instagram", () => {
    const f = formatoImagen(new URLSearchParams(""));
    expect([f.width, f.height]).toEqual([1080, 1350]);
    expect(relleno(f, 56, 60)).toBe("56px 60px 56px");
  });

  it("con formato=historia es vertical y deja libres las zonas de la story", () => {
    const f = formatoImagen(new URLSearchParams("j=x&formato=historia"));
    expect([f.width, f.height]).toEqual([1080, 1920]);
    expect(relleno(f, 56, 60)).toBe("306px 60px 376px");
  });
});

describe("TIPOS_AVISO", () => {
  it("no habla de quiniela ni de apuestas (se ve dentro de la app)", () => {
    for (const t of TIPOS_AVISO) expect(`${t.grupo} ${t.texto}`).not.toMatch(/quiniela|apuesta|dinero/i);
  });
});
