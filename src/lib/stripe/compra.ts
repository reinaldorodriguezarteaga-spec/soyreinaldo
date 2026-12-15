/**
 * Qué compra es una sesión de Stripe Checkout (auditoría del 15-dic-2026).
 *
 * Antes, /asesorias/agendar aceptaba CUALQUIER sesión pagada: con la
 * referencia de una donación de 3 € se abría el calendario de una asesoría.
 * Y el webhook apuntaba como donación todo lo que no era asesoría.
 */

export type TipoCompra = "asesoria" | "donacion";

type SesionMinima = {
  mode?: string | null;
  payment_status?: string | null;
  metadata?: Record<string, string> | null;
  line_items?: { data: { price?: { id: string } | null }[] } | null;
};

/** Tipo declarado al crear la sesión. Las donaciones antiguas no llevaban
 * `type` (se marcan desde el 15-dic): sin tipo y sin precio de asesoría es
 * una donación. Cualquier otro `type` no se reconoce. */
export function tipoDeCompra(s: SesionMinima): TipoCompra | null {
  const tipo = s.metadata?.type;
  if (tipo === "asesoria_1on1") return "asesoria";
  if (tipo === "donacion" || tipo == null || tipo === "") return "donacion";
  return null;
}

/** Una asesoría pagada de verdad: pago único cobrado, declarada como
 * asesoría y con el precio de la asesoría en sus líneas. */
export function esAsesoriaPagada(s: SesionMinima, priceId: string | undefined): boolean {
  if (!priceId) return false;
  if (s.mode !== "payment" || s.payment_status !== "paid") return false;
  if (tipoDeCompra(s) !== "asesoria") return false;
  return (s.line_items?.data ?? []).some((l) => l.price?.id === priceId);
}

/** Stripe solo marca refunded cuando se ha devuelto todo el cargo. */
export function pagoReembolsado(cargo: {
  refunded: boolean;
  payment_intent: string | { id: string } | null;
}) {
  if (!cargo.refunded) return null;
  const pago = cargo.payment_intent;
  return typeof pago === "string" ? pago : pago?.id ?? null;
}
