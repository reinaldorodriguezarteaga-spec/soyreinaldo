import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/metrica/route";

const rpc = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

function enviar(ip: string, body = '{"evento":"clave_leida"}') {
  return POST(new Request("https://example.test/api/metrica", {
    method: "POST", body, headers: { "x-forwarded-for": ip },
  }));
}

it("rechaza datos extra o JSON inválido antes de contar", async () => {
  expect((await enviar("192.0.2.1", "{")).status).toBe(400);
  expect((await enviar("192.0.2.1", '{"evento":"clave_leida","id":1}')).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it("cuenta solo el evento, separa las IP y renueva el límite cada minuto", async () => {
  vi.useFakeTimers();
  try {
    for (let i = 0; i < 60; i++) expect((await enviar("192.0.2.2")).status).toBe(204);
    expect((await enviar("192.0.2.2")).status).toBe(429);
    expect(rpc).toHaveBeenCalledTimes(60);
    expect(rpc).toHaveBeenCalledWith("contar_evento", { p_evento: "clave_leida" });
    expect((await enviar("192.0.2.3")).status).toBe(204);
    vi.advanceTimersByTime(60000);
    expect((await enviar("192.0.2.2")).status).toBe(204);
  } finally {
    vi.useRealTimers();
  }
});
