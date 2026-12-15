import { unstable_cache } from "next/cache";
import { clientePublico } from "@/lib/supabase/publico";
import { formatearTotal, sumarSeguidores } from "@/lib/social/totales";

export type SocialStats = {
  ig_followers: string;
  ig_views_monthly: string;
  fb_followers: string;
  fb_views_monthly: string;
  tt_followers: string;
  tt_views_monthly: string;
  yt_subscribers: string;
  yt_views_monthly: string;
  threads_followers: string;
  total_followers: string;
  updated_at: string;
};

/** Etiqueta de caché: el formulario de /admin/seguidores la invalida. */
export const SOCIAL_STATS_TAG = "social-stats";

/**
 * Cacheado 10 min (17-oct): era una consulta en CADA visita a la portada
 * (180-400 ms en la ruta crítica). Al guardar desde el admin se invalida
 * al momento con `revalidateTag(SOCIAL_STATS_TAG)`.
 */
export const getSocialStats = unstable_cache(leerSocialStats, ["social-stats"], {
  revalidate: 600,
  tags: [SOCIAL_STATS_TAG],
});

async function leerSocialStats(): Promise<SocialStats | null> {
  try {
    const supabase = clientePublico();
    const { data } = await supabase
      .from("social_stats")
      .select(
        "ig_followers, ig_views_monthly, fb_followers, fb_views_monthly, tt_followers, tt_views_monthly, yt_subscribers, yt_views_monthly, threads_followers, total_followers, updated_at",
      )
      .eq("id", 1)
      .maybeSingle<SocialStats>();
    if (!data) return null;

    // El total NO se lee: se suma. Escribiéndolo a mano se descuadraba —el
    // 20-ago el media kit decía 169.100 con 169.800 reales— y es un número
    // que se enseña a marcas.
    const { total } = sumarSeguidores([
      data.ig_followers,
      data.fb_followers,
      data.tt_followers,
      data.yt_subscribers,
      data.threads_followers,
    ]);

    return {
      ...data,
      total_followers: total > 0 ? formatearTotal(total) : data.total_followers,
    };
  } catch {
    return null;
  }
}
