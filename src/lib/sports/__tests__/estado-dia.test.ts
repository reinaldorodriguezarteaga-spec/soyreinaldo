import { expect, it } from "vitest";
import { estadoDia } from "../estado-dia";

it("distingue el fallo, el reintento y el resultado tras filtrar", () => {
  expect(estadoDia(false, true, 0)).toBe("error");
  expect(estadoDia(false, false, 0)).toBe("cargando");
  expect(estadoDia(true, false, 0)).toBe("vacio");
  expect(estadoDia(true, false, 1)).toBe("datos");
});
