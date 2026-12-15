export const eventos = [
  "pronostico_guardado", "continuar_clic", "completar_clic",
  "compartir_jornada", "compartir_historia", "compartir_partido",
  "invitar_liga", "clave_leida",
] as const;
export type Evento = typeof eventos[number];

export function eventoDe(body: unknown): Evento | undefined {
  if (!body || typeof body !== "object" || !("evento" in body) || Object.keys(body).length !== 1) return;
  return eventos.find(e => e === body.evento);
}

export function medir(evento: Evento) {
  try {
    navigator.sendBeacon("/api/metrica", new Blob([JSON.stringify({ evento })], { type: "application/json" }));
  } catch {
    // La navegación y los guardados nunca dependen de la telemetría.
  }
}

export function admiteMetrica(previas: number, huellas: number) {
  return previas < 60 && (previas > 0 || huellas < 10000);
}
