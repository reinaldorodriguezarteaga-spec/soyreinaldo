import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { estadoAgenda, firmaValida, reservaCal } from "../reserva";
import { POST } from "@/app/api/cal/webhook/route";

const { rpc, avisar } = vi.hoisted(() => ({ rpc: vi.fn(), avisar: vi.fn() }));
vi.mock("@/lib/aviso-admin", () => ({ avisarAdmin: avisar }));
vi.mock("@/lib/quiniela-liga/jornada-datos", () => ({ clienteServicio: () => ({ rpc }) }));

const payload = { uid: "cita1", metadata: { session_id: "cs_test_123" }, startTime: "2026-12-20T14:00:00+01:00" };
const creada = { triggerEvent: "BOOKING_CREATED", payload };
const cuerpo = JSON.stringify(creada, null, 2);
const firma = createHmac("sha256", "clave").update(cuerpo).digest("hex");

describe("Reservas de asesoría", () => {
  it("verifica los bytes originales y rechaza firmas malas, truncadas o ausentes", () => {
    const bytes = Buffer.from(cuerpo);
    expect(firmaValida(bytes, firma, "clave")).toBe(true);
    expect(firmaValida(Buffer.from(JSON.stringify(creada)), firma, "clave")).toBe(false);
    for (const mala of ["0".repeat(64), "z".repeat(64), firma.slice(1), null]) {
      expect(firmaValida(bytes, mala, "clave")).toBe(false);
    }
  });

  it("solo extrae sesiones de Checkout de los metadatos de creación", () => {
    expect(reservaCal(creada)).toEqual({ uid: "cita1", inicio: "2026-12-20T13:00:00.000Z", sesion: "cs_test_123" });
    for (const session_id of [null, 1, "cs_", "cs_a b", "pi_123"]) {
      expect(reservaCal({ ...creada, payload: { ...payload, metadata: { session_id } } })).toBeUndefined();
    }
    expect(reservaCal({ ...creada, payload: { ...payload, startTime: "ayer" } })).toBeUndefined();
    expect(reservaCal({ triggerEvent: "BOOKING_CANCELLED", payload: { uid: "cita1" } }))
      .toEqual({ uid: "cita1", inicio: null, sesion: null });
    expect(reservaCal({ triggerEvent: "OTRO", payload })).toBeUndefined();
  });

  it("al cambiar la fecha enlaza la cita nueva con la anterior", async () => {
    const cambio = { triggerEvent: "BOOKING_RESCHEDULED", payload: {
      uid: "cita2", rescheduleUid: "cita1", startTime: "2026-12-21T14:00:00+01:00", rescheduleStartTime: payload.startTime,
    } };
    expect(reservaCal(cambio)).toEqual({ uid: "cita2", anterior: "cita1", inicio: "2026-12-21T13:00:00.000Z" });
    for (const mal of [{ rescheduleUid: undefined }, { rescheduleUid: " " }, { startTime: "ayer" }]) {
      expect(reservaCal({ ...cambio, payload: { ...cambio.payload, ...mal } })).toBeUndefined();
    }
    const body = JSON.stringify(cambio);
    const enviar = () => POST(new Request("https://example.org/api/cal/webhook", {
      method: "POST", body, headers: { "X-Cal-Signature-256": createHmac("sha256", "clave").update(body).digest("hex") },
    }));
    try {
      vi.stubEnv("CAL_WEBHOOK_SECRET", "clave");
      for (const data of ["cambiada", "ajena"]) {
        rpc.mockResolvedValueOnce({ data, error: null });
        expect((await enviar()).status).toBe(200);
        expect(rpc).toHaveBeenLastCalledWith("cambiar_reserva_cal", {
          p_anterior: "cita1", p_uid: "cita2", p_inicio: "2026-12-21T13:00:00.000Z",
        });
      }
      expect(avisar).not.toHaveBeenCalled();
      rpc.mockResolvedValueOnce({ data: "sin_compra", error: null });
      avisar.mockResolvedValueOnce(true);
      expect((await enviar()).status).toBe(200);
      expect(avisar).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
      rpc.mockReset();
      avisar.mockReset();
    }
  });

  it("tras validar el pago, espera a Stripe solo con webhook y bloquea la cita ocupada", () => {
    const ocupada = { refunded_at: null, booked_at: "2026-12-15", scheduled_at: payload.startTime };
    expect(estadoAgenda(false, ocupada)).toBe("calendario");
    expect(estadoAgenda(false)).toBe("calendario");
    expect(estadoAgenda(true, null)).toBe("pendiente");
    expect(estadoAgenda(true, ocupada)).toBe("reservada");
    expect(estadoAgenda(true, { refunded_at: null, booked_at: null, scheduled_at: null })).toBe("calendario");
  });

  it.each([true, false])("el reembolso prevalece incluso con una cita anterior (Cal conectado: %s)", configurada => {
    expect(estadoAgenda(configurada, {
      refunded_at: "2026-12-16", booked_at: "2026-12-15", scheduled_at: payload.startTime,
    })).toBe("reembolsada");
  });

  it("la ruta comprueba el secreto y la firma antes de escribir", async () => {
    const enviar = (valor?: string, body = cuerpo) => POST(new Request("https://example.org/api/cal/webhook", {
      method: "POST", body, headers: valor ? { "X-Cal-Signature-256": valor } : {},
    }));
    try {
      vi.stubEnv("CAL_WEBHOOK_SECRET", "");
      expect((await enviar(firma)).status).toBe(500);
      vi.stubEnv("CAL_WEBHOOK_SECRET", "clave");
      expect((await enviar()).status).toBe(401);
      expect((await enviar("0".repeat(64))).status).toBe(401);
      expect((await enviar(createHmac("sha256", "clave").update("{}").digest("hex"), "{}")).status).toBe(200);
      expect(rpc).not.toHaveBeenCalled();
      rpc.mockResolvedValueOnce({ data: "vinculada", error: null });
      expect((await enviar(firma)).status).toBe(200);
      expect(rpc).toHaveBeenCalledWith("registrar_reserva_cal", {
        p_uid: "cita1", p_sesion: "cs_test_123", p_inicio: "2026-12-20T13:00:00.000Z",
      });
      for (const data of ["repetida", "cancelada"]) {
        rpc.mockResolvedValueOnce({ data });
        expect((await enviar(firma)).status).toBe(200);
      }
      expect(avisar).not.toHaveBeenCalled();
      for (const data of ["otra_reserva", "sin_compra"]) {
        rpc.mockResolvedValueOnce({ data });
        avisar.mockResolvedValueOnce(true);
        expect((await enviar(firma)).status).toBe(200);
        expect(avisar).toHaveBeenLastCalledWith("Revisar reserva de Cal.com", { text: expect.stringContaining(payload.uid) });
      }
      expect(avisar).toHaveBeenCalledTimes(2);
      rpc.mockRejectedValueOnce(new Error("Sin conexión"));
      expect((await enviar(firma)).status).toBe(503);
      rpc.mockResolvedValueOnce({ error: new Error() });
      expect((await enviar(firma)).status).toBe(503);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
