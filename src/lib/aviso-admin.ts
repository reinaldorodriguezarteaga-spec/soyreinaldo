import { Resend } from "resend";

export async function avisarAdmin(subject: string, contenido: { text: string } | { html: string }) {
  const clave = process.env.RESEND_API_KEY;
  if (!clave) return false;
  const { error } = await new Resend(clave).emails.send({
    from: "Vigilante <hola@soyreinaldo.com>",
    to: ["reinaldo_r@live.com"],
    subject,
    ...contenido,
  });
  return !error;
}
