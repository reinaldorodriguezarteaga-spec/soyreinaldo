import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../route";

afterEach(() => { vi.unstubAllGlobals(); });

const { sesion, leer } = vi.hoisted(() => ({ sesion: vi.fn(), leer: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ auth: { getUser: sesion } }),
}));
vi.mock("../../datos", () => ({
  TOTAL_JORNADAS: 38,
  ligaActiva: () => ({ baremo: { exacto: 5, acierto: 2 } }),
  partidosPropios: leer,
}));

it("requiere sesión antes de leer la jornada", async () => {
  sesion.mockResolvedValueOnce({ data: { user: null } });
  const respuesta = await GET(new Request("https://example.org/?j=17"));
  expect(respuesta.status).toBe(401);
  expect(respuesta.headers.get("cache-control")).toBe("private, no-store");
  expect(leer).not.toHaveBeenCalled();
});

it.each([["post", 1350], ["historia", 1920]])("genera el PNG privado de la sesión en %s", async (formato, alto) => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sin conexión")));
  sesion.mockResolvedValueOnce({ data: { user: { id: "yo" } } });
  leer.mockResolvedValueOnce({
    partidos: Array.from({ length: 10 }, (_, id) => ({
      id, home: { name: "Atlético de Madrid", logo: null }, away: { name: "Barcelona", logo: null },
      prediction: id === 9 ? null : { home: 2, away: 1 }, counts_for_scoring: true, finished: id < 5, score_home: 2, score_away: 1,
    })),
  });
  const respuesta = await GET(new Request(`https://example.org/?j=17&formato=${formato}&user_id=otro`));
  expect(leer).toHaveBeenLastCalledWith(expect.anything(), "yo", 17);
  expect(respuesta.headers.get("cache-control")).toBe("private, no-store");
  const png = Buffer.from(await respuesta.arrayBuffer());
  expect(png.toString("ascii", 1, 4)).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(alto);
});
