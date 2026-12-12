import { describe, expect, it } from "vitest";
import { armarFicha, rondaEnEspanol, BARCA_ID, type FichaPartido } from "../datos";
import { componerCuerpo, seccionTabla } from "../componer";
import { revisarProsa } from "../revisar";
import { hechosClave } from "../redactar";
import type { Fixture, FixtureGoal, TeamPlayers } from "@/lib/sports/api-football";
import { CHAMPIONS_LEAGUE } from "@/lib/sports/competitions";

const CITY = 50;

const fx = {
  fixture: {
    id: 1,
    date: "2026-12-08T20:00:00+00:00",
    status: { long: "Match Finished", short: "FT", elapsed: 90 },
    venue: { name: "Spotify Camp Nou", city: "Barcelona" },
  },
  league: { id: 2, name: "UEFA Champions League", logo: "", round: "League Stage - 6" },
  teams: {
    home: { id: BARCA_ID, name: "Barcelona", logo: "", winner: true },
    away: { id: CITY, name: "Manchester City", logo: "", winner: false },
  },
  goals: { home: 2, away: 1 },
} as Fixture;

const goles: FixtureGoal[] = [
  { minute: 78, teamId: BARCA_ID, player: "Raphael Dias Belloli", detail: "Normal Goal", assist: "Daniel Olmo Carvajal", playerId: 10, assistId: 20 },
  { minute: 34, teamId: BARCA_ID, player: "Fermín López", detail: "Normal Goal", assist: null, playerId: 30 },
  { minute: 73, teamId: CITY, player: "Erling Haaland", detail: "Normal Goal", assist: null, playerId: 40 },
];

const jugador = (id: number, name: string, rating: number, minutes = 90, g = 0, a = 0) => ({
  id, name, photo: null, rating, position: "M", minutes, number: null, captain: false, goals: g, assists: a, stats: {} as never,
});
const jugadores: TeamPlayers[] = [
  {
    team: { id: BARCA_ID, name: "Barcelona", logo: "" },
    players: [
      jugador(30, "Fermín", 8.02, 84, 1),
      jugador(10, "Raphinha", 8.2, 90, 1),
      jugador(20, "Dani Olmo", 7.7, 89, 0, 1),
      jugador(50, "Suplente", 6.0, 0),
    ],
  },
  { team: { id: CITY, name: "Manchester City", logo: "" }, players: [jugador(40, "E. Haaland", 7.4)] },
];

const ficha = (): FichaPartido => armarFicha(fx, CHAMPIONS_LEAGUE, goles, [], [], jugadores, null);

describe("armarFicha", () => {
  it("ordena los goles y calcula el marcador de cada momento", () => {
    expect(ficha().goles.map((g) => `${g.minuto} ${g.marcador}`)).toEqual(["34 1-0", "73 1-1", "78 2-1"]);
  });

  it("usa el nombre por el que se conoce al jugador", () => {
    const g = ficha().goles.at(-1)!;
    expect(g.jugador).toBe("Raphinha");
    expect(g.asistencia).toBe("Dani Olmo");
  });

  it("sabe que no fue remontada", () => {
    const f = ficha();
    expect(f.resultadoBarca).toBe("victoria");
    expect(f.barcaFuePerdiendo).toBe(false);
    expect(f.barcaFueGanando).toBe(true);
    expect(hechosClave(f).join(" ")).toMatch(/NO fue una remontada/);
  });

  it("deja fuera a quien no jugó y ordena por nota", () => {
    expect(ficha().notasBarca.map((p) => p.jugador)).toEqual(["Raphinha", "Fermín", "Dani Olmo"]);
  });

  it("traduce las rondas", () => {
    expect(rondaEnEspanol("League Stage - 6")).toBe("Fase liga, jornada 6");
    expect(rondaEnEspanol("Regular Season - 16")).toBe("Jornada 16");
    expect(rondaEnEspanol("Round of 16")).toBe("Octavos de final");
  });
});

describe("seccionTabla", () => {
  it("líder: ventaja sobre el segundo", () => {
    const f = { ...ficha(), tabla: { competicion: "LaLiga", puesto: 1, puntos: 45, jugados: 16, lider: "Barcelona", puntosLider: 45, segundo: "Real Madrid", puntosSegundo: 37 } };
    expect(seccionTabla(f)).toContain("**8 puntos** sobre el **Real Madrid**");
  });
  it("no líder: distancia al primero", () => {
    const f = { ...ficha(), tabla: { competicion: "Champions League", puesto: 2, puntos: 15, jugados: 6, lider: "Real Madrid", puntosLider: 18, segundo: "Barcelona", puntosSegundo: 15 } };
    expect(seccionTabla(f)).toContain("a **3 puntos** del líder");
  });
});

describe("revisarProsa", () => {
  const ia = (texto: string) => ({ arranque: texto, lecturaNumeros: "Más balón y más tiros.", angulos: ["Raphinha 8,2: ¿el mejor?", "Fermín abrió el marcador."], cierre: "¿Quién gana?" });

  it("marca lo que la ficha no cuenta", () => {
    const avisos = revisarProsa(ficha(), ia("Haaland igualó con un cabezazo. Los octavos, en el bolsillo. Y el árbitro, regular."));
    expect(avisos.join("\n")).toMatch(/cabezazo.*cómo fue la jugada/);
    expect(avisos.join("\n")).toMatch(/octavos.*pronóstico/);
    expect(avisos.join("\n")).toMatch(/árbitro.*arbitraje/);
  });

  it("marca minutos que no son de ningún gol", () => {
    const avisos = revisarProsa(ficha(), ia("Olmo dio la asistencia en el 89'. Fermín marcó en el 34'."));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/minuto 89/);
  });

  it("no molesta con un texto limpio", () => {
    expect(revisarProsa(ficha(), ia("Fermín abrió en el 34', empató Haaland en el 73' y Raphinha lo ganó en el 78'."))).toEqual([]);
  });
});

describe("componerCuerpo", () => {
  it("monta las secciones con los datos y el cuadro para revisar arriba", () => {
    const cuerpo = componerCuerpo(
      ficha(),
      { arranque: "Gana el Barça.", lecturaNumeros: "Lectura.", angulos: ["**[PARA TI]** Uno", "Dos"], cierre: "Fin." },
      ["«x» → y"],
    );
    expect(cuerpo.startsWith("> **BORRADOR AUTOMÁTICO")).toBe(true);
    expect(cuerpo).toContain("> - «x» → y");
    expect(cuerpo).toContain("- **78'** · 2-1 · **Raphinha**, asistencia de **Dani Olmo** (Barcelona)");
    expect(cuerpo).toContain("| Raphinha | 90 | 8,2 | 1 |  |");
    // Sin [PARA TI] repetido aunque la IA ya lo ponga.
    expect(cuerpo).toContain("- **[PARA TI]** Uno");
    expect(cuerpo).not.toContain("[PARA TI]** **[PARA TI]");
  });
});
