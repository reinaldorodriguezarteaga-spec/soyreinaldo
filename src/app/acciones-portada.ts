"use server";

import { pronosticosPortada } from "@/lib/sports/marcadores-servidor";
import { unstable_cache } from "next/cache";
import { COMPETITIONS } from "@/lib/sports/competitions";
import { fixtureLigero, getPartidosDelDia, type DiaPortada } from "@/lib/sports/widget-data";

/** Días hacia atrás y hacia delante que se pueden consultar desde la portada. */
const MARGEN_DIAS = 60;

const cargar = unstable_cache(
  async (dateKey: string, zona: string): Promise<DiaPortada> => {
    const dia = await getPartidosDelDia(COMPETITIONS, dateKey, zona);
    return { ...dia, grupos: dia.grupos.map((g) => ({ ...g, fixtures: g.fixtures.map(fixtureLigero) })) };
  },
  ["portada-dia-v1"],
  { revalidate: 300 },
);

/**
 * Partidos de un día para la tira de fechas de la portada (24-oct). Sale del
 * calendario guardado por el cron: no gasta cuota. Solo fechas razonables
 * (±60 días), para que nadie llene la caché de claves basura.
 */
export async function partidosDelDia(dateKey: string, zona = "Europe/Madrid") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  // El huso del aparato (18-dic): solo nombres IANA válidos, para que nadie
  // llene la caché de claves basura.
  if (zona.length > 40 || !/^[A-Za-z_+\-/0-9]+$/.test(zona)) return null;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zona });
  } catch {
    return null;
  }
  const t = Date.parse(`${dateKey}T12:00:00Z`);
  if (!Number.isFinite(t) || Math.abs(t - Date.now()) > MARGEN_DIAS * 86_400_000) return null;
  const dia = await cargar(dateKey, zona).catch(() => null);
  if (!dia) return null;
  const pronosticos = await pronosticosPortada(dia.grupos.flatMap(g => g.fixtures)).catch(() => ({}));
  return { ...dia, pronosticos };
}
