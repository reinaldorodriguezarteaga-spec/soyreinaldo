import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDirectoYoutube } from "@/lib/youtube/directo";
import { notificarATodos } from "@/lib/push/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * «🔴 Reinaldo está en directo» (3-dic-2026, app 1.4). pg_cron `aviso-directo`
 * (migración 121), cada 2 min: si el canal está en vivo y ese directo no se ha
 * avisado, aviso a todos los que tienen avisos y no lo han apagado en «Qué
 * avisos quieres». Uno por directo: el id del vídeo se apunta en
 * `directo_avisos` ANTES de enviar, así que dos pasadas a la vez no avisan dos
 * veces. No llama a API-Football; YouTube, como mucho una vez por minuto
 * (caché de getDirectoYoutube). `?simular=1` dice qué haría sin enviar.
 */
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Missing env vars" }, { status: 500 });
  const db = createClient(url, key, { auth: { persistSession: false } });
  const simular = new URL(request.url).searchParams.get("simular") === "1";

  const directo = await getDirectoYoutube();
  if (!directo) return NextResponse.json({ ok: true, directo: null });

  if (simular) {
    const { data: ya } = await db.from("directo_avisos").select("video_id").eq("video_id", directo.videoId).maybeSingle();
    return NextResponse.json({ simulacion: true, directo, yaAvisado: !!ya });
  }

  // Apuntarlo primero: si ya estaba (otra pasada lo avisó), no se repite.
  const { error } = await db.from("directo_avisos").insert({ video_id: directo.videoId, titulo: directo.titulo });
  if (error) {
    if (error.code === "23505") return NextResponse.json({ ok: true, directo, yaAvisado: true });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const titulo = directo.titulo.trim();
  const enviados = await notificarATodos(
    {
      title: "🔴 Reinaldo está en directo",
      body: titulo ? (titulo.length > 120 ? `${titulo.slice(0, 117)}…` : titulo) : "Entra y comenta en el chat.",
      url: "/?directo=1",
      tag: `directo-${directo.videoId}`,
    },
    "directo",
    // Pasada la hora, el aviso ya no sirve: el directo puede haber acabado.
    3600,
  );
  await db.from("directo_avisos").update({ enviados }).eq("video_id", directo.videoId);
  return NextResponse.json({ ok: true, directo, enviados });
}
