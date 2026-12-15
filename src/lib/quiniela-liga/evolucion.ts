export type JornadaPuntos = { matchday: number; puntos: number };

export function evolucion(filas: JornadaPuntos[]) {
  const ordenadas = [...filas].sort((a, b) => a.matchday - b.matchday);
  const maximo = Math.max(0, ...ordenadas.map(f => f.puntos));
  const minimo = Math.min(0, ...ordenadas.map(f => f.puntos));
  const escala = 90 / (maximo - minimo || 1);
  const base = 24 + maximo * escala;
  const barras = ordenadas.map(({ matchday, puntos }) => ({
    jornada: matchday, puntos, alto: Math.abs(puntos) * escala,
    y: base - puntos * escala,
  }));
  return { base, barras };
}
