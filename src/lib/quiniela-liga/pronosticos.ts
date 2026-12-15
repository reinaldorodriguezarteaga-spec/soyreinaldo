export const LOCK_LEAD_MS = 30 * 60 * 1000;

/** Solo se puede jugar si el inicio es estrictamente posterior a este límite. */
export function limiteInicio(ahora: number) {
  return ahora + LOCK_LEAD_MS;
}

type Partido = { id: number; locked: boolean; prediction: { home: number; away: number } | null };

export function progresoJornada(partidos: Partido[], guardados: ReadonlySet<number>) {
  let hechos = 0;
  let total = 0;
  for (const partido of partidos) {
    // Conservamos los ya jugados, pero no pedimos completar uno que se cerró en blanco.
    const hecho = partido.prediction != null || guardados.has(partido.id);
    if (hecho) hechos++;
    if (hecho || !partido.locked) total++;
  }
  return { hechos, total };
}

export function primerPendiente(partidos: Partido[], guardados: ReadonlySet<number>) {
  return partidos.find(p => !p.locked && !p.prediction && !guardados.has(p.id))?.id;
}
