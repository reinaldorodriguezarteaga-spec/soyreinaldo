/**
 * Umbrales de /api/health (15-dic, auditoría PR366 n.º 13): además de la BD,
 * que el directo y la caché de deportes estén al día. El cron del directo
 * late cada 15 s y el de la caché corre cada 10 min (los dos en el VPS).
 */
export const LATIDO_MAX_S = 120;
export const CACHE_MAX_MIN = 45;

export type Comprobaciones = {
  db: boolean;
  /** Segundos desde el último latido del directo; null = no se pudo leer. */
  latidoS: number | null;
  /** Minutos desde la última escritura de la caché; null = no se pudo leer. */
  cacheMin: number | null;
};

export function evaluarSalud(c: Comprobaciones) {
  const directo = c.latidoS == null ? "desconocido" : c.latidoS <= LATIDO_MAX_S ? "ok" : "parado";
  const cache = c.cacheMin == null ? "desconocido" : c.cacheMin <= CACHE_MAX_MIN ? "ok" : "vieja";
  const ok = c.db && directo === "ok" && cache === "ok";
  return { ok, db: c.db ? "ok" : "error", directo, cache } as const;
}
