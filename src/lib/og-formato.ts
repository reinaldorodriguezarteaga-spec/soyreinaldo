/**
 * Formato de las imágenes para redes (3-dic-2026, app 1.4: «compartir en
 * stories»). Por defecto, post de Instagram (1080×1350). Con `?formato=historia`,
 * story (1080×1920): el mismo diseño, con margen arriba y abajo para que la
 * barra de la story y la caja de respuesta no tapen nada (zonas seguras de
 * Instagram: ~250 px arriba y ~340 px abajo).
 */
export type FormatoImagen = {
  width: number;
  height: number;
  /** Relleno vertical que hay que sumar al de cada diseño. */
  arriba: number;
  abajo: number;
};

const POST: FormatoImagen = { width: 1080, height: 1350, arriba: 0, abajo: 0 };
const HISTORIA: FormatoImagen = { width: 1080, height: 1920, arriba: 250, abajo: 320 };

export function formatoImagen(q: URLSearchParams): FormatoImagen {
  return q.get("formato") === "historia" ? HISTORIA : POST;
}

/** El relleno CSS de un diseño (`vertical horizontal`) en este formato. */
export function relleno(f: FormatoImagen, vertical: number, horizontal: number): string {
  return `${vertical + f.arriba}px ${horizontal}px ${vertical + f.abajo}px`;
}
