/**
 * Importes de traspasos: leer el de API-Football ("€ 18.5M", "€ 80K") y
 * escribirlos en español ("18,5 M€", "80 mil €"). Sin dependencias de
 * servidor: lo usa también el componente de cliente `PlayerExtras`.
 */

/** "€ 58M" → 58000000, "€ 80K" → 80000. Lo que no sea un importe → null. */
export function importeDeApi(tipo: string | null | undefined): number | null {
  const m = tipo?.trim().match(/^€\s*([\d.,]+)\s*([MK])?$/i);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  const mult = m[2]?.toUpperCase() === "M" ? 1e6 : m[2]?.toUpperCase() === "K" ? 1e3 : 1;
  return Math.round(n * mult);
}

/** 58000000 → "58 M€", 18600000 → "18,6 M€", 600000 → "600 mil €". */
export function formatoImporte(euros: number): string {
  if (euros >= 1e6) {
    const m = Math.round(euros / 1e5) / 10;
    return `${m.toLocaleString("es-ES", { maximumFractionDigits: 1 })} M€`;
  }
  if (euros >= 1e3) return `${Math.round(euros / 1e3)} mil €`;
  return `${euros} €`;
}

/** Tipos de API-Football que no son una compra: ahí no se pone precio. */
export function esCesionOLibre(tipo: string | null | undefined): boolean {
  return /loan|free|end of career|swap/i.test(tipo ?? "");
}
