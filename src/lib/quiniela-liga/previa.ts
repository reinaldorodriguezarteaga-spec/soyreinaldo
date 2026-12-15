/**
 * Previa automática de un partido de la quiniela: unas frases redactadas con
 * nuestros datos (clasificación, forma, último cara a cara, lo que pronostica la comunidad y
 * si Reinaldo ya ha pronosticado). Aporta texto propio a cada ficha —bueno
 * para Google— y ayuda a decidir el pronóstico. Sin datos, no dice nada:
 * mejor callar que inventar.
 */
import type { StandingRow } from "@/lib/sports/api-football";
import type { FormaEquipo, ResultadoCorto } from "./forma";

// La caché conserva las filas originales, incluida la descripción si viene.
type Fila = StandingRow & { description?: string | null };

export type DatosPrevia = {
  fixtureId: number;
  tabla: { filas: Fila[]; localId: number; visitanteId: number };
  local: string;
  visitante: string;
  formaLocal: FormaEquipo | null;
  formaVisitante: FormaEquipo | null;
  caraACara: {
    fecha: string;
    local: string;
    visitante: string;
    golesLocal: number;
    golesVisitante: number;
  } | null;
  /** Reparto de pronósticos (solo si hay suficientes). */
  comunidad: { total: number; local: number; empate: number; visitante: number } | null;
  /** null: no aplica (es él quien mira o no hay dato). */
  anfitrionHecho: boolean | null;
  anfitrionNombre: string;
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function resumenRacha(racha: ResultadoCorto[]): string | null {
  const n = racha.length;
  if (n === 0) return null;
  // Racha viva: los últimos iguales seguidos (si son 3 o más, es noticia).
  let seguidos = 1;
  while (seguidos < n && racha[n - 1 - seguidos] === racha[n - 1]) seguidos++;
  if (seguidos >= 3) {
    const [uno, varios, seguidas] = {
      V: ["victoria", "victorias", "seguidas"],
      E: ["empate", "empates", "seguidos"],
      D: ["derrota", "derrotas", "seguidas"],
    }[racha[n - 1]];
    return `encadena ${plural(seguidos, uno, varios)} ${seguidas}`;
  }
  const v = racha.filter((r) => r === "V").length;
  const e = racha.filter((r) => r === "E").length;
  const d = racha.filter((r) => r === "D").length;
  const partes = [
    v ? plural(v, "victoria", "victorias") : null,
    e ? plural(e, "empate", "empates") : null,
    d ? plural(d, "derrota", "derrotas") : null,
  ].filter(Boolean) as string[];
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0];
  return `suma ${lista} en ${n === 1 ? "su último partido" : `sus últimos ${n}`}`;
}

function fraseEquipo(nombre: string, f: FormaEquipo | null, variante: number): string | null {
  if (!f) return null;
  const racha = resumenRacha(f.racha);
  const dg =
    f.dg == null
      ? ""
      : f.dg === 0
        ? " (sin diferencia de goles)"
        : ` (${f.dg > 0 ? "+" : ""}${f.dg} de diferencia de goles)`;
  if (f.puesto != null) {
    const verbo = variante === 0 ? "llega" : "marcha";
    return `${nombre} ${verbo} ${f.puesto}º${dg}${racha ? ` y ${racha}` : ""}.`;
  }
  if (racha) return `${nombre} ${racha}.`;
  return null;
}

const puntos = (n: number) => plural(n, "punto", "puntos");
const decimal = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

function rendimiento(nombre: string, fila: Fila, casa: boolean, variante: number): string[] {
  const frases: string[] = [];
  const { played, goals } = fila.all;
  if (played > 0 && Number.isFinite(goals?.for) && Number.isFinite(goals?.against)) {
    const favor = decimal.format(goals.for / played);
    const contra = decimal.format(goals.against / played);
    const goles = favor === "1" ? "gol" : "goles";
    frases.push(variante === 0
      ? `${nombre} marca ${favor} ${goles} por partido y encaja ${contra} de media.`
      : `${nombre} promedia ${favor} ${goles} a favor y ${contra} en contra por partido.`);
  }
  const parcial = casa ? fila.home : fila.away;
  if (parcial && parcial.played > 0 && Number.isInteger(parcial.win)) {
    const lugar = casa ? "En casa" : "A domicilio";
    const sujeto = frases.length ? "" : `${nombre} `;
    const partidos = plural(parcial.played, "partido", "partidos");
    const victorias = plural(parcial.win, "victoria", "victorias");
    frases.push(variante === 0 || parcial.played === 1
      ? `${lugar}, ${sujeto}suma ${victorias} en ${partidos}.`
      : `${lugar}, ${sujeto}ha ganado ${parcial.win} de sus ${partidos}.`);
  }
  return frases;
}

function enDescenso(f: Fila) {
  return /^(relegation|descenso)(?:$|\s*[-:])/i.test(f.description?.trim() ?? "");
}

