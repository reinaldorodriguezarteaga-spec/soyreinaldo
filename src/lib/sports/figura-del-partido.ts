import type { PlayerRating, TeamPlayers } from "./api-football";

type Equipo = {
  team: TeamPlayers["team"];
  players: Pick<PlayerRating, "id" | "name" | "rating" | "minutes" | "goals">[];
};

/** Mantiene el orden del proveedor si también empatan a minutos y goles. */
export function figuraDelPartido(equipos: Equipo[]) {
  const candidatos = equipos.flatMap(({ team, players }) =>
    players.flatMap(({ id, name, rating, minutes, goals }) =>
      rating == null ? [] : [{ id, name, rating, minutes: minutes ?? 0, goals, team }],
    ),
  );
  return candidatos.sort((a, b) =>
    b.rating - a.rating || b.minutes - a.minutes || b.goals - a.goals,
  )[0] ?? null;
}
