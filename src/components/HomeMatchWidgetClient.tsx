"use client";
import { Star } from "lucide-react";

import Link from "next/link";
import type { CompetitionGroup, HomeWidgetData } from "@/lib/sports/widget-data";
import CompactMatchRow from "@/components/CompactMatchRow";
import { hrefPartido } from "@/lib/sports/enlaces";
import { esDeFavoritos, useSoloFavoritos, type Seguidos } from "@/lib/solo-favoritos";

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="mono"
      style={{
        color: "var(--text-dim)",
        fontSize: "0.8125rem",
        letterSpacing: "0.03em",
        textTransform: "uppercase",
        margin: "10px 4px 2px",
      }}
    >
      {children}
    </p>
  );
}

/**
 * Desplegable de una competición: resumen (nombre + nº de partidos + pulso
 * si hay algo en vivo) y, dentro, en vivo → hoy → resultados recientes como
 * filas compactas de una línea (`CompactMatchRow`). Cerrado por defecto (con
 * 9 competiciones activas a la vez, abrir todas las que tienen algo en juego
 * saturaba la portada) — el pulso en el resumen ya avisa de qué competición
 * tiene algo en vivo sin necesidad de desplegarla. Sin prop `open` controlada
 * por React: así el toggle manual del usuario no se pisa en cada poll de 30s.
 */
