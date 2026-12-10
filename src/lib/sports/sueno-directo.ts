/**
 * Sueño del cron del directo (10-dic-2026, recorte de gastos de Vercel).
 *
 * El cron corre cada 15 s y, sin partidos, cada vuelta leía los calendarios
 * de todas las competiciones: ~60 consultas a la Data Cache y a Supabase
 * para acabar casi siempre en «no hay nada». Eran 347.000 llamadas al día,
 * un tercio de los «Observability Events» que cobra Vercel.
 *
 * Ahora, cuando no hay nada cerca, el cron calcula cuándo empieza el primer
 * partido (menos 30 min) y duerme hasta entonces, como mucho DORMIR_MAX_MS:
 * así un partido movido de fecha se ve a los pocos minutos. Mientras
 * duerme solo deja el latido. La memoria es por instancia (Fluid reutiliza
 * la misma entre vueltas); una instancia nueva simplemente mira una vez.
 */
export const DORMIR_MAX_MS = 10 * 60_000;

let dormirHasta = 0;

export function durmiendo(ahora = Date.now()): boolean {
  return ahora < dormirHasta;
}

/** Dormir hasta `despertar` (o DORMIR_MAX_MS como mucho). */
export function dormir(despertar: number, ahora = Date.now()): void {
  dormirHasta = Math.min(despertar, ahora + DORMIR_MAX_MS);
}

export function despertar(): void {
  dormirHasta = 0;
}
