import { expect, it } from "vitest";
import { inicioClave, textoClave } from "../clave-partido";

it("valida la longitud real de la clave tras limpiar los extremos", () => {
  expect(textoClave(null)).toBeNull();
  expect(textoClave("   " + "a".repeat(19))).toBeNull();
  expect(textoClave("a".repeat(18) + "⚽🌟 ")).toBe("a".repeat(18) + "⚽🌟");
  expect(textoClave("a".repeat(600))).toHaveLength(600);
  expect(textoClave("a".repeat(601))).toBeNull();
});

it("resume en una línea sin cortar caracteres ni añadir texto a una clave corta", () => {
  expect(inicioClave("Dos\n líneas")).toBe("Dos líneas");
  expect(inicioClave("a".repeat(88) + "🌟 fin")).toBe("a".repeat(88) + "🌟…");
});