function panorama(d: DatosPrevia, local: Fila, visitante: Fila, variante: number): string[] {
  if (local.group !== visitante.group || !Number.isFinite(local.points) || !Number.isFinite(visitante.points)) return [];
  const grupo = d.tabla.filas.filter(f => f.group === local.group);
  const distancia = Math.abs(local.points - visitante.points);
  const [primero, segundo] = local.points > visitante.points ? [d.local, d.visitante] : [d.visitante, d.local];
  const lider = grupo.find(f => f.rank === 1);
  const ventaja = lider === local || lider === visitante ? `El líder, ${primero},` : primero;
  const frases = [distancia === 0
    ? `Los dos llegan con ${puntos(local.points)}.`
    : variante === 0 && lider !== local && lider !== visitante
      ? `La diferencia entre ambos es de ${puntos(distancia)}.`
      : `${ventaja} tiene ${puntos(distancia)} de ventaja sobre ${segundo}.`];

  // Solo usamos el corte si conocemos también la fila inmediatamente superior.
  const descenso = grupo.filter(enDescenso).sort((a, b) => a.rank - b.rank)[0];
  const salvo = descenso && grupo.find(f => f.rank === descenso.rank - 1);
  const cercaDelLider: { nombre: string; margen: number }[] = [];
  for (const [nombre, fila] of [[d.local, local], [d.visitante, visitante]] as const) {
    if (descenso && salvo && !enDescenso(salvo)) {
      const dentro = fila.rank >= descenso.rank;
      const margen = dentro ? salvo.points - fila.points : fila.points - descenso.points;
      if (Number.isFinite(salvo.points) && Number.isFinite(descenso.points) && margen >= 0 && margen <= 3) {
        const referencia = dentro ? "el último equipo fuera del descenso" : "el primer equipo en descenso";
        frases.push(margen === 0
          ? `${nombre} está igualado a puntos con ${referencia}.`
          : dentro
            ? `${nombre} está a ${puntos(margen)} del último equipo fuera del descenso.`
            : `${nombre} tiene ${puntos(margen)} de margen sobre el descenso.`);
        continue;
      }
    }
    if (lider && lider !== local && lider !== visitante && Number.isFinite(lider.points)) {
      const margen = lider.points - fila.points;
      if (margen >= 0 && margen <= 6) cercaDelLider.push({ nombre, margen });
    }
  }
  const [a, b] = cercaDelLider;
  if (b && a.margen === b.margen) {
    frases.push(a.margen === 0 ? "Ambos igualan al líder en puntos." : `Ambos están a ${puntos(a.margen)} del liderato.`);
  } else if (b && a.margen && b.margen) {
    frases.push(`${a.nombre} está a ${puntos(a.margen)} del liderato y ${b.nombre}, a ${b.margen}.`);
  } else {
    for (const { nombre, margen } of cercaDelLider) {
      frases.push(margen === 0
        ? `${nombre} está empatado a puntos con el líder.`
        : `${nombre} está a ${puntos(margen)} del liderato.`);
    }
  }
  return frases;
}

/** Un párrafo de forma y tabla y otro de rendimiento y antecedentes. */
export function textoPrevia(d: DatosPrevia): string[] {
  const variante = d.fixtureId % 2;
  const { filas, localId, visitanteId } = d.tabla;
  const local = filas.find(f => f.team.id === localId);
  const visitante = filas.find(f => f.team.id === visitanteId);
  // En copas, cargarForma puede calcular un puesto a partir de las eliminatorias.
  // Sin fila oficial solo nos interesa la racha.
  const forma = (f: FormaEquipo | null, fila?: Fila) =>
    f && !fila ? { ...f, puesto: null, dg: null } : f;
  const inicio = [
    fraseEquipo(d.local, forma(d.formaLocal, local), variante),
    fraseEquipo(d.visitante, forma(d.formaVisitante, visitante), 1 - variante),
  ];
  const frases: string[] = [];
  if (local && visitante && local.all.played > 0 && visitante.all.played > 0) {
    inicio.push(...panorama(d, local, visitante, variante));
  }
  if (local) frases.push(...rendimiento(d.local, local, true, variante));
  if (visitante) frases.push(...rendimiento(d.visitante, visitante, false, 1 - variante));

  if (d.caraACara) {
    const c = d.caraACara;
    const fecha = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(
      new Date(c.fecha),
    );
    frases.push(
      `El último cara a cara, en ${fecha}, terminó ${c.local} ${c.golesLocal}–${c.golesVisitante} ${c.visitante}.`,
    );
  }

  if (d.comunidad && d.comunidad.total > 0) {
    const c = d.comunidad;
    const pct = (n: number) => Math.round((n / c.total) * 100);
    const max = Math.max(c.local, c.empate, c.visitante);
    const empatados = [c.local, c.empate, c.visitante].filter((x) => x === max).length > 1;
    if (empatados) {
      frases.push(`En la liga, la comunidad está dividida (${plural(c.total, "marcador", "marcadores")}).`);
    } else if (max === c.empate) {
      frases.push(`En la liga, el ${pct(c.empate)}% de la comunidad ve empate.`);
    } else {
      const fav = max === c.local ? d.local : d.visitante;
      frases.push(`En la liga, el ${pct(max)}% de la comunidad da ganador a ${fav}.`);
    }
  }

  if (d.anfitrionHecho === true) {
    frases.push(`${d.anfitrionNombre} ya ha dejado su marcador: ¿le ganas?`);
  }
  return [inicio.filter(Boolean).join(" "), frases.join(" ")].filter(Boolean);
}
