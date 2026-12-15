import { expect, it } from "vitest";
import { ocultarBurbuja } from "../burbuja";

it("oculta la burbuja en la quiniela y respeta los límites de ruta", () => {
  expect(ocultarBurbuja("/adivina")).toBe(true);
  expect(ocultarBurbuja("/adivina/ranking")).toBe(true);
  expect(ocultarBurbuja("/pregunta")).toBe(true);
  expect(ocultarBurbuja("/adivinanza")).toBe(false);
  expect(ocultarBurbuja("/")).toBe(false);
});
