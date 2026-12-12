/**
 * Chat «Pregúntale a Reinaldo» (12-dic-2026). Decisiones del dueño: sin
 * sesión 3 preguntas al día, con sesión 30; tope de gasto de 1 $ al día;
 * habla en primera persona, como él; burbuja en toda la web + /pregunta.
 */

/** Nemotron 3 Ultra por Vercel AI Gateway (autentica por OIDC en Vercel). */
export const MODELO_CHAT = "nvidia/nemotron-3-ultra-550b-a55b";

/** Precio de lista en el Gateway (dólares por token), para el tope diario.
 * Comprobado el 12-dic en https://ai-gateway.vercel.sh/v1/models. */
export const PRECIO_ENTRADA = 0.6 / 1_000_000;
export const PRECIO_SALIDA = 2.4 / 1_000_000;

export const TOPE_DIARIO_DOLARES = 1;
export const LIMITE_SIN_SESION = 3;
export const LIMITE_CON_SESION = 30;

/** Pregunta más larga que se acepta (caracteres). */
export const MAX_CARACTERES = 400;
/** Mensajes de la conversación que se reenvían al modelo (los últimos). */
export const MAX_HISTORIAL = 8;
/** Pasos de herramienta + respuesta por pregunta. */
export const MAX_PASOS = 5;
/** Tokens de respuesta como mucho (incluido el razonamiento). */
export const MAX_TOKENS_SALIDA = 1200;

export function costeDolares(entrada: number, salida: number): number {
  return entrada * PRECIO_ENTRADA + salida * PRECIO_SALIDA;
}
