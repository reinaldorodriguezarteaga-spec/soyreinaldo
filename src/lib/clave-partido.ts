export function textoClave(valor: unknown) {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  const longitud = Array.from(texto).length;
  return longitud >= 20 && longitud <= 600 ? texto : null;
}

export function inicioClave(texto: string) {
  const caracteres = Array.from(texto.replace(/\s+/g, " ").trim());
  return caracteres.length > 90 ? caracteres.slice(0, 89).join("").trimEnd() + "…" : caracteres.join("");
}
