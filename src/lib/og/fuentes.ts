export const tituloOG = { fontFamily: "Saira Condensed", fontWeight: 800 } as const;

export function extraerUrlTTF(css: string) {
  return /url\(\s*["']?(https:\/\/fonts\.gstatic\.com\/[^"'()\s]+)["']?\s*\)\s*format\(\s*["']truetype["']\s*\)/i.exec(css)?.[1] ?? null;
}

async function descargar(name: string, weight: 400 | 700 | 800, signal: AbortSignal) {
  // Con navegadores modernos Google sirve woff2, incompatible con Satori.
  const familia = name.replaceAll(" ", "+");
  const css = await fetch(`https://fonts.googleapis.com/css2?family=${familia}:wght@${weight}`, {
    headers: { "User-Agent": "Mozilla/5.0 (X11; Linux i686; rv:1.9.1) Gecko/20090624 Firefox/3.5" },
    signal,
  });
  const url = css.ok && extraerUrlTTF(await css.text());
  if (!url) throw new Error("No hay versión TrueType");
  const respuesta = await fetch(url, { signal });
  if (!respuesta.ok) throw new Error("No se pudo descargar la fuente");
  const data = await respuesta.arrayBuffer();
  if (new DataView(data).getUint32(0) !== 0x00010000) throw new Error("TTF inválido");
  return { name, weight, data, style: "normal" as const };
}

type Fuente = Awaited<ReturnType<typeof descargar>>;
let carga: Promise<Fuente[]> | undefined;

export function fuentes() {
  if (!carga) {
    const signal = AbortSignal.timeout(2500);
    carga = Promise.all([
      descargar("Archivo", 400, signal),
      descargar("Archivo", 700, signal),
      descargar("Saira Condensed", 800, signal),
    ]).catch(() => {
      // Sin red ahora: esta imagen sale con la letra por defecto y la
      // siguiente vuelve a intentarlo (no se queda sin fuente para siempre).
      carga = undefined;
      return [];
    });
  }
  return carga;
}

// Next usa la fuente predeterminada con undefined, pero no con un array vacío.
export async function fuentesOG() {
  const lista = await fuentes();
  return lista.length ? lista : undefined;
}
