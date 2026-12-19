"use client";
import type { CalendarFixture } from "@/lib/sports/widget-data";

import { useContext } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { partidosDelDia } from "@/app/acciones-portada";
import { Grupos, Marcadores, TuPartido } from "./HomeMarcadores";
import type { Fixture } from "@/lib/sports/api-football";
import { TEAM_IDS } from "@/lib/sports/estado-partido";
import type { Pronosticos } from "@/lib/sports/marcadores-servidor";
import { esDeFavoritos, useSoloFavoritos, type Seguidos } from "@/lib/solo-favoritos";
import { estadoDia } from "@/lib/sports/estado-dia";
import InterruptorFavoritos from "./InterruptorFavoritos";
import type { DiaPortada } from "@/lib/sports/widget-data";

/** Días a cada lado de hoy en la tira. */
const DIAS = 14;

const sumarDias = (dateKey: string, n: number) => {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function etiqueta(dateKey: string, hoy: string): { arriba: string; abajo: string } {
  const d = new Date(`${dateKey}T12:00:00Z`);
  const dia = String(d.getUTCDate());
  if (dateKey === hoy) return { arriba: "Hoy", abajo: dia };
  if (dateKey === sumarDias(hoy, -1)) return { arriba: "Ayer", abajo: dia };
  if (dateKey === sumarDias(hoy, 1)) return { arriba: "Mañana", abajo: dia };
  const sem = new Intl.DateTimeFormat("es-ES", { weekday: "short", timeZone: "UTC" }).format(d).replace(".", "");
  return { arriba: sem.charAt(0).toUpperCase() + sem.slice(1), abajo: dia };
}

/**
 * Tira de fechas encima del marcador de la portada (24-oct, pedido del dueño:
 * «complicado revisar los partidos finalizados anteriormente»). En «Hoy» se
 * ve el feed de siempre (directo + próximos días); en cualquier otro día solo
 * cambia la lista: los partidos de ese día por competición, con resultado.
 * Los datos salen del calendario guardado (`partidosDelDia`): sin cuota.
 */
export default function HomeFechas({
  hoy,
  zona,
  enDirecto = [],
  elegido,
  cambiarFecha,
  seguidos,
  children,
}: {
  /** yyyy-mm-dd de hoy: el de Madrid, o el del aparato si está en otro huso. */
  hoy: string;
  /** Solo cuando el aparato está en un huso cuyo día no es el de Madrid
   * (18-dic): entonces «Hoy» también se carga como un día más, contado en
   * ese huso, y el feed de hoy (que es de Madrid) no se usa. */
  zona?: string;
  /** Partidos del directo (en juego y terminados): pisan los del día
   * guardado, para que el marcador siga vivo también en ese modo. */
  enDirecto?: Fixture[];
  elegido: string;
  cambiarFecha: (dia: string) => void;
  seguidos?: Seguidos;
  /** El feed de hoy. */
  children: React.ReactNode;
}) {
  const marcador = useContext(Marcadores);
  const [datos, setDatos] = useState<Partial<Record<string, DiaPortada & { pronosticos: Pronosticos }>>>({});
  const [diaError, setDiaError] = useState<string | null>(null);
  const [soloFav] = useSoloFavoritos();
  const tira = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  // Alto de la cabecera fija: la tira se pega justo debajo.
  const [altoNav, setAltoNav] = useState(72);
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>("nav.nav");
    if (!nav) return;
    const medir = () => setAltoNav(nav.offsetHeight);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(nav);
    return () => ro.disconnect();
  }, []);
  const dias = Array.from({ length: DIAS * 2 + 1 }, (_, i) => sumarDias(hoy, i - DIAS));

  useEffect(() => {
    if ((elegido === hoy && !zona) || elegido === diaError || elegido in datos) return;
    let vigente = true;
    partidosDelDia(elegido, zona)
      .catch(() => null)
      .then((d) => {
        if (!vigente) return;
        if (d) setDatos((prev) => ({ ...prev, [elegido]: d }));
        else setDiaError(elegido);
      });
    return () => {
      vigente = false;
    };
  }, [elegido, hoy, zona, datos, diaError]);

  // Si cambia el huso (o se pasa de Madrid al del aparato al hidratar), lo
  // guardado se contó con otro día: se vuelve a pedir.
  const [zonaDatos, setZonaDatos] = useState(zona);
  if (zonaDatos !== zona) {
    setZonaDatos(zona);
    setDatos({});
    setDiaError(null);
  }

  // El día elegido, siempre centrado en la tira. Moviendo solo la tira
  // (scrollLeft): scrollIntoView también arrastraba la página al cargar.
  const primera = useRef(true);
  useEffect(() => {
    const caja = tira.current;
    const el = caja?.querySelector<HTMLElement>(`[data-dia="${elegido}"]`);
    if (!caja || !el) return;
    const izquierda = el.offsetLeft - (caja.clientWidth - el.clientWidth) / 2; // la tira es el offsetParent
    caja.scrollTo({ left: izquierda, behavior: primera.current ? "auto" : "smooth" });
    primera.current = false;
  }, [elegido]);

  const mover = (n: number) => {
    const i = dias.indexOf(elegido) + n;
    if (i >= 0 && i < dias.length) elegir(dias[i]);
  };

  const feedDeHoy = elegido === hoy && !zona;
  const dia = feedDeHoy ? null : datos[elegido];
  const tieneSeguidos = !!seguidos && seguidos.equipos.length > 0;

  const grupos = (dia?.grupos ?? [])
    .map((g) =>
      soloFav && tieneSeguidos
        ? { ...g, fixtures: g.fixtures.filter((fx) => esDeFavoritos(seguidos!, fx.teams.home.id, fx.teams.away.id)) }
        : g,
    )
    .filter((g) => g.fixtures.length > 0);
  const estado = estadoDia(!!dia, diaError === elegido, grupos.length);
  const cargando = !feedDeHoy && estado === "cargando";

  // Al cambiar de día, la lista del día elegido empieza arriba (24-oct,
  // pedido del dueño: «empieza abajo y hay que subir»). Se coloca DESPUÉS de
  // pintar la lista (al llegar los partidos, el anclaje de scroll del
  // navegador empujaba la página hacia abajo) y sin animación: la web tiene
  // scroll suave y un salto suave se quedaba a medias al cambiar la lista.
  //
  // 15-dic: la primera vez que se abre un día, la lista de hoy (larga) pasa a
  // «Cargando…» (corta) y el anclaje de scroll del navegador, buscando algo
  // de más abajo que mantener quieto, subía la página ~120 px: la tira se
  // quedaba a media pantalla. Ahora, si al pulsar la tira iba pegada bajo la
  // cabecera, se mantiene ahí (en las dos direcciones) hasta que llega la lista.
  const colocar = useRef<"no" | "subir" | "fijar">("no");
  useLayoutEffect(() => {
    if (colocar.current === "no") return;
    const arriba = raiz.current?.getBoundingClientRect().top ?? 0;
    const meta = altoNav + 8;
    if (arriba < altoNav || (colocar.current === "fijar" && Math.abs(arriba - meta) > 2)) {
      window.scrollTo({ top: window.scrollY + arriba - meta, behavior: "instant" });
    }
    if (!cargando) colocar.current = "no";
  }, [elegido, cargando, altoNav]);
  const elegir = (d: string) => {
    const arriba = raiz.current?.getBoundingClientRect().top ?? 0;
    colocar.current = arriba < altoNav + 16 ? "fijar" : "subir";
    setDiaError(null);
    cambiarFecha(d);
  };
  // Los partidos de tus equipos ⭐, los primeros de su competición (como en
  // el feed de hoy). 15-dic: ya no se repiten en un bloque aparte arriba.
  const esFav = (fx: CalendarFixture) =>
    tieneSeguidos && esDeFavoritos(seguidos!, fx.teams.home.id, fx.teams.away.id);
  const vivo = new Map(enDirecto.map(f => [f.fixture.id, f]));
  const partidosDia = grupos.flatMap(g => g.fixtures)
    .map(f => {
      const d = vivo.get(f.fixture.id);
      return d ? { ...f, ...d, competitionLabel: f.competitionLabel, linkSlug: f.linkSlug, dayLabel: undefined } : f;
    })
    .sort((a, b) => Number(esFav(b)) - Number(esFav(a)));
  // Tu partido arriba, como en el feed de hoy, cuando «Hoy» va por día del aparato.
  const destacado = zona && elegido === hoy
    ? partidosDia.find(f => [...(seguidos?.equipos ?? []), TEAM_IDS.barcelona]
        .some(id => f.teams.home.id === id || f.teams.away.id === id))
    : undefined;

  return (
    <div className="space-y-3" style={{ minWidth: 0, overflowAnchor: "none", ["--alto-nav" as string]: `${altoNav}px` }} ref={raiz}>
      <div className="hfechas">
        <button type="button" className="hfechas__flecha" onClick={() => mover(-1)} aria-label="Día anterior">
          ‹
        </button>
        {/* El tablist es solo la tira: las flechas no son pestañas (15-dic). */}
        <div className="hfechas__tira" ref={tira} role="tablist" aria-label="Elegir día">
          {dias.map((d) => {
            const e = etiqueta(d, hoy);
            return (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={d === elegido}
                data-dia={d}
                className={`hfechas__dia${d === elegido ? " is-on" : ""}${d === hoy ? " is-hoy" : ""}`}
                onClick={() => elegir(d)}
              >
                <span>{e.arriba}</span>
                <b>{e.abajo}</b>
              </button>
            );
          })}
        </div>
        <button type="button" className="hfechas__flecha" onClick={() => mover(1)} aria-label="Día siguiente">
          ›
        </button>
      </div>

      {!feedDeHoy && tieneSeguidos && (
        <div style={{ display: "flex" }}>
          <InterruptorFavoritos />
        </div>
      )}
      {feedDeHoy ? (
        children
      ) : cargando ? (
        <p className="panel hfechas__aviso">Cargando partidos…</p>
      ) : estado === "error" ? (
        <p className="panel hfechas__aviso" role="alert">
          No pudimos cargar los partidos{" "}
          <button type="button" className="hfechas__volver" onClick={() => elegir(elegido)}>
            Reintentar
          </button>{" "}
          <button type="button" className="hfechas__volver" onClick={() => elegir(hoy)}>
            Volver a hoy
          </button>
        </p>
      ) : estado === "vacio" ? (
        <p className="panel hfechas__aviso">
          {soloFav && tieneSeguidos ? `Ese día no ${elegido > hoy ? "juega" : "jugó"} ninguno de tus favoritos.` : "Ese día no hay partidos de nuestras competiciones."}{" "}
          <button type="button" className="hfechas__volver" onClick={() => elegir(hoy)}>
            Volver a hoy
          </button>
        </p>
      ) : (
        <Marcadores.Provider value={{ ...marcador, pronosticos: dia?.pronosticos ?? {} }}>
          {destacado && <TuPartido fx={destacado} />}
          <Grupos partidos={partidosDia} />
        </Marcadores.Provider>
      )}
    </div>
  );
}
