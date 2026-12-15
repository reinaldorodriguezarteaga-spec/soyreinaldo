const SIN_JUGAR = new Set(["PST", "ABD", "CANC", "SUSP"]);

export type PartidoJornada = { matchday: number; finished: boolean; status: string | null; kickoff_at: string };

/** LaLiga tiene diez cruces por jornada. Sin hora de pitido final, usamos
 * el saque efectivo del último partido acabado, no la fecha de edición. */
function actividad(partidos: PartidoJornada[]) {
  let ultimo = -Infinity;
  let pendientes = false;
  for (const m of partidos) {
    if (SIN_JUGAR.has(m.status ?? "")) continue;
    const fecha = Date.parse(m.kickoff_at);
    if (m.finished && Number.isFinite(fecha)) ultimo = Math.max(ultimo, fecha);
    else pendientes = true;
  }
  const cerrada = partidos.length === 10 && !pendientes && Number.isFinite(ultimo);
  return { ultimo, cerrada };
}

export function cierreJornada(partidos: PartidoJornada[]) {
  const { ultimo, cerrada } = actividad(partidos);
  return cerrada ? ultimo : null;
}

export function estadoJornadas(partidos: PartidoJornada[]) {
  const porJornada = new Map<number, PartidoJornada[]>();
  for (const m of partidos) {
    const grupo = porJornada.get(m.matchday) ?? [];
    grupo.push(m);
    porJornada.set(m.matchday, grupo);
  }
  const jugadas = [...porJornada]
    .map(([n, grupo]) => ({ n, ...actividad(grupo) }))
    .filter(j => Number.isFinite(j.ultimo))
    .sort((a, b) => a.ultimo - b.ultimo || a.n - b.n);
  const conPartidos = jugadas.map(j => j.n);
  const terminadas = jugadas.filter(j => j.cerrada).map(j => j.n);
  return { conPartidos, terminadas, ultimaTerminada: terminadas.at(-1) ?? null, ultimaConPartidos: conPartidos.at(-1) ?? null };
}
