/**
 * Chat de cada quiniela (27-oct, migración 092): reglas del texto y menciones
 * (desde el 5-dic, sin mensajes automáticos: solo la gente de la liga). Lo que se escribe pasa siempre por el servidor.
 */

export const MAX_TEXTO = 500;
/** Ritmo: como mucho estos mensajes en esta ventana por persona. */
export const RITMO = { mensajes: 6, segundos: 30 };
export const EMOJIS = ["👍", "😂", "🔥", "😮", "😢", "⚽"] as const;
export type Emoji = (typeof EMOJIS)[number];
/** Con tantos reportes de personas distintas, el mensaje se oculta solo. */
export const REPORTES_PARA_OCULTAR = 3;

// Insultos graves y odio: se tapan con asteriscos (el filtro que piden
// Apple y Google para contenido de usuarios). Las palabrotas de fútbol
// normales se dejan: es una quiniela entre amigos, no un colegio.
const PROHIBIDAS = [
  "maric[oó]n(es)?",
  "sudaca(s)?",
  "negrat[ao]s?",
  "panchit[ao]s?",
  "subnormal(es)?",
  "retrasad[ao]s? mental(es)?",
  "moro de mierda",
];
const RE_PROHIBIDAS = new RegExp(`\\b(${PROHIBIDAS.join("|")})\\b`, "giu");
// Enlaces: solo a la propia web (fuera spam y estafas).
const RE_ENLACE = /\b(?:https?:\/\/|www\.)\S+/gi;

/** Limpia y filtra un mensaje. null si queda vacío. */
export function filtrarTexto(bruto: string): string | null {
  const texto = bruto
    // Sin caracteres de control ni saltos de línea en ráfaga.
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXTO)
    .replace(RE_PROHIBIDAS, (m) => m[0] + "*".repeat(Math.max(2, m.length - 1)))
    .replace(RE_ENLACE, (url) => (/soyreinaldo\.com/i.test(url) ? url : "[enlace quitado]"));
  return texto.length > 0 ? texto : null;
}

/** «@todos»: solo cuenta si lo escribe un admin (lo comprueba el servidor). */
export const MENCION_TODOS = "todos";

/** ¿El texto menciona a toda la liga con «@todos»? */
export function mencionaATodos(texto: string): boolean {
  return /(?:^|[^\p{L}\p{N}_])@todos(?![\p{L}\p{N}_])/iu.test(texto);
}
