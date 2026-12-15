import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { clientePublico } from "@/lib/supabase/publico";
import type { Baremo } from "./league-utils";

/**
 * Baremo de la liga pública de clubes — el que se anuncia en la portada y en
 * las páginas abiertas. Se lee de la base de datos en vez de escribirse a
 * mano: el 21-ago la web seguía diciendo "3 pts" tres días después de que el
 * baremo pasara a 5/2.
 */
export const getBaremoPublico = unstable_cache(leerBaremoPublico, ["baremo-publico-v2"], {
  // 5 min (17-oct): estaba en la ruta crítica de la portada en cada visita.
  revalidate: 300,
});

async function leerBaremoPublico(): Promise<Baremo | null> {
  try {
    const supabase = clientePublico();
    const { data, error } = await supabase
      .from("leagues")
      .select("lq_points_exact, lq_points_result")
      .eq("is_public", true)
      .eq("kind", "clubs")
      .order("created_at")
      .limit(1)
      .maybeSingle<{ lq_points_exact: number; lq_points_result: number }>();
    if (error || data?.lq_points_exact == null || data.lq_points_result == null) return null;
    return { exacto: data.lq_points_exact, acierto: data.lq_points_result };
  } catch {
    return null;
  }
}

/**
 * Baremo de UNA liga concreta. Cada quiniela privada pone sus normas (la de
 * Pacha puntúa 3/1 mientras la pública va a 5/2), así que todo lo que muestre
 * puntos dentro de una liga tiene que preguntar por su id, no por el público.
 */
export async function getBaremoDeLiga(
  leagueId: string | null | undefined,
): Promise<Baremo | null> {
  if (!leagueId) return getBaremoPublico();
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("leagues")
      .select("lq_points_exact, lq_points_result")
      .eq("id", leagueId)
      .maybeSingle<{ lq_points_exact: number; lq_points_result: number }>();
    if (error || data?.lq_points_exact == null || data.lq_points_result == null) return null;
    return { exacto: data.lq_points_exact, acierto: data.lq_points_result };
  } catch {
    return null;
  }
}
