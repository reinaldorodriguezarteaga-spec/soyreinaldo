/**
 * Lee un archivo .md y lo reparte en los campos del editor de análisis
 * (1-dic-2026): el dueño sube el archivo y no copia y pega tres veces.
 *
 * Dos formas de escribirlo, las dos valen:
 *
 * 1. Cabecera entre `---` (front matter) con `titulo`, `entradilla` y, si
 *    quiere, `portada` y `enlace`. El resto es el cuerpo.
 * 2. Sin cabecera: el primer `# Título` es el título, el primer párrafo de
 *    texto tras él es la entradilla y todo lo demás es el cuerpo.
 *
 * Lo que no encuentre se deja vacío para que lo rellene a mano.
 */
export type AnalisisImportado = {
  titulo: string;
  entradilla: string;
  cuerpo: string;
  portada: string;
  enlace: string;
};

const CLAVES: Record<string, keyof Omit<AnalisisImportado, "cuerpo">> = {
  titulo: "titulo",
  "título": "titulo",
  title: "titulo",
  entradilla: "entradilla",
  extracto: "entradilla",
  entrada: "entradilla",
  excerpt: "entradilla",
  resumen: "entradilla",
  portada: "portada",
  imagen: "portada",
  cover: "portada",
  enlace: "enlace",
  slug: "enlace",
};

/** Quita comillas envolventes de un valor de la cabecera. */
function sinComillas(valor: string): string {
  const v = valor.trim();
  if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v.at(-1) === v[0]) {
    return v.slice(1, -1).trim();
  }
  return v;
}

/** Texto plano de una línea de markdown: sin cita, negrita ni cursiva. */
function textoPlano(linea: string): string {
  return linea
    .replace(/^>\s?/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1$2")
    .replace(/(^|[^_])_([^_]+)_/g, "$1$2")
    .trim();
}

/** ¿Es una línea que empieza un párrafo de texto normal? */
function esParrafo(linea: string): boolean {
  const l = linea.trim();
  if (!l) return false;
  return !/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|!\[|```|---|\||<)/.test(l) &&
    !/^https?:\/\/\S+$/.test(l);
}

function primeraPortadaDeYoutube(cuerpo: string): string {
  const v = cuerpo.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/,
  );
  return v ? `https://i.ytimg.com/vi/${v[1]}/maxresdefault.jpg` : "";
}

export function importarMarkdown(texto: string, nombreArchivo = ""): AnalisisImportado {
  const r: AnalisisImportado = { titulo: "", entradilla: "", cuerpo: "", portada: "", enlace: "" };
  let lineas = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");

  // 1. Cabecera entre ---.
  if (lineas[0]?.trim() === "---") {
    const fin = lineas.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (fin > 0) {
      for (const l of lineas.slice(1, fin)) {
        const m = l.match(/^\s*([\p{L}_]+)\s*:\s*(.*)$/u);
        const clave = m && CLAVES[m[1].toLowerCase()];
        if (clave) r[clave] = sinComillas(m[2]);
      }
      lineas = lineas.slice(fin + 1);
    }
  }

  // 2. Título: el primer «# …» (si la cabecera no lo traía).
  if (!r.titulo) {
    const i = lineas.findIndex((l) => /^#\s+\S/.test(l));
    // Solo si antes de él no hay texto: un «#» a mitad del cuerpo no es título.
    if (i >= 0 && lineas.slice(0, i).every((l) => !l.trim())) {
      r.titulo = textoPlano(lineas[i].replace(/^#\s+/, "").replace(/\s+#+\s*$/, ""));
      lineas = lineas.slice(i + 1);
    }
  }

  // 3. Entradilla: el primer párrafo de texto, si va antes de cualquier
  //    subtítulo (si el texto arranca con «## …», no hay entradilla).
  if (!r.entradilla) {
    const i = lineas.findIndex((l) => l.trim() !== "");
    if (i >= 0 && esParrafo(lineas[i])) {
      let fin = i;
      while (fin < lineas.length && lineas[fin].trim() !== "") fin++;
      r.entradilla = textoPlano(lineas.slice(i, fin).map((l) => l.trim()).join(" "));
      lineas = lineas.slice(fin);
    }
  }

  r.cuerpo = lineas.join("\n").trim();

  // Sin título en el archivo: el nombre del archivo, legible.
  if (!r.titulo && nombreArchivo) {
    r.titulo = nombreArchivo.replace(/\.(md|markdown|txt)$/i, "").replace(/[-_]+/g, " ").trim();
  }
  if (!r.portada) r.portada = primeraPortadaDeYoutube(r.cuerpo);
  return r;
}
