import { describe, expect, it } from "vitest";
import { figuraDelPartido } from "../figura-del-partido";

function equipo(name: string, rating: number | null, minutes: number | null, goals: number) {
  return {
    team: { id: name === "Local" ? 1 : 2, name, logo: "" },
    players: [{ id: name === "Local" ? 3 : 4, name: "Jugador", rating, minutes, goals }],
  };
}

describe("figuraDelPartido", () => {
  it("omite la figura sin jugadores o sin notas", () => {
    expect(figuraDelPartido([])).toBeNull();
    expect(figuraDelPartido([equipo("Local", null, 90, 2)])).toBeNull();
  });

  it.each([
    [8, 15, 0],
    [7, 90, 0],
    [7, 60, 2],
  ] as const)("elige al visitante por %s puntos, %s minutos y %s goles", (nota, minutos, goles) => {
    const local = equipo("Local", 7, 60, 1);
    const visitante = equipo("Visitante", nota, minutos, goles);
    expect(figuraDelPartido([local, visitante])).toMatchObject({
      team: visitante.team, id: visitante.players[0].id, rating: nota,
    });
  });
});
