export const eventos = [
  "pronostico_guardado", "continuar_clic", "completar_clic",
  "compartir_jornada", "compartir_historia", "compartir_partido",
  "invitar_liga", "clave_leida",
  "lcp_bueno", "lcp_mejorable", "lcp_malo",
  "inp_bueno", "inp_mejorable", "inp_malo",
  "cls_bueno", "cls_mejorable", "cls_malo",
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

export const vitales = ["lcp", "inp", "cls"] as const;
type Vital = typeof vitales[number];

// https://web.dev/articles/defining-core-web-vitals-thresholds
const limites = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25] };

export function eventoVital(nombre: string, valor: number, muestra: number, enviados: ReadonlySet<string>): Evento | undefined {
  if (muestra >= 0.2 || enviados.has(nombre) || !Number.isFinite(valor) || valor < 0) return;
  const vital = vitales.find(v => v.toUpperCase() === nombre);
  if (!vital) return;
  const [bueno, mejorable] = limites[vital];
  return `${vital}_${valor <= bueno ? "bueno" : valor <= mejorable ? "mejorable" : "malo"}`;
}

export type CuentaDiaria = { dia: string; evento: string; n: number };

export function resumenWeb(datos: CuentaDiaria[], hoy: string) {
  const dias = Array.from({ length: 28 }, (_, i) =>
    new Date(Date.parse(hoy) - (27 - i) * 86400000).toISOString().slice(0, 10));
  const cuentas = new Map(datos.map(d => [d.evento + d.dia, d.n]));
  const suma = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  const filas = eventos.map(evento => {
    const serie = dias.map(dia => cuentas.get(evento + dia) ?? 0);
    const actual = suma(serie.slice(-7));
    const anterior = suma(serie.slice(-14, -7));
    const cambio = anterior ? (actual - anterior) * 100 / anterior : actual ? null : 0;
    return { evento, serie, actual, anterior, cambio };
  }).filter(f => f.serie.some(Boolean));
  const velocidad = vitales.map((vital: Vital) => {
    const total = suma(filas.filter(f => f.evento.startsWith(vital + "_")).map(f => f.actual));
    const buenos = filas.find(f => f.evento === vital + "_bueno")?.actual ?? 0;
    return { vital, total, porcentaje: total ? buenos * 100 / total : null };
  });
  return { dias, filas, velocidad };
}
