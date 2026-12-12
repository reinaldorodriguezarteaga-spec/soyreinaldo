import type { UIMessage } from "ai";

/** Lo más largo que se reenvía de una respuesta anterior del chat. */
const MAX_RESPUESTA = 1500;
/** Lo más largo que se reenvía de una pregunta anterior (la última se valida
 * aparte con MAX_CARACTERES y se rechaza si se pasa). */
const MAX_PREGUNTA_VIEJA = 400;

/**
 * El historial lo manda el navegador, así que no es de fiar: alguien podría
 * colar resultados de herramientas falsos o instrucciones como si fueran del
 * sistema. Se queda solo con el TEXTO de preguntas y respuestas, recortado,
 * y con los últimos `max` mensajes (cada mensaje reenviado se paga).
 */
export function limpiarHistorial(mensajes: unknown, max: number): UIMessage[] {
  if (!Array.isArray(mensajes)) throw new Error("historial inválido");
  const limpios: UIMessage[] = [];
  for (const m of mensajes.slice(-max * 2)) {
    if (!m || typeof m !== "object") continue;
    const { id, role, parts } = m as Partial<UIMessage>;
    if (role !== "user" && role !== "assistant") continue;
    if (!Array.isArray(parts)) continue;
    const texto = parts
      .map((p) => (p && typeof p === "object" && p.type === "text" && typeof p.text === "string" ? p.text : ""))
      .join("")
      .trim();
    if (!texto) continue;
    limpios.push({
      id: typeof id === "string" ? id.slice(0, 64) : String(limpios.length),
      role,
      parts: [{ type: "text", text: texto }],
    });
  }
  const ultimos = limpios.slice(-max);
  // Recortar los viejos; el último se deja entero para validarlo fuera.
  return ultimos.map((m, i) => {
    if (i === ultimos.length - 1) return m;
    const tope = m.role === "assistant" ? MAX_RESPUESTA : MAX_PREGUNTA_VIEJA;
    const t = (m.parts[0] as { text: string }).text;
    return t.length > tope ? { ...m, parts: [{ type: "text", text: t.slice(0, tope) + "…" }] } : m;
  });
}
