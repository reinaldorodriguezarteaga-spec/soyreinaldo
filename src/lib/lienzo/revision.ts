import { createHmac, timingSafeEqual } from "crypto";

/** Cuenta de prueba para los revisores de App Store y Google Play. Lienzo entra
 * con un código por email y Google exige un acceso reutilizable («URLs estáticas
 * con acceso a códigos»): /api/lienzo/revision enseña un código recién hecho,
 * SOLO para esta cuenta y solo con la clave. No abre ninguna otra cuenta. */
export const EMAIL_REVISION = "lienzo-review@soyreinaldo.com";

/** La clave sale de la clave de servicio, así no hay otro secreto que guardar. */
export function claveRevision(serviceKey: string) {
  return createHmac("sha256", serviceKey).update("lienzo-revision-v1").digest("hex").slice(0, 40);
}

export function claveValida(recibida: string | null, serviceKey: string) {
  const a = Buffer.from(recibida ?? "");
  const b = Buffer.from(claveRevision(serviceKey));
  return a.length === b.length && timingSafeEqual(a, b);
}
