import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import type { PlayerExtras, PlayerTransfer } from "./api-football";
import { esCesionOLibre } from "./importes";

/**
 * Precios de traspasos de Transfermarkt (tablas tm_*, migración 132).
 *
 * API-Football casi nunca da el importe ("N/A", "Transfer"). Transfermarkt sí,
 * pero no comparte id: el jugador se casa por fecha de nacimiento + nombre, y
 * cada traspaso por fecha (±31 días; las dos fuentes difieren en unos días).
 * La fuente está congelada a julio de 2026: solo precios, que no caducan.
 */

type Candidato = {
  id: number;
  nombre: string;
  traspasos: { fecha: string; importe: number }[];
};

const VENTANA_DIAS = 31;
const DIA_MS = 86_400_000;

function cliente() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(5_000) }),
    },
  });
}

/** Jugadores de Transfermarkt nacidos ese día, con sus traspasos con precio. */
const candidatosPorNacimiento = unstable_cache(
  async (nacimiento: string): Promise<Candidato[]> => {
    try {
      const db = cliente();
      if (!db) return [];
      const { data, error } = await db
        .from("tm_jugadores")
        .select("id, nombre, tm_traspasos(fecha, importe)")
        .eq("nacimiento", nacimiento);
      if (error || !data) return [];
      return data.map((j) => ({
        id: j.id as number,
        nombre: j.nombre as string,
        traspasos: ((j.tm_traspasos ?? []) as { fecha: string; importe: number }[]).map((t) => ({
          fecha: t.fecha,
          importe: Number(t.importe),
        })),
      }));
    } catch {
      return [];
    }
  },
  ["tm-candidatos-v1"],
  { revalidate: 86_400 },
);

/** Palabras de un nombre sin tildes ni iniciales: "R. Lewandowski" → ["lewandowski"]. */
export function palabrasDeNombre(nombre: string): string[] {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((p) => p.length >= 3);
}

function diasEntre(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / DIA_MS;
}

/** El traspaso de Transfermarkt más cercano en fecha, dentro de la ventana. */
function traspasoCercano(fecha: string | null, c: Candidato) {
  if (!fecha || Number.isNaN(Date.parse(fecha))) return null;
  let mejor: Candidato["traspasos"][number] | null = null;
  for (const t of c.traspasos) {
    const d = diasEntre(fecha, t.fecha);
    if (d <= VENTANA_DIAS && (!mejor || d < diasEntre(fecha, mejor.fecha))) mejor = t;
  }
  return mejor;
}

/**
 * Elige el jugador de Transfermarkt: mismo día de nacimiento y alguna palabra
 * del nombre en común. Si nadie comparte nombre pero hay un solo nacido ese
 * día y algún traspaso cae en las mismas fechas, también vale (nombres muy
 * distintos entre fuentes, p. ej. apodos brasileños).
 */
export function elegirCandidato(
  nombre: string,
  candidatos: Candidato[],
  transfers: PlayerTransfer[],
): Candidato | null {
  const mias = new Set(palabrasDeNombre(nombre));
  const porNombre = candidatos.filter((c) => palabrasDeNombre(c.nombre).some((p) => mias.has(p)));
  if (porNombre.length === 1) return porNombre[0];
  if (porNombre.length > 1) return null; // ambiguo: mejor sin precio que con el de otro
  if (candidatos.length === 1 && transfers.some((t) => traspasoCercano(t.date, candidatos[0]))) {
    return candidatos[0];
  }
  return null;
}

/** Pone el precio de Transfermarkt a cada traspaso que no sea cesión ni libre. */
export function aplicarImportes(transfers: PlayerTransfer[], c: Candidato): PlayerTransfer[] {
  return transfers.map((t) => {
    if (esCesionOLibre(t.type)) return t;
    const tm = traspasoCercano(t.date, c);
    return tm ? { ...t, importe: tm.importe } : t;
  });
}

/** Ficha de carrera con los precios de Transfermarkt; si algo falla, tal cual. */
export async function conImportesTransfermarkt(
  extras: PlayerExtras,
  jugador: { nombre: string; nacimiento: string | null } | null,
): Promise<PlayerExtras> {
  if (!jugador?.nacimiento || extras.transfers.length === 0) return extras;
  const nacimiento = jugador.nacimiento.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nacimiento)) return extras;
  const candidatos = await candidatosPorNacimiento(nacimiento);
  const elegido = elegirCandidato(jugador.nombre, candidatos, extras.transfers);
  if (!elegido) return extras;
  return { ...extras, transfers: aplicarImportes(extras.transfers, elegido) };
}
