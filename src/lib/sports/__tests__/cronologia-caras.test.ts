import { expect, it, vi } from "vitest";
import { getFixtureTimeline } from "../api-football";

vi.mock("../directo", () => ({
  eventosDirecto: async () => {
    const evento = {
      time: { elapsed: 60 }, team: { id: 1 }, detail: "",
      player: { id: 2, name: "Sale" }, assist: { id: 3, name: "Entra" },
    };
    return [
      { ...evento, type: "Goal" },
      { ...evento, type: "Card" },
      { ...evento, type: "subst" },
      { ...evento, type: "subst", assist: { id: null, name: "Sin id" } },
    ];
  },
}));

it("conserva el id del protagonista y nunca usa el del sustituido para la foto", async () => {
  expect(await getFixtureTimeline(1)).toMatchObject([
    { kind: "goal", playerId: 2 },
    { kind: "yellow", playerId: 2 },
    { kind: "sub", playerId: 3, player: "Entra", detail: "Sale" },
    { kind: "sub", playerId: null },
  ]);
});
