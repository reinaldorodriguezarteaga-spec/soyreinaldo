import { createClient as createAdmin } from "@supabase/supabase-js";
import { demasiados } from "@/lib/lienzo/cors";
import { EMAIL_REVISION, claveValida } from "@/lib/lienzo/revision";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABECERAS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "no-referrer",
};

const pagina = (cuerpo: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lienzo · App review access</title><body style="font-family:system-ui,sans-serif;max-width:460px;margin:40px auto;padding:0 20px;line-height:1.5;color:#16211d">${cuerpo}</body></html>`,
    { status, headers: CABECERAS },
  );

/** Página en inglés para los revisores de las tiendas: ver lib/lienzo/revision. */
export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const clave = new URL(request.url).searchParams.get("key");
  if (!url || !serviceKey || !claveValida(clave, serviceKey)) return pagina("<p>Not found.</p>", 404);
  if (demasiados("revision", 30, 10 * 60_000)) {
    return pagina("<p>Too many requests. Please wait a few minutes and reload.</p>", 429);
  }

  const admin = createAdmin(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: EMAIL_REVISION,
    options: { data: { origen: "lienzo" } },
  });
  const codigo = data?.properties?.email_otp;
  if (error || !codigo) return pagina("<p>Could not create a code. Please reload this page.</p>", 500);

  return pagina(`<h1 style="font-size:22px">Lienzo · App review access</h1>
<ol><li>In the app, tap <b>Cuenta</b> (Account).</li>
<li>Enter <b>${EMAIL_REVISION}</b> and tap <b>Enviarme el código</b> (Send me the code).</li>
<li>Enter this code:</li></ol>
<p style="font-size:36px;font-weight:700;letter-spacing:6px;margin:8px 0">${codigo}</p>
<p>The code works once. Reload this page to get a new one at any time.</p>`);
}
