import { tool } from "ai";
import { z } from "zod";
import { unstable_cache } from "next/cache";
import { readCache } from "@/lib/sports/sports-cache";
import {
  allFixturesCacheKey,
  standingsCacheKey,
  teamSquadCacheKey,
  type Fixture,
  type SquadPlayer,
  type StandingRow,
} from "@/lib/sports/api-football";
import { COMPETITIONS, COMPETITIONS_BY_SLUG, type Competition } from "@/lib/sports/competitions";
import { clientePublico } from "@/lib/supabase/publico";
import { buscarEquipo, normalizar, type EquipoConocido } from "./equipos";

/**
 * Herramientas del chat. REGLA: solo leen la caché que ya rellenan los crons
 * (`sports_cache`) y la base de datos. Nunca llaman a API-Football: una
 * pregunta no puede gastar cuota (tres incidentes ya).
 *
 * Lo que sale de aquí va al modelo y se cobra por token: todo compacto.
 */

const UN_DIA = 24 * 3600;
/** La caché la renueva el cron; aquí aceptamos datos de hasta 3 días antes
 * que no tener nada (en el peor caso, el modelo dice la fecha del dato). */
const VIEJO_OK = 3 * UN_DIA;

const SLUGS = COMPETITIONS.map((c) => c.slug) as [string, ...string[]];
const LISTA_COMPETICIONES = COMPETITIONS.map((c) => `${c.slug} (${c.name})`).join(", ");

const PUBLIC_LEAGUE_ID = "9f992fa0-5f45-4204-87a7-b4c5feda6ae1";

const fmtFecha = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", {
    timeZone: "Europe/Madrid",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const TERMINADO = new Set(["FT", "AET", "PEN"]);
const EN_JUEGO = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE"]);

type PartidoCompacto = {
  id: number;
  t: number;
  fecha: string;
  local: string;
  visitante: string;
  idLocal: number;
  idVisitante: number;
  goles: string | null;
  estado: "terminado" | "en juego" | "por jugar" | "aplazado";
  ronda: string;
};

function compactar(f: Fixture): PartidoCompacto {
  const s = f.fixture.status.short;
  const estado = TERMINADO.has(s)
    ? "terminado"
    : EN_JUEGO.has(s)
      ? "en juego"
      : s === "PST" || s === "CANC" || s === "ABD"
        ? "aplazado"
        : "por jugar";
  return {
    id: f.fixture.id,
    t: new Date(f.fixture.date).getTime(),
    fecha: fmtFecha(f.fixture.date),
    local: f.teams.home.name,
    visitante: f.teams.away.name,
    idLocal: f.teams.home.id,
    idVisitante: f.teams.away.id,
    goles: f.goals.home == null ? null : `${f.goals.home}-${f.goals.away}`,
    estado,
    ronda: f.league.round,
  };
}

/** Calendario de una competición ya compactado (~40 KB en vez de cientos):
 * se guarda 10 min en la Data Cache para no bajar el JSON entero de
 * Supabase en cada pregunta (el tráfico de salida ya dio un susto en sep). */
const calendario = (c: Competition) =>
  unstable_cache(
    async (): Promise<PartidoCompacto[]> => {
      const todo = await readCache<Fixture[]>(allFixturesCacheKey(c), VIEJO_OK);
      return (todo ?? []).map(compactar).sort((a, b) => a.t - b.t);
    },
    ["chat-calendario", c.slug, String(c.season)],
    { revalidate: 600 },
  )();

const tabla = (c: Competition) =>
  unstable_cache(
    async () => (await readCache<StandingRow[]>(standingsCacheKey(c), VIEJO_OK)) ?? [],
    ["chat-tabla", c.slug, String(c.season)],
    { revalidate: 600 },
  )();

/** Qué equipos juegan qué competiciones de liga (para saber dónde buscar a
 * un equipo sin que el modelo tenga que adivinar la competición). */
const indiceEquipos = unstable_cache(
  async () => {
    const conTabla = COMPETITIONS.filter((c) => c.standingsMode !== "none");
    const filas = await Promise.all(conTabla.map(async (c) => ({ c, rows: await tabla(c) })));
    const equipos = new Map<number, { nombre: string; slugs: string[] }>();
    for (const { c, rows } of filas) {
      for (const r of rows) {
        const e = equipos.get(r.team.id) ?? { nombre: r.team.name, slugs: [] };
        if (!e.slugs.includes(c.slug)) e.slugs.push(c.slug);
        equipos.set(r.team.id, e);
      }
    }
    return [...equipos.entries()].map(([id, v]) => ({ id, ...v }));
  },
  ["chat-indice-equipos"],
  { revalidate: 3600 },
);

