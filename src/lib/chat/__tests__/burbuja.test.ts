import { expect, it } from "vitest";
import { ocultarBurbuja, ocultarCapasFijas } from "../burbuja";

it("oculta la burbuja en la quiniela y respeta los límites de ruta", () => {
  expect(ocultarBurbuja("/adivina")).toBe(true);
  expect(ocultarBurbuja("/adivina/ranking")).toBe(true);
  expect(ocultarBurbuja("/pregunta")).toBe(true);
  expect(ocultarBurbuja("/adivinanza")).toBe(false);
  expect(ocultarBurbuja("/")).toBe(false);
});

it.each(["/login", "/signup", "/recuperar", "/nueva-contrasena", "/auth/reenviar", "/asesorias", "/asesorias/agendar", "/contacto"])(
  "retira barra y chat en %s", (ruta) => {
    expect(ocultarCapasFijas(ruta)).toBe(true);
    expect(ocultarBurbuja(ruta)).toBe(true);
  },
);

it.each(["/", "/juegos", "/liga/laliga", "/adivina", "/contactos"])(
  "conserva la navegación en %s", (ruta) => expect(ocultarCapasFijas(ruta)).toBe(false),
);
