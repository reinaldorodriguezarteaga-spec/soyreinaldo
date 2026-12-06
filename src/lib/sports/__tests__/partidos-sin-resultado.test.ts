import { describe, expect, it } from "vitest";
import {
  FILTRO_SIN_RESULTADO,
  faltaMarcador,
} from "../partidos-sin-resultado";

const limite = new Date("2026-12-05T12:00:00Z");
const hace = "2026-10-10T19:00:00Z";

describe("faltaMarcador (vigilante)", () => {
  it("el Rayo–Athletic interrumpido (1570410, INT, 0-0) ya no es un problema", () => {
    expect(faltaMarcador({ status: "INT", finished: false, kickoff_at: hace }, limite)).toBe(false);
  });

  it.each(["TBD", "PST", "SUSP", "ABD", "CANC", "AWD", "WO"])(
    "tampoco avisa de un partido en %s",
    (status) => {
      expect(faltaMarcador({ status, finished: false, kickoff_at: hace }, limite)).toBe(false);
    },
  );

  it("un partido en FT sin cerrar sí sigue avisando", () => {
    expect(faltaMarcador({ status: "FT", finished: false, kickoff_at: hace }, limite)).toBe(true);
  });

  it("si el interrumpido se reanuda y la ingesta le cambia el estado, vuelve a vigilarse", () => {
    expect(faltaMarcador({ status: "2H", finished: false, kickoff_at: hace }, limite)).toBe(true);
    expect(faltaMarcador({ status: "FT", finished: true, kickoff_at: hace }, limite)).toBe(false);
  });

  it("no avisa de partidos que aún no pasaron el margen", () => {
    expect(
      faltaMarcador({ status: "NS", finished: false, kickoff_at: "2026-12-05T13:00:00Z" }, limite),
    ).toBe(false);
  });

  it("el filtro de la consulta lleva todos los estados", () => {
    expect(FILTRO_SIN_RESULTADO).toBe("(TBD,PST,SUSP,INT,ABD,CANC,AWD,WO)");
  });
});
