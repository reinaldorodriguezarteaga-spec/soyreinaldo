import { puntosPronostico, tipoAcierto, type Baremo, type Marcador } from "./scoring";

type Partido = {
  prediction: Marcador | null;
  counts_for_scoring: boolean;
  finished: boolean;
  score_home: number | null;
  score_away: number | null;
};

export function resultadoJornada(m: Partido, baremo: Baremo | null) {
  const oficial = m.finished && m.score_home != null && m.score_away != null
    ? { home: m.score_home, away: m.score_away } : null;
  const points = baremo && m.counts_for_scoring && oficial && m.prediction ? puntosPronostico(m.prediction, oficial, baremo) : null;
  const tipo = points != null && oficial && m.prediction ? tipoAcierto(m.prediction, oficial) : null;
  return { oficial, points, tipo } as const;
}

export function balanceJornada(partidos: { points: number | null; tipo?: ReturnType<typeof tipoAcierto> | null }[]) {
  const puntos = partidos.flatMap(p => p.points == null ? [] : [p.points]);
  return {
    total: puntos.length ? puntos.reduce((a, b) => a + b, 0) : null,
    exactos: partidos.filter(p => p.tipo === "exacto").length,
  };
}
