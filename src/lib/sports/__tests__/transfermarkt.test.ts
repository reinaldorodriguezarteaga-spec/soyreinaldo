import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { esCesionOLibre, formatoImporte, importeDeApi } from "../importes";
import { aplicarImportes, elegirCandidato, palabrasDeNombre } from "../transfermarkt";
import type { PlayerTransfer } from "../api-football";

const traspaso = (date: string, type: string | null): PlayerTransfer => ({
  date,
  type,
  teamIn: { name: "Barcelona", logo: "" },
  teamOut: { name: "Leeds", logo: "" },
});

const raphinha = {
  id: 411295,
  nombre: "Raphinha",
  traspasos: [
    { fecha: "2016-02-01", importe: 600_000 },
    { fecha: "2019-09-02", importe: 21_000_000 },
    { fecha: "2022-07-13", importe: 58_000_000 },
  ],
};

describe("importes", () => {
  it("lee los de API-Football", () => {
    expect(importeDeApi("€ 58M")).toBe(58_000_000);
    expect(importeDeApi("€ 18.5M")).toBe(18_500_000);
    expect(importeDeApi("€ 80K")).toBe(80_000);
    expect(importeDeApi("N/A")).toBeNull();
    expect(importeDeApi("Transfer")).toBeNull();
    expect(importeDeApi(null)).toBeNull();
  });

  it("los escribe en español", () => {
    expect(formatoImporte(58_000_000)).toBe("58 M€");
    expect(formatoImporte(18_600_000)).toBe("18,6 M€");
    expect(formatoImporte(600_000)).toBe("600 mil €");
  });

  it("cesiones y libres no llevan precio", () => {
    expect(esCesionOLibre("Loan")).toBe(true);
    expect(esCesionOLibre("Back from Loan")).toBe(true);
    expect(esCesionOLibre("Free agent")).toBe(true);
    expect(esCesionOLibre("N/A")).toBe(false);
    expect(esCesionOLibre("€ 58M")).toBe(false);
  });
});

describe("casar con Transfermarkt", () => {
  it("palabras del nombre sin tildes ni iniciales", () => {
    expect(palabrasDeNombre("R. Lewandowski")).toEqual(["lewandowski"]);
    expect(palabrasDeNombre("Iñaki Peña")).toEqual(["inaki", "pena"]);
  });

  it("elige al nacido ese día que comparte nombre", () => {
    const otro = { id: 1, nombre: "Otro Jugador", traspasos: [] };
    expect(elegirCandidato("Raphinha", [otro, raphinha], [])).toBe(raphinha);
  });

  it("si dos comparten nombre y fecha, no elige a ninguno", () => {
    const gemelo = { ...raphinha, id: 2 };
    expect(elegirCandidato("Raphinha", [raphinha, gemelo], [])).toBeNull();
  });

  it("nombre distinto: vale si es el único nacido ese día y un traspaso coincide en fechas", () => {
    expect(elegirCandidato("Raphael Dias", [raphinha], [traspaso("2022-07-15", "N/A")])).toBe(raphinha);
    expect(elegirCandidato("Raphael Dias", [raphinha], [traspaso("2010-07-15", "N/A")])).toBeNull();
  });

  it("pone el precio a los traspasos por fecha y respeta cesiones", () => {
    const r = aplicarImportes(
      [
        traspaso("2022-07-15", "€ 58M"),
        traspaso("2019-09-02", "€ 18.9M"),
        traspaso("2016-02-02", "N/A"),
        traspaso("2022-07-20", "Loan"),
        traspaso("2012-01-01", "N/A"),
      ],
      raphinha,
    );
    expect(r.map((t) => t.importe ?? null)).toEqual([58_000_000, 21_000_000, 600_000, null, null]);
  });
});
