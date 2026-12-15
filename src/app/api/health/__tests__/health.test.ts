import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../route";

const limite = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ from: () => ({ select: () => ({ limit: limite }) }) }),
}));
afterEach(() => { vi.restoreAllMocks(); });

it.each([true, false])("no revela el error de lectura (excepción %s)", async lanza => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const error = new Error("detalle interno");
  if (lanza) limite.mockRejectedValueOnce(error);
  else limite.mockResolvedValueOnce({ error });
  const respuesta = await GET();
  expect(respuesta.status).toBe(503);
  const body = await respuesta.json();
  expect(body).toMatchObject({ ok: false, error: "Servicio no disponible", referencia: expect.any(String) });
  expect(JSON.stringify(body)).not.toContain(error.message);
});
