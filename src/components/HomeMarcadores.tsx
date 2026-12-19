"use client";

import Image from "next/image";
import Link from "next/link";
import { createContext, useContext } from "react";
import { useZona } from "@/components/Hora";
import { ANFITRION_NOMBRE } from "@/lib/quiniela-liga/anfitrion";
import { esDeFavoritos, type Seguidos } from "@/lib/favoritos-puros";
import { hrefPartido } from "@/lib/sports/enlaces";
import { agruparCompeticion, estadoPartido, falta, lados, type Lado } from "@/lib/sports/marcadores";
import type { Pronosticos } from "@/lib/sports/marcadores-servidor";
import type { FixtureGoal } from "@/lib/sports/api-football";
import { nombreCorto } from "@/lib/sports/nombres";
import type { CalendarFixture } from "@/lib/sports/widget-data";

type Datos = {
  seguidos: Seguidos;
  ahora: number;
  pronosticos: Pronosticos;
  goles: Map<number, Lado[]>;
};

export const Marcadores = createContext<Datos>({
  seguidos: { equipos: [] }, ahora: 0, pronosticos: {}, goles: new Map(),
});

function Pronostico({ fx }: { fx: CalendarFixture }) {
  const { ahora, pronosticos } = useContext(Marcadores);
  const p = pronosticos[fx.fixture.id];
  if (!p) return null;
  if (!p.mio && p.cierre > ahora && fx.fixture.status.short === "NS") {
    return <div className="mp-pron">
      <Link prefetch={false} href="/adivina/partidos">Sin pronóstico · cierra en {falta(p.cierre - ahora)}</Link>
    </div>;
  }
  return <div className="mp-pron">
    <span>Tú {p.mio ?? "—"}</span>
    <span>{ANFITRION_NOMBRE} {p.anfitrion}</span>
    <span>Afición {p.aficion}</span>
  </div>;
}

function Minuto({ estado }: { estado: ReturnType<typeof estadoPartido> }) {
  return <span className="mp-min">
    <span className="livepulse" /> {estado.texto}
    <span className="mp-barra"><i style={{ width: estado.progreso * 100 + "%" }} /></span>
  </span>;
}

function Equipo({ fx, lado, grande = false }: { fx: CalendarFixture; lado: Lado; grande?: boolean }) {
  const equipo = fx.teams[lado];
  const size = grande ? 52 : 22;
  const rojas = fx.ev?.reds.filter(r => r.teamId === equipo.id) ?? [];
  return <span className="mp-equipo">
    {equipo.logo && <Image src={equipo.logo} width={size} height={size} alt="" unoptimized />}
    <span>{equipo.name}</span>
    {rojas.length > 0 && <span className="mp-roja" title={rojas.map(r => r.player).join(", ")} aria-label={rojas.length + " expulsiones"}>{rojas.length > 1 && rojas.length}</span>}
  </span>;
}

/** Goles de un lado, con el nombre corto y los del mismo jugador juntos
 * («Ronaldo 66′ 82′»). El autogol cuenta para el equipo al que sube. */
function golesDe(goles: FixtureGoal[]) {
  const porJugador = new Map<string, string[]>();
  for (const g of goles) {
    const marca = (g.minute == null ? "" : g.minute + "′")
      + (g.detail === "Penalty" ? " (p)" : g.detail === "Own Goal" ? " (p. p.)" : "");
    const quien = nombreCorto(g.player);
    porJugador.set(quien, [...(porJugador.get(quien) ?? []), marca]);
  }
  return [...porJugador].map(([quien, marcas]) => [quien, ...marcas.filter(Boolean)].join(" ")).join(" · ");
}

/** Goleadores separados por equipo, con su escudo (el dueño, 17-dic: «los
 * goleadores no se distinguen» cuando iban todos en una sola línea). */
function Goleadores({ fx }: { fx: CalendarFixture }) {
  const goles = fx.ev?.goals;
  if (!goles?.length) return null;
  const grupos = lados
    .map(l => ({ l, equipo: fx.teams[l], texto: golesDe(goles.filter(g => g.teamId === fx.teams[l].id)) }))
    .filter(g => g.texto);
  if (!grupos.length) return null;
  return <div className="mp-autores">
    {grupos.map(({ l, equipo, texto }) => <span key={l} className="mp-autores__lado" data-lado={l} title={equipo.name + ": " + texto}>
      {equipo.logo && <Image src={equipo.logo} width={13} height={13} alt="" unoptimized />}
      <span><span className="sr-only">Goles de {equipo.name}: </span>{texto}</span>
    </span>)}
  </div>;
}

function enlace(fx: CalendarFixture) {
  return fx.linkSlug && hrefPartido(fx.linkSlug, fx.fixture.id);
}

