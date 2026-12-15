import { expect, it, vi } from "vitest";
import { createElement, Suspense } from "react";
import { renderToReadableStream } from "react-dom/server";
import { comunidadJornada, partidosPropios, SEASON } from "../datos";
import Aficion from "../aficion";
import { EDICION_LALIGA } from "@/lib/quiniela-liga/temporada";
import { getBaremoDeLiga, getBaremoPublico } from "@/lib/quiniela-liga/baremo";
import { resultadoJornada } from "@/lib/quiniela-liga/marcadores";
import { textoBaremo } from "@/lib/quiniela-liga/league-utils";

const { lectura, db } = vi.hoisted(() => {
  const lectura = vi.fn();
  const consulta = {
    from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockReturnThis(), rpc: vi.fn().mockReturnThis(),
    returns: lectura, maybeSingle: lectura,
  };
  return { lectura, db: consulta };
});
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => db }));
vi.mock("@/lib/supabase/publico", () => ({ clientePublico: () => db }));
vi.mock("@/lib/sports/competitions", () => ({ LALIGA: { season: 2030 } }));
const cliente = db as unknown as Parameters<typeof partidosPropios>[0];
const partido = { id: 1, home: { name: "A" }, away: { name: "B" } };

it("Champions distingue caída del calendario, pronósticos no disponibles y lista propia vacía", async () => {
  const leer = () => partidosPropios(cliente, "yo", 3, "champions", 2028);
  lectura.mockResolvedValueOnce({ data: null, error: {} });
  expect(await leer()).toMatchObject({ errorPartidos: true, errorPronosticos: false });
  expect(db.eq).toHaveBeenCalledWith("competition", "champions");
  expect(db.eq).toHaveBeenCalledWith("season", 2028);
  for (const data of [null, []]) {
    lectura.mockResolvedValueOnce({ data: [partido] }).mockResolvedValueOnce({ data });
    const datos = await leer();
    expect(datos.partidos).toHaveLength(1);
    expect(datos.errorPronosticos).toBe(data === null);
    expect(datos.errorPartidos).toBe(false);
  }
});

it("una temporada nueva cambia consulta y etiqueta sin depender del mes actual", async () => {
  lectura.mockResolvedValueOnce({ data: [] });
  const datos = await partidosPropios(cliente, "yo", 1);
  expect(SEASON).toBe(2030);
  expect(EDICION_LALIGA).toBe("2030-31");
  expect(db.eq).toHaveBeenCalledWith("season", 2030);
  expect(datos.errorPartidos).toBe(false);
});

it("no mezcla baremos ni puntúa cuando no se pueden leer", async () => {
  lectura.mockResolvedValueOnce({ data: { lq_points_exact: 5, lq_points_result: 2 } })
    .mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: { lq_points_exact: 3, lq_points_result: 1 } });
  expect(await getBaremoDeLiga("a")).toEqual({ exacto: 5, acierto: 2 });
  const pendiente = await getBaremoDeLiga("b");
  expect(textoBaremo(pendiente)).toBe("puntos pendientes");
  expect(resultadoJornada({ finished: true, score_home: 1, score_away: 0, counts_for_scoring: true,
    prediction: { home: 1, away: 0 } }, pendiente).points).toBeNull();
  expect(await getBaremoPublico()).toBeNull();
  expect(await getBaremoDeLiga("b")).toEqual({ exacto: 3, acierto: 1 });
});

it("envía el campo antes de resolver el lote opcional", async () => {
  let resolver!: (r: { data: unknown[] }) => void;
  lectura.mockReturnValueOnce(new Promise(r => { resolver = r; }));
  const lote = comunidadJornada(cliente, [1]);
  const bloque = Aficion({ lote, partido });
  expect(bloque.type).toBe(Suspense);
  const stream = await renderToReadableStream(createElement("form", null, createElement("input"), bloque));
  const lector = stream.getReader();
  const inicio = new TextDecoder().decode((await lector.read()).value);
  expect(inicio).toContain("<input");
  resolver({ data: [] });
  await stream.allReady;
  await lector.cancel();
});
