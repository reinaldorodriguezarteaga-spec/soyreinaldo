import { aligerarDirecto, pronosticosPortada } from "@/lib/sports/marcadores-servidor";
import {
  fixtureLigero as ligero,
  getHomeWidgetData,
  getUpcomingCalendar,
  type FavoriteTeamRef,
} from "@/lib/sports/widget-data";
import { COMPETITIONS, COMPETITIONS_BY_SLUG, FEATURED_TEAMS } from "@/lib/sports/competitions";
import { createClient } from "@/lib/supabase/server";
import HomeScoreboardTabs from "@/components/HomeScoreboardTabs";

/** Equipos favoritos (⭐) del usuario logueado, para la sección "Tus
 * favoritos" del calendario. `ref_id` guarda el id de equipo de
 * API-Football y `link_path` un enlace ya resuelto tipo
 * /liga/laliga/equipo/529 — de ahí sale el slug para enlazar el detalle. */
async function getFavoriteTeams(): Promise<{ favorites: FavoriteTeamRef[]; miEquipo: number | null }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { favorites: [], miEquipo: null };
    const favoritos = supabase
      .from("user_favorites")
      .select("ref_id, link_path")
      .eq("user_id", user.id)
      .eq("kind", "team")
      .order("created_at", { ascending: true })
      // Antes 8: con más equipos ⭐, los últimos no contaban como favoritos
      // en la portada (el City del dueño, el 22.º, no salía en directo, 31-oct).
      // Las llamadas a la API siguen limitadas en `getUpcomingCalendar`.
      .limit(60);
    const principal = supabase
      .from("profiles")
      .select("mi_equipo_id")
      .eq("id", user.id)
      .maybeSingle<{ mi_equipo_id: number | null }>();
    const [{ data }, { data: perfil }] = await Promise.all([favoritos, principal]);
    const favorites = (data ?? [])
      .map((row) => {
        const id = Number(row.ref_id);
        const slug = (row.link_path ?? "").split("/")[2] ?? "";
        return {
          id,
          linkSlug: COMPETITIONS_BY_SLUG[slug] ? slug : "laliga",
        };
      })
      .filter((f) => Number.isFinite(f.id) && f.id > 0);
    // Si ya no lo tiene con estrella, deja de contar como su equipo.
    const id = perfil?.mi_equipo_id ?? null;
    return { favorites, miEquipo: favorites.some((f) => f.id === id) ? id : null };
  } catch {
    return { favorites: [], miEquipo: null };
  }
}

async function calendarioPortada(favorites: FavoriteTeamRef[]) {
  let errorCalendario = false;
  let respaldo = false;
  const calendarRaw = await getUpcomingCalendar(COMPETITIONS, FEATURED_TEAMS, favorites, estado => {
    // «respaldo» solo dice que la API respondió vacío y se usó la última
    // copia buena. Una competición terminada (Libertadores, Liga Argentina…)
    // responde vacío sin fallar: eso no es un error. Los fallos de verdad
    // (red, cuota, caída) llegan sin estado y son los que encienden el aviso
    // (15-dic: el aviso salía siempre en la portada por esto).
    if (estado === "respaldo") respaldo = true;
    else errorCalendario = true;
  }).catch(() => {
    errorCalendario = true;
    return null;
  });
  return { calendarRaw, errorCalendario, respaldo };
}

/**
 * Trae en paralelo los dos datasets de la portada — marcador en vivo/hoy
 * (`getHomeWidgetData`) y calendario de próximos partidos (`getUpcomingCalendar`,
 * útil sobre todo en pretemporada cuando casi todo está parado) — y se los
 * pasa ya resueltos a `HomeScoreboardTabs`, que decide cómo mostrarlos
 * sin duplicar encuentros. Ambas funciones
 * pasan por `unstable_cache`, así que fallar una no debe tumbar la otra.
 */
export default async function HomeScoreboard() {
  // El directo no depende de los favoritos: va en paralelo con ellos.
  const widgetPromise = getHomeWidgetData(COMPETITIONS).catch(() => null);
  const { favorites, miEquipo } = await getFavoriteTeams();
  const [widgetRaw, { calendarRaw, errorCalendario, respaldo }] = await Promise.all([
    widgetPromise,
    calendarioPortada(favorites),
  ]);
  const calendarDays = calendarRaw && calendarRaw.map((d) => ({ ...d, fixtures: d.fixtures.map(ligero) }));

  const [widgetData, pronosticos] = await Promise.all([
    widgetRaw && aligerarDirecto(widgetRaw),
    pronosticosPortada([
      ...(widgetRaw?.groups.flatMap(g => [...g.live, ...g.finishedToday]) ?? []),
      ...(calendarDays?.flatMap(d => d.fixtures) ?? []),
    ]).catch(() => ({})),
  ]);

  const fecha = new Date();
  return (
    <HomeScoreboardTabs
      pronosticos={pronosticos}
      ahora={fecha.getTime()}
      widgetData={widgetData}
      respaldo={respaldo}
      errorCalendario={errorCalendario || !calendarRaw}
      calendarDays={calendarDays}
      seguidos={{ equipos: favorites.map((f) => f.id), miEquipo }}
      hoy={new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(fecha)}
    />
  );
}
