/**
 * Estados de API-Football con los que un partido NO va a tener un resultado
 * normal (o no por ahora). El vigilante no los cuenta como «partido sin
 * marcador»: el backfill no los arregla y el aviso se repetía para siempre
 * (5-dic: el Rayo–Athletic 1570410, interrumpido el 10-oct, en INT y 0-0).
 *
 * El filtro va por el `status` que guarda la ingesta, que es el actual: si
 * uno de estos partidos se reanuda o se juega más tarde, la ingesta le
 * cambia el estado y el vigilante lo vuelve a vigilar con normalidad.
 */
export const ESTADOS_SIN_RESULTADO = [
  "TBD", // fecha u hora por definir
  "PST", // aplazado
  "SUSP", // suspendido
  "INT", // interrumpido
  "ABD", // abandonado
  "CANC", // cancelado
  "AWD", // resuelto en los despachos
  "WO", // incomparecencia
] as const;

/** Filtro para PostgREST: `.not("status", "in", FILTRO_SIN_RESULTADO)`. */
export const FILTRO_SIN_RESULTADO = `(${ESTADOS_SIN_RESULTADO.join(",")})`;

export type PartidoVigilado = {
  status: string | null;
  finished: boolean;
  kickoff_at: string;
};

/**
 * ¿Debería avisar el vigilante de este partido? Sí si empezó antes de
 * `limite`, no está cerrado y su estado no es uno de los que no tendrán
 * resultado normal. Es la misma condición que la consulta del vigilante.
 */
export function faltaMarcador(m: PartidoVigilado, limite: Date): boolean {
  if (m.finished) return false;
  if (m.status && (ESTADOS_SIN_RESULTADO as readonly string[]).includes(m.status)) {
    return false;
  }
  return new Date(m.kickoff_at).getTime() < limite.getTime();
}
