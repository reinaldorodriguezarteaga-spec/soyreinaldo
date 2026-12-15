import { describe, expect, it } from "vitest";
import { esAsesoriaPagada, tipoDeCompra } from "../compra";

const asesoria = {
  mode: "payment",
  payment_status: "paid",
  metadata: { type: "asesoria_1on1" },
  line_items: { data: [{ price: { id: "price_ase" } }] },
};

describe("esAsesoriaPagada", () => {
  it("acepta la asesoría cobrada con su precio", () => {
    expect(esAsesoriaPagada(asesoria, "price_ase")).toBe(true);
  });
  it("rechaza una donación pagada (el agujero del 15-dic)", () => {
    expect(esAsesoriaPagada({ ...asesoria, metadata: { type: "donacion" } }, "price_ase")).toBe(false);
    expect(esAsesoriaPagada({ ...asesoria, metadata: {} }, "price_ase")).toBe(false);
  });
  it("rechaza otro precio, pago pendiente o sin precio configurado", () => {
    expect(esAsesoriaPagada({ ...asesoria, line_items: { data: [{ price: { id: "price_otro" } }] } }, "price_ase")).toBe(false);
    expect(esAsesoriaPagada({ ...asesoria, payment_status: "unpaid" }, "price_ase")).toBe(false);
    expect(esAsesoriaPagada(asesoria, undefined)).toBe(false);
  });
});

describe("tipoDeCompra", () => {
  it("clasifica asesoría, donación (también las antiguas sin tipo) y desconocido", () => {
    expect(tipoDeCompra(asesoria)).toBe("asesoria");
    expect(tipoDeCompra({ metadata: { type: "donacion" } })).toBe("donacion");
    expect(tipoDeCompra({ metadata: {} })).toBe("donacion");
    expect(tipoDeCompra({ metadata: { type: "otra_cosa" } })).toBeNull();
  });
});
