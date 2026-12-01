/**
 * Lee un archivo .md y lo reparte en los campos del editor de análisis
 * (1-dic-2026): el dueño sube el archivo y no copia y pega tres veces.
 *
 * Dos formas de escribirlo, las dos valen:
 *
 * 1. Cabecera entre `---` (front matter) con `titulo`, `entradilla` y, si
 *    quiere, `portada` y `enlace`. El resto es el cuerpo.
 * 2. Con etiquetas en su propia línea: `TÍTULO`, `ENTRADILLA` y `CUERPO`
 *    (en mayúsculas o no, con o sin «:», con o sin `#` o negrita). Lo que va
 *    debajo de cada una es ese campo.
 * 3. Sin nada de eso: el primer `# Título` es el título, el primer párrafo de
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

/** Etiqueta de sección al principio de línea: «TÍTULO», «**Entradilla:**»… */
const ETIQUETA =
  /^\s*(?:#{1,6}\s*)?(?:\*\*|__)?\s*(t[ií]tulo|title|entradilla|entrada|extracto|resumen|cuerpo|portada|enlace)\s*(?:\*\*|__)?\s*(?::\s*(?:\*\*|__)?\s*(.*))?$/i;

const SECCION: Record<string, keyof AnalisisImportado> = {
  ...CLAVES,
  cuerpo: "cuerpo",
};

/**
 * Formato con etiquetas. Devuelve null si el texto no lo usa: hacen falta al
 * menos dos etiquetas distintas (un «# Título» suelto es solo un titular).
 */
function porEtiquetas(lineas: string[]): AnalisisImportado | null {
  const r: AnalisisImportado = { titulo: "", entradilla: "", cuerpo: "", portada: "", enlace: "" };
  const trozos: Partial<Record<keyof AnalisisImportado, string[]>> = {};
  let actual: keyof AnalisisImportado | null = null;
  for (const linea of lineas) {
    // Dentro del cuerpo ya no se buscan etiquetas: el texto es libre.
    const m: RegExpMatchArray | null = actual === "cuerpo" ? null : linea.match(ETIQUETA);
    const campo: keyof AnalisisImportado | undefined = m ? SECCION[m[1].toLowerCase()] : undefined;
    if (m && campo) {
      actual = campo;
      trozos[campo] = m[2]?.trim() ? [m[2]] : [];
    } else if (actual) {
      trozos[actual]!.push(linea);
    } else if (linea.trim()) {
      return null; // Texto antes de la primera etiqueta: no es este formato.
    }
  }
  if ((!trozos.titulo && !trozos.cuerpo) || Object.keys(trozos).length < 2) return null;
  for (const [campo, ls] of Object.entries(trozos) as [keyof AnalisisImportado, string[]][]) {
    r[campo] =
      campo === "cuerpo"
        ? ls.join("\n").trim()
        : textoPlano(ls.map((l) => l.trim()).filter(Boolean).join(" ").replace(/^#+\s+/, ""));
  }
  return r;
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

  // 2. Etiquetas TÍTULO / ENTRADILLA / CUERPO.
  const conEtiquetas = porEtiquetas(lineas);
  if (conEtiquetas) {
    for (const k of Object.keys(conEtiquetas) as (keyof AnalisisImportado)[]) {
      if (conEtiquetas[k]) r[k] = conEtiquetas[k];
    }
    if (!r.portada) r.portada = primeraPortadaDeYoutube(r.cuerpo);
    return r;
  }

  // 3. Título: el primer «# …» (si la cabecera no lo traía).
  if (!r.titulo) {
    const i = lineas.findIndex((l) => /^#\s+\S/.test(l));
    // Solo si antes de él no hay texto: un «#» a mitad del cuerpo no es título.
    if (i >= 0 && lineas.slice(0, i).every((l) => !l.trim())) {
      r.titulo = textoPlano(lineas[i].replace(/^#\s+/, "").replace(/\s+#+\s*$/, ""));
      lineas = lineas.slice(i + 1);
    }
  }

  // 4. Entradilla: el primer párrafo de texto, si va antes de cualquier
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
