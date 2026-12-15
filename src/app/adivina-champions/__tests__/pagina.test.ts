import { beforeEach, expect, it, vi } from "vitest";
import { renderToReadableStream } from "react-dom/server";
import Pagina from "../page";

const { leer, ranking } = vi.hoisted(() => ({ leer: vi.fn(), ranking: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/quiniela-liga/baremo", () => ({ getBaremoPublico: async () => ({ exacto: 5, acierto: 2 }) }));
vi.mock("../../adivina/match-card", () => ({ default: () => "FORMULARIO" }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "yo" } } }) },
    from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), returns: leer, rpc: ranking,
  }),
}));
const fallo = { error: {}, data: null };
const calendario = { data: [{ matchday: 5, kickoff_at: "2030-01-01" }] };
async function html(vista?: string) {
  const page = await Pagina({ searchParams: Promise.resolve({ vista }) });
  return new Response(await renderToReadableStream(page)).text();
}

beforeEach(() => { leer.mockReset(); ranking.mockReset(); });

it("no inventa la jornada 1 si el calendario falla", async () => {
  leer.mockResolvedValueOnce(fallo);
  const contenido = await html();
  expect(contenido).toContain("No se pudo cargar el calendario");
  expect(contenido).not.toContain("Jornada 1");
  expect(contenido).toMatch(/<button[^>]*>Reintentar<\/button>/);
});

it("mantiene los partidos en consulta sin abrir campos si faltan los datos propios", async () => {
  leer.mockResolvedValueOnce(calendario).mockResolvedValueOnce({
    data: [{ id: 1, home: { name: "Local" }, away: { name: "Visitante" } }],
  }).mockResolvedValueOnce(fallo);
  const contenido = await html();
  expect(contenido).toContain("Local");
  expect(contenido).toContain("No se pudieron cargar tus pronósticos");
  expect(contenido).not.toContain("FORMULARIO");
});

it("separa clasificación no disponible de clasificación vacía", async () => {
  leer.mockResolvedValueOnce(calendario);
  ranking.mockResolvedValueOnce(fallo);
  const contenido = await html("clasificacion");
  expect(contenido).toContain("No se pudo cargar la clasificación");
  expect(contenido).not.toContain("arranca con el primer partido");
});
