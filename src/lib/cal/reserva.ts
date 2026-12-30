import { createHmac, timingSafeEqual } from "node:crypto";

export function firmaValida(cuerpo: Uint8Array, firma: string | null, secreto: string) {
  if (!secreto || !firma || !/^[a-f0-9]{64}$/i.test(firma)) return false;
  const esperada = createHmac("sha256", secreto).update(cuerpo).digest();
  return timingSafeEqual(esperada, Buffer.from(firma, "hex"));
}

export function reservaCal(evento: unknown) {
  if (!evento || typeof evento !== "object" || !("triggerEvent" in evento) || !("payload" in evento)) return;
  const { triggerEvent, payload } = evento;
  if (!payload || typeof payload !== "object" || !("uid" in payload)) return;
  const { uid } = payload;
  if (typeof uid !== "string" || !uid.trim()) return;
  if (triggerEvent === "BOOKING_CANCELLED") return { uid, sesion: null, inicio: null };
  if (triggerEvent === "BOOKING_RESCHEDULED") {
    if (!("rescheduleUid" in payload) || !("startTime" in payload)) return;
    const { rescheduleUid: anterior, startTime } = payload;
    if (typeof anterior !== "string" || !anterior.trim()) return;
    if (typeof startTime !== "string" || !Number.isFinite(Date.parse(startTime))) return;
    return { uid, anterior, inicio: new Date(startTime).toISOString() };
  }
  if (triggerEvent !== "BOOKING_CREATED" || !("metadata" in payload) || !("startTime" in payload)) return;
  const { metadata, startTime } = payload;
  if (!metadata || typeof metadata !== "object" || !("session_id" in metadata)) return;
  const sesion = metadata.session_id;
  if (typeof sesion !== "string" || !/^cs_[A-Za-z0-9_]+$/.test(sesion)) return;
  if (typeof startTime !== "string" || !Number.isFinite(Date.parse(startTime))) return;
  return { uid, sesion, inicio: new Date(startTime).toISOString() };
}

type Consulta = { refunded_at: string | null; booked_at: string | null; scheduled_at: string | null };

export function estadoAgenda(configurada: boolean, consulta?: Consulta | null) {
  if (consulta?.refunded_at) return "reembolsada";
  if (!configurada) return "calendario";
  if (!consulta) return "pendiente";
  return consulta.booked_at ? "reservada" : "calendario";
}
