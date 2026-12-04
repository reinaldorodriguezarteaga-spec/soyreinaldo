/**
 * Enlaces a partidos, sin depender de la configuración de competiciones
 * (lo usan componentes de cliente: así no cargan toda esa lista).
 */

/** Slug de grupo para una liga extra del calendario en el directo. No es un
 * hub real: `hrefPartido` devuelve null para él (la ficha de partido exige
 * una `Competition`). */
export function slugExtra(leagueId: number): string {
  return `extra-${leagueId}`;
}

/** Enlace a la ficha de un partido, o null si la competición no tiene hub
 * propio (ligas extra del calendario: Bundesliga, DFB Pokal…). */
export function hrefPartido(slug: string, fixtureId: number): string | null {
  return slug.startsWith("extra-") ? null : `/liga/${slug}/partido/${fixtureId}`;
}
