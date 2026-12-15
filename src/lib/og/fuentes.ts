import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const tituloOG = { fontFamily: "Saira Condensed", fontWeight: 800 } as const;

async function leer(name: string, weight: 400 | 700 | 800, archivo: string) {
  const data = await readFile(join(process.cwd(), "assets/og", archivo));
  if (data.readUInt32BE(0) !== 0x00010000) throw new Error("TTF inválido");
  return { name, weight, data, style: "normal" as const };
}

type Fuente = Awaited<ReturnType<typeof leer>>;
let carga: Promise<Fuente[]> | undefined;

export function fuentes() {
  if (!carga) {
    carga = Promise.all([
      leer("Archivo", 400, "archivo-400.ttf"),
      leer("Archivo", 700, "archivo-700.ttf"),
      leer("Saira Condensed", 800, "saira-condensed-800.ttf"),
    ]).catch(() => {
      // Si falla la lectura, esta imagen sale con la letra por defecto y la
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
