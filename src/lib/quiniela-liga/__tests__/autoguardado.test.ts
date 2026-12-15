import { expect, it } from "vitest";
import { necesitaGuardar, trasGuardar } from "../autoguardado";

it("guarda el segundo dígito o un cambio del visitante durante la petición", () => {
  const enviado = { home: "1", away: "1" };
  expect(necesitaGuardar({ home: "10", away: "1" }, enviado)).toBe(true);
  expect(necesitaGuardar({ home: "1", away: "0" }, enviado)).toBe(true);
  expect(necesitaGuardar({ ...enviado }, enviado)).toBe(false);
  expect(necesitaGuardar({ home: "", away: "1" }, enviado)).toBe(false);
  expect(necesitaGuardar({ home: "1", away: "" }, enviado)).toBe(false);
});

it("solo confirma el marcador vigente y respeta el bloqueo aunque haya cambios", () => {
  const enviado = { home: "1", away: "1" };
  const actual = { home: "10", away: "1" };
  expect(trasGuardar(actual, enviado, "ok")).toBe("repetir");
  expect(trasGuardar(actual, enviado, "error")).toBe("repetir");
  expect(trasGuardar(actual, enviado, "locked")).toBe("locked");
  expect(trasGuardar(actual, actual, "error")).toBe("error");
  expect(trasGuardar(actual, actual, "ok")).toBe("saved");
  expect(trasGuardar({ home: "", away: "1" }, enviado, "ok")).toBe("idle");
});
