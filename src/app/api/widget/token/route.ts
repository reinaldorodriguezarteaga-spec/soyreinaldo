import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * La llave del widget «Clasificación» para el usuario con sesión (la crea
 * la primera vez). La pide la web dentro de la app para guardarla en el
 * iPhone, donde la lee el widget. Ver migración 108.
 *
 * App 1.4: también el equipo que sigue el widget «Próximo partido» (el primer
 * equipo que puso en favoritos; null = el de siempre, el Barça).
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ token: null }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return NextResponse.json({ token: null }, { status: 500 });
  const admin = createAdminClient(url, service, { auth: { persistSession: false } });

  const { data: fav } = await supabase
    .from("user_favorites")
    .select("ref_id")
    .eq("user_id", user.id)
    .eq("kind", "team")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle<{ ref_id: string }>();
  const equipo = fav && /^\d+$/.test(fav.ref_id) ? Number(fav.ref_id) : null;

  const { data: ya } = await admin
    .from("widget_tokens")
    .select("token")
    .eq("user_id", user.id)
    .maybeSingle<{ token: string }>();
  if (ya) return NextResponse.json({ token: ya.token, equipo });
  const { data: nuevo } = await admin
    .from("widget_tokens")
    .insert({ user_id: user.id })
    .select("token")
    .single<{ token: string }>();
  return NextResponse.json({ token: nuevo?.token ?? null, equipo });
}
