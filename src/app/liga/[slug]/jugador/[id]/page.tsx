import ReportarFallo from "@/components/ReportarFallo";
import MasDeSoyReinaldo from "@/components/MasDeSoyReinaldo";
import { Suspense } from "react";
import RendimientoPosicion from "./rendimiento-posicion";
import Eficacia from "./eficacia";
import { DatosPerfil, Rendimiento, ResumenTemporada, totalesDeTemporada } from "@/components/jugador/ficha";
import TemporadaCompeticiones from "./temporada-competiciones";
import PestanasFicha, { type VistaFicha } from "./pestanas-ficha";
import { filasPorFechas, sinDuplicados } from "@/lib/comparador/datos";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  cuotaAgotada,
  frenoActivo,
  getFechasCompeticion,
  getJugadorTemporada,
  getPlayerExtras,
  getPlayerSeasonStats,
  getTemporadasJugador,
  type EstadisticaJugadorApi,
  type PlayerExtras as PlayerExtrasData,
  type PlayerSeason,
} from "@/lib/sports/api-football";
import JsonLd, { absolute } from "@/lib/seo/json-ld";
import { COMPETITIONS_BY_SLUG, type Competition } from "@/lib/sports/competitions";
import PlayerExtras from "@/components/PlayerExtras";
import { conImportesTransfermarkt } from "@/lib/sports/transfermarkt";
import FavoriteStar from "@/components/FavoriteStar";
import { isFavorited } from "@/app/actions/favorites";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}): Promise<Metadata> {
  const { slug, id } = await params;
  const competition = COMPETITIONS_BY_SLUG[slug];
  if (!competition) return {};
  const p = await getPlayerSeasonStats(Number(id), competition).catch(() => null);
  if (!p) return { title: `Jugador · ${competition.name} | Soy Reinaldo` };
  const vigente = p.season === competition.season;
  const temporada = `${p.season}-${String(p.season + 1).slice(2)}`;
  const title = vigente
    ? `${p.name} · ${competition.name}`
    : `${p.name} · ${competition.name} ${temporada}`;
  const description = vigente
    ? `${p.goals} goles y ${p.assists} asistencias de ${p.name} en ${competition.name}.`
    : `${p.goals} goles y ${p.assists} asistencias de ${p.name} en ${competition.name} ` +
      `${temporada}. No consta en la temporada actual.`;
  return {
    title,
    description,
    alternates: { canonical: `/liga/${slug}/jugador/${id}` },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function LigaJugadorPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ temporada?: string; vista?: string }>;
}) {
  const { slug, id } = await params;
  const { temporada: temporadaPedida, vista } = await searchParams;
  const competition: Competition | undefined = COMPETITIONS_BY_SLUG[slug];
  if (!competition) notFound();

  const pid = Number(id);
  if (!Number.isFinite(pid)) notFound();

  const [p, extrasApi, favorited] = await Promise.all([
    getPlayerSeasonStats(pid, competition).catch(() => null),
    getPlayerExtras(pid).catch(
      () => ({ trophies: [], transfers: [] }) as PlayerExtrasData,
    ),
    isFavorited("player", id),
  ]);
  // Precios de los traspasos (Transfermarkt): API-Football casi nunca los da.
  const extras = await conImportesTransfermarkt(
    extrasApi,
    p ? { nombre: p.name, nacimiento: p.birthDate } : null,
  ).catch(() => extrasApi);

  // Temporada en todas las competiciones (4-nov), con selector. Por defecto,
  // la de los datos de la liga. Los torneos de verano (Mundial, Euro…) se
  // juegan con el año siguiente: si existe, se pide también.
  const temporadas = await getTemporadasJugador(pid).catch(() => [] as number[]);
  const pedida = Number(temporadaPedida);
  const temporada =
    Number.isInteger(pedida) && temporadas.includes(pedida) ? pedida : (p?.season ?? competition.season);
  // La anterior, esa y la siguiente: el API etiqueta muchas competiciones
  // con otro año (ver `filasPorFechas`), y cada una se coloca por sus fechas.
  const porTemporada = new Map<number, EstadisticaJugadorApi[]>();
  await Promise.all(
    [temporada - 1, temporada, temporada + 1]
      .filter((t) => t === temporada || temporadas.includes(t))
      .map(async (t) => {
        const r = await getJugadorTemporada(pid, t).catch(() => null);
        porTemporada.set(t, r?.statistics ?? []);
      }),
  );
  const ligas = [...new Set([...porTemporada.values()].flat().map((s) => s.league.id).filter((x): x is number => x != null))];
  const fechas = new Map(
    await Promise.all(ligas.map(async (l) => [l, await getFechasCompeticion(l).catch(() => new Map())] as const)),
  );
  const colocadas = filasPorFechas(porTemporada, temporada, (l, e) => fechas.get(l)?.get(e));
  const filasTemporada = sinDuplicados(colocadas.filas);

  if (!p && extras.trophies.length === 0) {
    if (cuotaAgotada() || frenoActivo()) {
      throw new Error("API-Football sin cuota: ficha no disponible ahora");
    }
    notFound();
  }

  return (
    <main className="page">
      {p && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Person",
            name: p.name,
            ...(p.photo ? { image: p.photo } : {}),
            ...(p.nationality ? { nationality: p.nationality } : {}),
            ...(p.birthDate ? { birthDate: p.birthDate } : {}),
            ...(p.heightCm ? { height: p.heightCm } : {}),
            ...(p.position ? { jobTitle: p.position } : {}),
            // Solo afirmamos el equipo si los datos son de la temporada en
            // curso: publicar en datos estructurados que un jugador milita
            // donde ya no milita es peor que no decir nada.
            ...(p.team && p.season === competition.season
              ? { memberOf: { "@type": "SportsTeam", name: p.team.name } }
              : {}),
            url: absolute(`/liga/${competition.slug}/jugador/${pid}`),
          }}
        />
      )}
      <section className="phero" style={{ paddingBottom: 16 }}>
        <div className="wrap">
          <Link
            href={`/liga/${competition.slug}/buscar`}
            className="eyebrow"
            style={{ display: "inline-block", color: "var(--accent)" }}
          >
            ← Buscar
          </Link>
          <div className="jf-cab">
            {p?.photo && (
              <Image src={p.photo} alt="" width={84} height={84} unoptimized className="jf-cab__foto" />
            )}
            <div style={{ minWidth: 0 }}>
              <div className="jf-cab__nombre">
                <h1 className="phero__title" style={{ fontSize: "clamp(1.8rem,5vw,3rem)", margin: 0 }}>
                  {p?.name ?? "Jugador"}
                </h1>
                <FavoriteStar
                  target={{
                    kind: "player",
                    id: pid,
                    name: p?.name ?? "Jugador",
                    competitionSlug: competition.slug,
                  }}
                  initialFavorited={favorited}
                />
              </div>
              {p?.team && (
                <span className="jf-club">
                  <Image src={p.team.logo} alt="" width={22} height={22} unoptimized />
                  {p.team.name}
                  {p.season !== competition.season && (
                    <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
                      (en {`${p.season}-${String(p.season + 1).slice(2)}`})
                    </span>
                  )}
                </span>
              )}
              {p && p.season !== competition.season && (
                <p style={{ margin: "8px 0 0", fontSize: "0.8rem", color: "var(--text-dim)" }}>
                  Datos de {competition.name} {`${p.season}-${String(p.season + 1).slice(2)}`} · no consta en la
                  temporada actual
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 12 }}>
        <div className="wrap" style={{ maxWidth: 680 }}>
          <PestanasFicha
            inicial={(["perfil", "estadisticas", "carrera"] as const).find((v) => v === vista) ?? "perfil"}
            paneles={[
              {
                clave: "perfil" as VistaFicha,
                nombre: "Perfil",
                contenido: (
                  <>
                    {p && <DatosPerfil p={p} />}
                    {p && (
                      <ResumenTemporada
                        titulo={`${competition.name} ${p.season}-${String(p.season + 1).slice(2)}`}
                        logo={`https://media.api-sports.io/football/leagues/${competition.leagueId}.png`}
                        t={totalesDeTemporada(p)}
                      />
                    )}
                    <Suspense fallback={null}>
                      <RendimientoPosicion jugador={pid} temporada={temporada} />
                    </Suspense>
                  </>
                ),
              },
              {
                clave: "estadisticas" as VistaFicha,
                nombre: "Estadísticas",
                contenido:
                  filasTemporada.length > 0 ? (
                    <TemporadaCompeticiones
                      filas={filasTemporada}
                      temporada={temporada}
                      temporadas={temporadas}
                      aparte={colocadas.aparte}
                      base={`/liga/${competition.slug}/jugador/${pid}`}
                      ligaPagina={competition.leagueId}
                      jugador={p ? { nombre: p.name, foto: p.photo } : undefined}
                    />
                  ) : (
                    p && <SeasonStats p={p} />
                  ),
              },
              ...(extras.trophies.length > 0 || extras.transfers.length > 0
                ? [
                    {
                      clave: "carrera" as VistaFicha,
                      nombre: "Carrera",
                      contenido: <PlayerExtras extras={extras} />,
                    },
                  ]
                : []),
            ]}
          />
          <Suspense fallback={null}>
            <MasDeSoyReinaldo />
          </Suspense>
          <div className="reporte-fila">
            <ReportarFallo variante="boton" texto="¿Algún dato mal? Avísanos" contexto={`Ficha de ${p?.name ?? "jugador"} (${competition.name})`} />
          </div>
        </div>
      </section>
    </main>
  );
}

function SeasonStats({ p }: { p: PlayerSeason }) {
  const t = totalesDeTemporada(p);
  return (
    <Rendimiento t={t} sub={p.team?.name}>
      <Eficacia d={t} />
    </Rendimiento>
  );
}
