import { createClient as createAdmin } from "@supabase/supabase-js";
import { Resend } from "resend";
import { demasiados, preflight, respuesta } from "@/lib/lienzo/cors";
import { EMAIL_REVISION } from "@/lib/lienzo/revision";

export const runtime = "nodejs";

/** Lienzo: envía el código de 8 cifras para entrar con la cuenta de
 * SoyReinaldo. Mismo mecanismo que el «Código por email» de la web
 * (admin.generateLink no manda correo; el correo sale por Resend). Si el
 * email no tiene cuenta, generateLink la crea (sin confirmar hasta que se
 * use el código) y la marca con origen «lienzo». La verificación la hace la
 * app directamente contra Supabase (/auth/v1/verify, type «email»). */
export function OPTIONS(request: Request) {
  return preflight(request);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: string } | null;
  const email = body?.email?.trim().toLowerCase() ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return respuesta(request, { error: "Escribe un email válido." }, 400);
  }

  // Revisores de las tiendas: su código sale en /api/lienzo/revision, no por correo.
  if (email === EMAIL_REVISION) return respuesta(request, { ok: true });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?";
  if (demasiados("ip:" + ip, 8, 10 * 60_000) || demasiados("email:" + email, 3, 10 * 60_000)) {
    return respuesta(request, { error: "Demasiados intentos. Espera unos minutos." }, 429);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  if (!url || !serviceKey || !resendKey) {
    return respuesta(request, { error: "No se pudo enviar el código ahora mismo." }, 500);
  }

  const admin = createAdmin(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { data: { origen: "lienzo" } },
  });
  const code = data?.properties?.email_otp;
  if (error || !code) {
    return respuesta(request, { error: "No se pudo enviar el código. Inténtalo de nuevo." }, 500);
  }

  try {
    // Resend no lanza si rechaza el correo: lo devuelve en `error`.
    const { error: fallo } = await new Resend(resendKey).emails.send({
      from: "Reinaldo <hola@soyreinaldo.com>",
      to: email,
      subject: "Tu código para entrar en Lienzo",
      html: `<div style="font-family:system-ui,-apple-system,sans-serif;background:#0a1030;color:#e8ecff;padding:32px;border-radius:16px;max-width:420px;margin:auto">
  <h2 style="margin:0 0 8px;font-size:20px">Tu código para Lienzo</h2>
  <p style="color:#8a93b8;margin:0 0 20px;font-size:14px">Escríbelo en la app para guardar tus diseños en tu cuenta de Soy Reinaldo. Caduca en unos minutos.</p>
  <p style="font-size:34px;font-weight:bold;letter-spacing:8px;color:#2c8fff;margin:0">${code}</p>
  <p style="color:#8a93b8;margin:24px 0 0;font-size:12px">Si no fuiste tú, ignora este correo.</p>
</div>`,
    });
    if (fallo) throw new Error(fallo.message);
  } catch (e) {
    console.error("[lienzo/codigo] envío:", e instanceof Error ? e.message : e);
    return respuesta(request, { error: "No se pudo enviar el código. Inténtalo de nuevo." }, 502);
  }
  return respuesta(request, { ok: true });
}
