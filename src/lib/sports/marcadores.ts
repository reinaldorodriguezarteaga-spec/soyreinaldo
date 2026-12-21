import type { Fixture } from "./api-football";
import { isFinal, isLive, TEAM_IDS } from "./estado-partido";
import { COMPETITIONS } from "./competitions";
import { diaMadrid } from "./hoy";
import type { CalendarFixture, HomeFixture } from "./widget-data";
import type { Seguidos } from "@/lib/favoritos-puros";

const ligas = new Map(COMPETITIONS.map(c => [c.leagueId, c]));
// La hora del saque se pinta en el huso de quien mira (useZona en el
// cliente); Madrid es lo que sale en el servidor.
const horaEn = (zona: string, ms: number) =>
  new Intl.DateTimeFormat("es-ES", { timeZone: zona, hour: "2-digit", minute: "2-digit" }).format(ms);

export function delDirecto(f: HomeFixture): CalendarFixture {
  return { ...f, competitionLabel: f.competition.name, linkSlug: f.competition.slug };
}

export function agruparCompeticion(partidos: CalendarFixture[]) {
  const grupos = new Map<number, CalendarFixture[]>();
  for (const f of partidos) {
    const id = f.league.id;
    const grupo = grupos.get(id) ?? [];
    grupo.push(f);
    grupos.set(id, grupo);
  }
  return Array.from(grupos, ([id, fixtures]) => ({
    id, fixtures, logo: fixtures[0].league.logo,
    nombre: ligas.get(id)?.name ?? fixtures[0].competitionLabel,
    // El slug para una ficha amistosa puede ser el de la liga del equipo.
    slug: ligas.get(id)?.slug,
  }));
}

const juega = (f: CalendarFixture, id: number) => f.teams.home.id === id || f.teams.away.id === id;

/**
 * El partido del cuadro de arriba (21-dic, pedido del dueño): primero el de
 * "Mi equipo", luego el de los favoritos por orden de estrella y, si no, el
 * del Barça. `partidos` ya son solo los del día que se mira.
 */
export function partidoDestacado(partidos: CalendarFixture[], seguidos: Seguidos) {
  const candidatos = partidos.filter(f => isLive(f) || isFinal(f) || f.fixture.status.short === "NS");
  const orden = [...(seguidos.miEquipo ? [seguidos.miEquipo] : []), ...seguidos.equipos, TEAM_IDS.barcelona];
  for (const id of orden) {
    const partido = candidatos.find(f => juega(f, id));
    if (partido) return partido;
  }
}

/** Lo mismo, quedándose antes con los partidos de hoy en Madrid. */
export function tuPartido(partidos: CalendarFixture[], seguidos: Seguidos, hoy: string) {
  return partidoDestacado(partidos.filter(f => diaMadrid(Date.parse(f.fixture.date)) === hoy), seguidos);
}

export function tituloDestacado(f: CalendarFixture, seguidos: Seguidos) {
  if (seguidos.miEquipo && juega(f, seguidos.miEquipo)) return "★ Tu equipo";
  return seguidos.equipos.some(id => juega(f, id)) ? "★ Tu favorito" : "Partido del día";
}

export type Lado = "home" | "away";
export const lados: Lado[] = ["home", "away"];

export function detectarGoles(antes: Fixture[], ahora: Fixture[]) {
  const previos = new Map(antes.map(f => [f.fixture.id, f.goals]));
  const cambios = new Map<number, Lado[]>();
  for (const f of ahora) {
    const previo = previos.get(f.fixture.id);
    if (!previo) continue;
    const goles = lados.filter(l => (f.goals[l] ?? 0) > (previo[l] ?? 0));
    if (goles.length) cambios.set(f.fixture.id, goles);
  }
  return cambios;
}

export function estadoPartido(f: Fixture, zona = "Europe/Madrid") {
  const { short, elapsed } = f.fixture.status;
  const vivo = isLive(f);
  const fin = isFinal(f);
  const descanso = short === "HT" || short === "BT";
  const texto = fin ? "Fin" : descanso ? "Desc." : short === "P" ? "Pen."
    : vivo ? (elapsed == null ? "Vivo" : elapsed + "′") : horaEn(zona, Date.parse(f.fixture.date));
  const lectura = descanso ? "descanso" : short === "P" ? "penaltis"
    : vivo && elapsed != null ? "minuto " + elapsed : texto;
  const duracion = short === "ET" || short === "BT" ? 120 : 90;
  const progreso = short === "P" ? 1 : Math.max(0, Math.min(1, (elapsed ?? (short === "HT" ? 45 : 0)) / duracion));
  return { vivo, fin, texto, lectura, progreso: vivo ? progreso : 0 };
}

export function falta(ms: number) {
  const minutos = Math.ceil(ms / 60000);
  if (minutos >= 2880) return Math.floor(minutos / 1440) + " d";
  if (minutos < 60) return minutos + " min";
  return Math.floor(minutos / 60) + " h" + (minutos % 60 ? " " + minutos % 60 + " min" : "");
}
