import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { edadLatidoDirecto } from "@/lib/sports/directo";
import { evaluarSalud } from "@/lib/salud";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Health check para monitorización externa (UptimeRobot, etc).
 *
 * - 200 + `{ok: true, db, directo, cache, ...}` cuando todo va.
 * - 503 + `{ok: false, ...}` si falla la BD, el directo no late desde hace
 *   más de 2 min o la caché de deportes lleva más de 45 min sin escribirse
 *   (15-dic: antes solo miraba la BD y un cron parado pasaba por sano).
 *
 * UptimeRobot puede vigilar el código (200 vs no-200) o, mejor, buscar
 * `"ok":true` en el cuerpo. Nunca devuelve detalles internos de error.
 */
export async function GET() {
  const start = Date.now();
  let db = false;
  let cacheMin: number | null = null;
  try {
    const supabase = await createClient();
    const [equipos, cache] = await Promise.all([
      // Query barata: solo necesitamos que la conexión y RLS funcionen.
      supabase.from("teams").select("id", { count: "exact", head: true }).limit(1),
      supabase.from("sports_cache").select("updated_at").like("cache_key", "standings:%")
        .order("updated_at", { ascending: false }).limit(1).maybeSingle<{ updated_at: string }>(),
    ]);
    db = !equipos.error;
    if (cache.data) cacheMin = Math.round((Date.now() - Date.parse(cache.data.updated_at)) / 60_000);
  } catch {
    db = false;
  }
  const latidoS = await edadLatidoDirecto().catch(() => null);
  const salud = evaluarSalud({ db, latidoS, cacheMin });

  if (!salud.ok) {
    const referencia = crypto.randomUUID();
    console.error("[health] Servicio degradado", referencia, salud);
    return NextResponse.json(
      { ...salud, error: "Servicio no disponible", latido_s: latidoS, cache_min: cacheMin, referencia, ms: Date.now() - start, time: new Date().toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
  return NextResponse.json(
    { ...salud, latido_s: latidoS, cache_min: cacheMin, ms: Date.now() - start, time: new Date().toISOString() },
    { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
