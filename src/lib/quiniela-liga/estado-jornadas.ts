const SIN_JUGAR = new Set(["PST", "ABD", "CANC"]);

export type PartidoJornada = { matchday: number; finished: boolean; status: string | null };

/** Recibe todos los partidos puntuables, incluidos los que aún no han empezado. */
export function estadoJornadas(partidos: PartidoJornada[]) {
  const porJornada = new Map<number, { total: number; fin: number }>();
  for (const m of partidos) {
    // Aplazados, suspendidos y cancelados no cuentan para cerrar la jornada.
    if (m.status && SIN_JUGAR.has(m.status)) continue;
    const acc = porJornada.get(m.matchday) ?? { total: 0, fin: 0 };
    acc.total += 1;
    if (m.finished) acc.fin += 1;
    porJornada.set(m.matchday, acc);
  }
  const conPartidos = [...porJornada.entries()].filter(([, v]) => v.fin > 0).map(([n]) => n);
  const terminadas = [...porJornada.entries()]
    .filter(([, v]) => v.total > 0 && v.fin === v.total)
    .map(([n]) => n);
  const ultimaTerminada = terminadas.length ? Math.max(...terminadas) : null;
  const ultimaConPartidos = conPartidos.length ? Math.max(...conPartidos) : null;
  return { conPartidos, terminadas, ultimaTerminada, ultimaConPartidos };
}
