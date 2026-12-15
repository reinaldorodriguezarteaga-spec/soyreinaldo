import { createHmac, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { admiteMetrica, eventoDe } from "@/lib/metricas";

// Solo huellas efímeras por instancia. Al cambiar de minuto se descarta también la clave.
let minuto = -1;
let secreto = randomBytes(32);
const cuentas = new Map<string, number>();

function admitir(headers: Headers) {
  const ahora = Math.floor(Date.now() / 60000);
  if (minuto !== ahora) {
    cuentas.clear();
    secreto = randomBytes(32);
    minuto = ahora;
  }
  const ip = headers.get("x-forwarded-for")?.split(",")[0].trim() || headers.get("x-real-ip") || "";
  const huella = createHmac("sha256", secreto).update(ip).digest("hex");
  const n = cuentas.get(huella) ?? 0;
  if (!admiteMetrica(n, cuentas.size)) return false;
  cuentas.set(huella, n + 1);
  return true;
}

export async function POST(request: Request) {
  if (!admitir(request.headers)) return new Response(null, { status: 429 });
  if (Number(request.headers.get("content-length")) > 256) return new Response(null, { status: 413 });
  const evento = eventoDe(await request.json().catch(() => null));
  if (!evento) return new Response(null, { status: 400 });

  // No reenviar cookies, cabeceras ni la sesión a Supabase.
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await db.rpc("contar_evento", { p_evento: evento });
  return new Response(null, { status: error ? 503 : 204 });
}