function Fila({ fx }: { fx: CalendarFixture }) {
  const { seguidos, goles } = useContext(Marcadores);
  const zona = useZona();
  const gol = goles.get(fx.fixture.id);
  const { home, away } = fx.teams;
  const favorito = esDeFavoritos(seguidos, home.id, away.id);
  const estado = estadoPartido(fx, zona);
  const juega = estado.fin || estado.vivo;
  const href = enlace(fx);
  // En el mismo orden que se ve (hora o minuto, y luego los equipos): el
  // nombre accesible debe empezar por el texto visible (Lighthouse, 15-dic).
  const etiqueta = (fx.dayLabel ? [fx.dayLabel, estado.lectura] : [estado.lectura])
    .concat(lados.map(l => fx.teams[l].name + (juega ? " " + (fx.goals[l] ?? "—") : ""))).join(", ");
  const contenido = <>
    <span className="mp-estado">
      {fx.dayLabel && <small>{fx.dayLabel}</small>}
      {estado.vivo ? <Minuto estado={estado} /> : estado.fin ? estado.texto : <b>{estado.texto}</b>}
    </span>
    {lados.map(l => {
      const tantos = fx.goals[l];
      const rival = fx.goals[l === "home" ? "away" : "home"];
      const diferencia = tantos != null && rival != null ? tantos - rival : 0;
      return <span key={l} className={`mp-linea ${diferencia > 0 ? "mp-gana" : diferencia < 0 ? "mp-pierde" : ""}`}>
        <Equipo fx={fx} lado={l} />
        {juega && <span className={gol?.includes(l) ? "mp-marca mp-gol" : "mp-marca"}>{tantos ?? "—"}</span>}
      </span>;
    })}
    {gol && <span className="mp-grito">¡GOL!</span>}
  </>;
  return <div className={`mp-fila${estado.vivo ? " mp-vivo" : ""}${favorito ? " mp-fav" : ""}`}>
    {href ? <Link className="mp-partido" href={href} prefetch={false} aria-label={etiqueta}>{contenido}</Link>
      : <div className="mp-partido">{contenido}</div>}
    {estado.vivo ? <div className="mp-eventos"><Goleadores fx={fx} /></div> : <Goleadores fx={fx} />}
    <Pronostico fx={fx} />
  </div>;
}

export function TuPartido({ fx }: { fx: CalendarFixture }) {
  const { ahora, goles, seguidos } = useContext(Marcadores);
  const zona = useZona();
  const gol = goles.get(fx.fixture.id);
  const estado = estadoPartido(fx, zona);
  const href = enlace(fx);
  const espera = Date.parse(fx.fixture.date) - ahora;
  const favorito = esDeFavoritos(seguidos, fx.teams.home.id, fx.teams.away.id);
  return <section className="mp-destacado">
    <header><b>{favorito ? "★ Tu equipo" : "Partido del día"}</b><span>{fx.competitionLabel}</span></header>
    <div className="mp-duelo">
      <Equipo fx={fx} lado="home" grande />
      <div>
        <div className="mp-resultado">
          {estado.fin || estado.vivo ? <>
            <span className={gol?.includes("home") ? "mp-gol" : ""}>{fx.goals.home ?? "—"}</span>
            {" – "}
            <span className={gol?.includes("away") ? "mp-gol" : ""}>{fx.goals.away ?? "—"}</span>
          </> : estado.texto}
        </div>
        {estado.vivo ? <Minuto estado={estado} /> : estado.fin ? "Fin" : espera > 0 ? "en " + falta(espera) : "Por empezar"}
        {gol && <span className="mp-grito">¡GOL!</span>}
      </div>
      <Equipo fx={fx} lado="away" grande />
    </div>
    {estado.vivo ? <div className="mp-eventos"><Goleadores fx={fx} /></div> : <Goleadores fx={fx} />}
    <Pronostico fx={fx} />
    {href && <Link href={href} prefetch={false}>Ver partido →</Link>}
  </section>;
}

export function Grupos({ partidos, vivo = false }: { partidos: CalendarFixture[]; vivo?: boolean }) {
  if (!partidos.length) return null;
  const grupos = vivo ? [{ id: "vivo", nombre: "En juego", fixtures: partidos, logo: "", slug: null }]
    : agruparCompeticion(partidos);
  return grupos.map(({ id, nombre, fixtures, logo, slug }) => (
    <section key={id} className={vivo ? "mp-grupo mp-directo" : "mp-grupo"}>
      <header>
        {vivo && <span className="livepulse" />}
        {logo && <Image src={logo} alt="" width={20} height={20} unoptimized />}
        <b>{nombre}</b>
        <span>{fixtures.length} partido{fixtures.length !== 1 && "s"}</span>
        {slug && <Link prefetch={false} href={`/liga/${slug}`}>Ver todo →</Link>}
      </header>
      {fixtures.map(fx => <Fila key={fx.fixture.id} fx={fx} />)}
    </section>
  ));
}