function CompetitionAccordion({ group }: { group: CompetitionGroup }) {
  const { competition, live, finishedToday } = group;
  const total = live.length + finishedToday.length;
  const anyLive = live.length > 0;
  const base = `/liga/${competition.slug}`;

  return (
    <details className="panel" style={{ overflow: "hidden" }}>
      <summary
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "14px 16px",
          cursor: "pointer",
          listStyle: "none",
          userSelect: "none",
        }}
      >
        {anyLive && <span className="livepulse" />}
        <b style={{ flex: 1, minWidth: 0 }} className="truncate">
          {competition.name}
        </b>
        <span className="mono" style={{ color: "var(--text-dim)", fontSize: "0.8125rem" }}>
          {total} partido{total === 1 ? "" : "s"}
        </span>
        {hrefPartido(competition.slug, 0) && (
          <Link
            href={base}
            className="match__when"
            style={{ color: "var(--accent)", textDecoration: "none" }}
            onClick={(e) => e.stopPropagation()}
          >
            Ver todo →
          </Link>
        )}
      </summary>
      <div style={{ borderTop: "1px solid var(--line)", padding: "4px 12px 12px" }}>
        {live.length > 0 && (
          <div>
            <GroupLabel>En juego</GroupLabel>
            <div className="hmrowlist">
              {live.map((fx) => (
                <CompactMatchRow key={fx.fixture.id} fx={fx} href={hrefPartido(competition.slug, fx.fixture.id)} />
              ))}
            </div>
          </div>
        )}
        {finishedToday.length > 0 && (
          <div>
            <GroupLabel>Finalizados hoy</GroupLabel>
            <div className="hmrowlist">
              {finishedToday.map((fx) => (
                <CompactMatchRow key={fx.fixture.id} fx={fx} href={hrefPartido(competition.slug, fx.fixture.id)} />
              ))}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

/** La suscripción vive junto al calendario para compartir los identificadores. */
export default function HomeMatchWidgetClient({
  initial: data,
  liveOnly = false,
  favoriteTeamIds = [],
  seguidos,
}: {
  initial: HomeWidgetData;
  /** true → una sola tarjeta "En vivo" con SOLO los partidos en juego
   * (badge de competición por fila), para incrustar encima del calendario.
   * La portada se encarga de actualizar los datos. */
  liveOnly?: boolean;
  /** Equipos ⭐ del usuario: sus partidos van primero. Se ordena aquí y no
   * en el servidor porque el poll (`/api/sports/home-widget`) es igual para
   * todos y no sabe quién mira. */
  favoriteTeamIds?: number[];
  /** Con el interruptor "Solo favoritos" activo, solo sus partidos. */
  seguidos?: Seguidos;
}) {
  const [soloFav] = useSoloFavoritos();
  const filtrar =
    soloFav && seguidos && seguidos.equipos.length > 0;

  const favs = new Set(favoriteTeamIds);
  // Favorito = partido de un EQUIPO con estrella (17-oct: las ligas
  // llenaban "⭐ Tus favoritos" de partidos que no se buscaban).
  const isFav = (fx: CompetitionGroup["live"][number]) =>
    favs.has(fx.teams.home.id) || favs.has(fx.teams.away.id);
  // sort() es estable: dentro de favoritos y de no favoritos se conserva el
  // orden que ya traía cada lista.
  const favFirst = <T extends { fx: CompetitionGroup["live"][number] }>(rows: T[]) =>
    favs.size === 0 ? rows : [...rows].sort((a, b) => Number(isFav(b.fx)) - Number(isFav(a.fx)));
  const groups =
    favs.size === 0
      ? data.groups
      : [...data.groups].sort(
          (a, b) =>
            Number([...b.live, ...b.finishedToday].some(isFav)) -
            Number([...a.live, ...a.finishedToday].some(isFav)),
        );
  if (groups.length === 0) return null;
  const badgeFor = (fx: CompetitionGroup["live"][number], name: string) =>
    isFav(fx) ? <><Star className="ico-txt" aria-hidden /> {name}</> : name;

  if (liveOnly) {
    const deFav = (r: { fx: CompetitionGroup["live"][number]; competition: { slug: string } }) =>
      !filtrar ||
      esDeFavoritos(seguidos!, r.fx.teams.home.id, r.fx.teams.away.id);
    const liveRows = favFirst(
      groups.flatMap((g) => g.live.map((fx) => ({ fx, competition: g.competition }))),
    ).filter(deFav);
    // Sin la vista de acordeones (las pestañas se retiraron), los
    // resultados de HOY también viven en esta tarjeta — debajo de los
    // partidos en juego.
    const finishedRows = favFirst(
      groups.flatMap((g) => g.finishedToday.map((fx) => ({ fx, competition: g.competition }))),
    ).filter(deFav);
    if (liveRows.length === 0 && finishedRows.length === 0) return null;
    const anyLive = liveRows.length > 0;
    return (
      <div className="panel" style={{ overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px" }}>
          {anyLive && <span className="livepulse" />}
          <b
            className="mono"
            style={{ flex: 1, minWidth: 0, fontSize: "0.8125rem", letterSpacing: "0.03em", textTransform: "uppercase" }}
          >
            {anyLive ? "En vivo" : "Hoy"}
          </b>
          <span className="mono" style={{ color: "var(--text-dim)", fontSize: "0.8125rem" }}>
            {liveRows.length + finishedRows.length} partido
            {liveRows.length + finishedRows.length === 1 ? "" : "s"}
          </span>
        </div>
        <div style={{ borderTop: "1px solid var(--line)", padding: "4px 12px 12px" }}>
          {/* Los favoritos que juegan ahora, con su propio título arriba
              (17-oct): son lo que más interesa y no hay que buscarlos. */}
          {liveRows.some((r) => isFav(r.fx)) && liveRows.some((r) => !isFav(r.fx)) && (
            <GroupLabel><Star className="ico-txt" aria-hidden /> Tus favoritos</GroupLabel>
          )}
          {liveRows.length > 0 && (
            <div className="hmrowlist">
              {liveRows.filter((r) => isFav(r.fx)).map(({ fx, competition }) => (
                <CompactMatchRow
                  key={fx.fixture.id}
                  fx={fx}
                  href={hrefPartido(competition.slug, fx.fixture.id)}
                  badge={badgeFor(fx, competition.name)}
                />
              ))}
            </div>
          )}
          {liveRows.some((r) => isFav(r.fx)) && liveRows.some((r) => !isFav(r.fx)) && (
            <GroupLabel>En juego</GroupLabel>
          )}
          {liveRows.some((r) => !isFav(r.fx)) && (
            <div className="hmrowlist">
              {liveRows.filter((r) => !isFav(r.fx)).map(({ fx, competition }) => (
                <CompactMatchRow
                  key={fx.fixture.id}
                  fx={fx}
                  href={hrefPartido(competition.slug, fx.fixture.id)}
                  badge={badgeFor(fx, competition.name)}
                />
              ))}
            </div>
          )}
          {finishedRows.length > 0 && (
            <div>
              <GroupLabel>Finalizados hoy</GroupLabel>
              <div className="hmrowlist">
                {finishedRows.map(({ fx, competition }) => (
                  <CompactMatchRow
                    key={fx.fixture.id}
                    fx={fx}
                    href={hrefPartido(competition.slug, fx.fixture.id)}
                    badge={badgeFor(fx, competition.name)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <CompetitionAccordion key={g.competition.slug} group={g} />
      ))}
    </div>
  );
}
