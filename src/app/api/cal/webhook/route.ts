import { avisarAdmin } from "@/lib/aviso-admin";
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
  if (!db) return new Response(null, { status: 503 });
  let resultado: string;
  try {
    const { data, error } = "anterior" in reserva
      ? await db.rpc("cambiar_reserva_cal", {
        p_anterior: reserva.anterior, p_uid: reserva.uid, p_inicio: reserva.inicio,
      })
      : await db.rpc("registrar_reserva_cal", {
        p_uid: reserva.uid, p_sesion: reserva.sesion, p_inicio: reserva.inicio,
      });
    if (error) return new Response(null, { status: 503 });
    resultado = data;
  } catch {
    return new Response(null, { status: 503 });
  }
  if (resultado === "otra_reserva" || resultado === "sin_compra") {
    const motivo = resultado === "otra_reserva" ? "La compra ya tiene otra reserva" : "No se encontró la compra";
    const enviado = await avisarAdmin("Revisar reserva de Cal.com", {
      text: `${motivo}. Revisa la cita ${reserva.uid} en Cal.com. Inicio: ${reserva.inicio}.`,
    }).catch(() => false);
    if (!enviado) console.error("No se pudo enviar el aviso de Cal.com", resultado);
  }
  return new Response(null);
}