async function resolverEquipo(escrito: string) {
  const indice = await indiceEquipos();
  const conocidos: EquipoConocido[] = indice.map((e) => ({ id: e.id, nombre: e.nombre }));
  const e = buscarEquipo(escrito, conocidos);
  return e ? indice.find((x) => x.id === e.id)! : null;
}

/** Ligas donde está el equipo + las copas de su mismo país. */
function competicionesDe(slugs: string[]): Competition[] {
  const ligas = slugs.map((s) => COMPETITIONS_BY_SLUG[s]).filter(Boolean);
  const regiones = new Set(ligas.filter((c) => c.standingsMode === "table").map((c) => c.region));
  const copas = COMPETITIONS.filter((c) => c.standingsMode === "none" && regiones.has(c.region));
  return [...ligas, ...copas];
}

const enlacePartido = (slug: string, id: number) => `/liga/${slug}/partido/${id}`;

export function crearHerramientas(apuntar: (nombre: string) => void) {
  return {
    clasificacion: tool({
      description: `Clasificación actual de una competición. Competiciones: ${LISTA_COMPETICIONES}.`,
      inputSchema: z.object({
        competicion: z.enum(SLUGS).describe("slug de la competición"),
        grupo: z.string().optional().describe("solo en torneos por grupos, p. ej. 'Group A'"),
      }),
      execute: async ({ competicion, grupo }) => {
        apuntar("clasificacion");
        const c = COMPETITIONS_BY_SLUG[competicion];
        let rows = await tabla(c);
        if (grupo) rows = rows.filter((r) => normalizar(r.group ?? "") === normalizar(grupo));
        if (rows.length === 0) return { error: "No tengo la clasificación de esa competición ahora mismo." };
        return {
          competicion: c.name,
          enlace: `/liga/${c.slug}`,
          filas: rows.slice(0, 40).map((r) => ({
            pos: r.rank,
            equipo: r.team.name,
            ...(r.group ? { grupo: r.group } : {}),
            pj: r.all.played,
            g: r.all.win,
            e: r.all.draw,
            p: r.all.lose,
            gf: r.all.goals.for,
            gc: r.all.goals.against,
            pts: r.points,
          })),
        };
      },
    }),

    partidos: tool({
      description:
        "Resultados recientes o próximos partidos de un equipo (en todas sus competiciones) o de una competición entera. Incluye los que se juegan ahora.",
      inputSchema: z.object({
        equipo: z.string().optional().describe("nombre del equipo, p. ej. 'Barcelona'"),
        competicion: z.enum(SLUGS).optional().describe("slug; si no se da y hay equipo, se buscan todas las suyas"),
        tipo: z.enum(["resultados", "proximos"]).describe("resultados = ya jugados o en juego; proximos = por jugar"),
        cuantos: z.number().int().min(1).max(10).default(5),
      }),
      execute: async ({ equipo, competicion, tipo, cuantos }) => {
        apuntar("partidos");
        let idEquipo: number | null = null;
        let comps: Competition[];
        if (equipo) {
          const e = await resolverEquipo(equipo);
          if (!e) return { error: `No encuentro al equipo «${equipo}» en las competiciones que sigue la web.` };
          idEquipo = e.id;
          comps = competicion ? [COMPETITIONS_BY_SLUG[competicion]] : competicionesDe(e.slugs);
        } else {
          comps = [COMPETITIONS_BY_SLUG[competicion ?? "laliga"]];
        }

        const listas = await Promise.all(
          comps.map(async (c) => (await calendario(c)).map((p) => ({ ...p, slug: c.slug, comp: c.name }))),
        );
        let todos = listas.flat();
        if (idEquipo != null) todos = todos.filter((p) => p.idLocal === idEquipo || p.idVisitante === idEquipo);

        const elegidos =
          tipo === "resultados"
            ? todos
                .filter((p) => p.estado === "terminado" || p.estado === "en juego")
                .sort((a, b) => b.t - a.t)
                .slice(0, cuantos)
            : todos
                .filter((p) => p.estado === "por jugar")
                .sort((a, b) => a.t - b.t)
                .slice(0, cuantos);
        if (elegidos.length === 0) return { error: "No tengo partidos que encajen con eso ahora mismo." };
        return {
          partidos: elegidos.map((p) => ({
            competicion: p.comp,
            ronda: p.ronda,
            fecha: p.fecha,
            local: p.local,
            visitante: p.visitante,
            ...(p.goles ? { marcador: p.goles } : {}),
            estado: p.estado,
            enlace: enlacePartido(p.slug, p.id),
          })),
        };
      },
    }),

    plantilla: tool({
      description: "Plantilla de un equipo: jugadores con dorsal, posición y edad, y el enlace a la ficha de cada uno.",
      inputSchema: z.object({ equipo: z.string() }),
      execute: async ({ equipo }) => {
        apuntar("plantilla");
        const e = await resolverEquipo(equipo);
        if (!e) return { error: `No encuentro al equipo «${equipo}».` };
        const jugadores = await readCache<SquadPlayer[]>(teamSquadCacheKey(e.id), 14 * UN_DIA);
        if (!jugadores) return { error: "No tengo la plantilla de ese equipo ahora mismo." };
        const slug = e.slugs[0];
        return {
          equipo: e.nombre,
          enlace: `/liga/${slug}/equipo/${e.id}`,
          jugadores: jugadores.map((j) => ({
            nombre: j.name,
            dorsal: j.number,
            posicion: j.position,
            edad: j.age,
            enlace: `/liga/${slug}/jugador/${j.id}`,
          })),
        };
      },
    }),

    buscar_analisis: tool({
      description:
        "Busca entre mis análisis publicados en la web. Úsala SIEMPRE antes de dar una opinión: mis opiniones salen de aquí.",
      inputSchema: z.object({
        texto: z.string().min(2).describe("palabras clave: jugador, equipo, tema"),
      }),
      execute: async ({ texto }) => {
        apuntar("buscar_analisis");
        // Cualquiera de las palabras, por relevancia (migración 122).
        const { data } = await clientePublico().rpc("buscar_articulos", { p_texto: texto, p_limite: 5 });
        const filas = (data ?? []) as { slug: string; title: string; excerpt: string | null; published_at: string | null }[];
        if (filas.length === 0) return { resultados: [], nota: "No he publicado ningún análisis sobre eso." };
        return {
          resultados: filas.map((a) => ({
            slug: a.slug,
            titulo: a.title,
            resumen: a.excerpt,
            fecha: a.published_at ? new Date(a.published_at).toLocaleDateString("es-ES") : null,
            enlace: `/analisis/${a.slug}`,
          })),
        };
      },
    }),

    leer_analisis: tool({
      description: "Lee uno de mis análisis (por su slug, sacado de buscar_analisis) para responder con lo que pienso.",
      inputSchema: z.object({ slug: z.string() }),
      execute: async ({ slug }) => {
        apuntar("leer_analisis");
        const { data } = await clientePublico()
          .from("articles")
          .select("title, body, published_at")
          .eq("slug", slug)
          .not("published_at", "is", null)
          .maybeSingle();
        if (!data) return { error: "No existe ese análisis." };
        return {
          titulo: data.title,
          fecha: data.published_at ? new Date(data.published_at).toLocaleDateString("es-ES") : null,
          enlace: `/analisis/${slug}`,
          texto: data.body.slice(0, 7000),
        };
      },
    }),

    quiniela: tool({
      description: "Clasificación de mi quiniela pública, «La liga de los conos» (código CONOS), en /adivina.",
      inputSchema: z.object({}),
      execute: async () => {
        apuntar("quiniela");
        const { data } = await clientePublico().rpc("lq_leaderboard", { p_league_id: PUBLIC_LEAGUE_ID });
        const filas = (data ?? []) as { display_name: string; total_points: number; exact_count: number; predictions_made: number }[];
        if (filas.length === 0) return { error: "No puedo ver la clasificación de la quiniela ahora mismo." };
        return {
          enlace: "/adivina/ranking",
          participantes: filas.length,
          top: filas.slice(0, 10).map((f, i) => ({
            pos: i + 1,
            nombre: f.display_name,
            puntos: f.total_points,
            exactos: f.exact_count,
          })),
        };
      },
    }),
  };
}
