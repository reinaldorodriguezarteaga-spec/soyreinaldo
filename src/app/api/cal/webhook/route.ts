import { firmaValida, reservaCal } from "@/lib/cal/reserva";
import { clienteServicio } from "@/lib/quiniela-liga/jornada-datos";

export async function POST(request: Request) {
  const secreto = process.env.CAL_WEBHOOK_SECRET;
  if (!secreto) return new Response(null, { status: 500 });

  const cuerpo = new Uint8Array(await request.arrayBuffer());
  if (!firmaValida(cuerpo, request.headers.get("X-Cal-Signature-256"), secreto)) {
    return new Response(null, { status: 401 });
  }

  let evento: unknown;
  try {
    evento = JSON.parse(new TextDecoder().decode(cuerpo));
  } catch {
    return new Response(null, { status: 400 });
  }
  const reserva = reservaCal(evento);
  if (!reserva) return new Response(null);
  const db = clienteServicio();
  if (!db) return new Response(null, { status: 500 });
  const { error } = await db.rpc("registrar_reserva_cal", {
    p_uid: reserva.uid, p_sesion: reserva.sesion, p_inicio: reserva.inicio,
  });
  return new Response(null, { status: error ? 503 : 200 });
}
