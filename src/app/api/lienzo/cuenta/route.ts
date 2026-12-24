import { createClient as createAdmin } from "@supabase/supabase-js";
import { revocar } from "@/lib/apple/siwa";
import { preflight, respuesta } from "@/lib/lienzo/cors";

export const runtime = "nodejs";

/** Lienzo: borrar la cuenta desde la app (Apple lo exige, norma 5.1.1(v)).
 * La cuenta es la de SoyReinaldo, así que se borra entera, igual que
 * «Borrar cuenta» en /perfil: la app lo avisa antes de confirmar. Además de
 * lo que ya hace /perfil, vacía la carpeta de Lienzo del almacenamiento (los
 * archivos no se van solos con el usuario). Va con el token de la sesión de
 * la app (Authorization: Bearer), no con cookies. */
export function OPTIONS(request: Request) {
  return preflight(request);
}

export async function DELETE(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return respuesta(request, { error: "config" }, 500);
  if (!token) return respuesta(request, { error: "Sesión caducada. Vuelve a entrar." }, 401);

  const admin = createAdmin(url, serviceKey, { auth: { persistSession: false } });
  const { data: { user } = { user: null }, error: e1 } = await admin.auth.getUser(token);
  if (e1 || !user) return respuesta(request, { error: "Sesión caducada. Vuelve a entrar." }, 401);

  // Archivos de Lienzo: <uid>/<hash> y <uid>/v/<id>.
  for (const carpeta of [user.id, user.id + "/v"]) {
    for (;;) {
      const { data: lista } = await admin.storage.from("lienzo").list(carpeta, { limit: 1000 });
      const nombres = (lista ?? []).filter((f) => f.id).map((f) => `${carpeta}/${f.name}`);
      if (!nombres.length) break;
      const { error } = await admin.storage.from("lienzo").remove(nombres);
      if (error) break;
    }
  }

  const { data: apple } = await admin
    .from("apple_tokens")
    .select("refresh_token")
    .eq("user_id", user.id)
    .maybeSingle<{ refresh_token: string }>();
  if (apple?.refresh_token) await revocar(admin, apple.refresh_token).catch(() => false);

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return respuesta(request, { error: "No se pudo borrar la cuenta: " + error.message }, 500);
  return respuesta(request, { ok: true });
}
