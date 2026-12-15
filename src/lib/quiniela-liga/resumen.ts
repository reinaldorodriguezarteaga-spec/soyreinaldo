import { ANFITRION_ID } from "./anfitrion";
import { LOCK_LEAD_MS, limiteInicio } from "./pronosticos";

type Partido = { inicio: number; estado: string; directo: boolean };

export function modoPortada({ partido, ahora }: { partido: Partido | null; ahora: number }) {
  if (!partido) return "B";
  if (partido.directo) return "A";
  if (!["NS", "FT", "AET", "PEN"].includes(partido.estado)) return "B";
  // De 3 h antes del saque a ~3 h después del final (saque + 5 h).
  const h = (partido.inicio - ahora) / 3_600_000;
  return h <= 3 && h >= -5 ? "A" : "B";
}

export function pendientesDeJornada(
  partidos: { kickoff_at: string; lq_predictions: unknown[] }[], ahora: number,
) {
  const pendientes = partidos
    .filter(p => !p.lq_predictions.length)
    .map(p => Date.parse(p.kickoff_at))
    .filter(inicio => inicio > limiteInicio(ahora));
  if (!pendientes.length) return null;
  const minutos = Math.ceil((Math.min(...pendientes) - LOCK_LEAD_MS - ahora) / 60000);
  const plazo = minutos < 60 ? minutos + " min"
    : minutos < 48 * 60 ? Math.floor(minutos / 60) + " h"
    : Math.floor(minutos / 1440) + " días";
  return { faltan: pendientes.length, plazo };
}

type Fila = { user_id: string; total_points: number };

export function posicion(filas: Fila[], id: string) {
  const i = filas.findIndex(f => f.user_id === id);
  if (i < 0) return null;
  const puntos = filas[i].total_points;
  const rei = filas.find(f => f.user_id === ANFITRION_ID && id !== ANFITRION_ID);
  const d = rei ? puntos - rei.total_points : null;
  const diferencia = d == null ? null : d > 0 ? `+${d} a Reinaldo`
    : d < 0 ? `a ${-d} de Reinaldo` : "empatado con Reinaldo";
  return { puesto: i + 1, total: filas.length, puntos, diferencia };
}

export function datoCarnet(n: number, total: number, etiqueta: "exactos" | "aciertos") {
  const texto = n === 1 ? etiqueta.slice(0, -1) : etiqueta;
  return `${n} ${texto} de ${total}` + (total >= 10 ? ` · ${Math.round(n * 100 / total)} %` : "");
}

export type ComunidadPartido = {
  total: number; local: number; empate: number; visitante: number;
  marcador: string | null; marcador_n: number | null;
};

const MIN_PARA_COMUNIDAD = 3;

// Restos mayores. Los empates se determinan por votos, antes del redondeo.
export function repartoAficion(c: ComunidadPartido) {
  const votos = [c.local, c.empate, c.visitante];
  const partes = votos.map(n => Math.floor(n * 100 / c.total));
  const orden = votos.map((n, i) => ({ i, resto: n * 100 % c.total })).sort((a, b) => b.resto - a.resto);
  const faltan = 100 - partes.reduce((a, b) => a + b, 0);
  for (const { i } of orden.slice(0, faltan)) partes[i]++;
  const igualdad = votos.filter(n => n === Math.max(...votos)).length > 1;
  return { partes, igualdad };
}

export function tendencia(c: ComunidadPartido | null) {
  if (!c || c.total < MIN_PARA_COMUNIDAD) return "—";
  if (c.marcador && (c.marcador_n ?? 0) >= 2) return c.marcador.replace("-", "–");
  const { partes, igualdad } = repartoAficion(c);
  return partes.map(n => n + "%").join(" ") + (igualdad ? " · igualados" : "");
}

export function lineaAficion(c: ComunidadPartido | undefined, local: string, visitante: string) {
  if (!c || c.total < MIN_PARA_COMUNIDAD) return null;
  const { partes: [uno, x, dos], igualdad } = repartoAficion(c);
  const reparto = `${uno} % ${local} · ${x} % empate · ${dos} % ${visitante}`;
  const repetido = c.marcador && (c.marcador_n ?? 0) >= 2
    ? ` · lo más repetido: ${c.marcador} (${c.marcador_n} de ${c.total})` : "";
  return `La afición (${c.total} votos)${igualdad ? " · empate en cabeza" : ""}: ${reparto}${repetido}`;
}
