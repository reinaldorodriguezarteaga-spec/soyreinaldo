"use client";
import { Star } from "lucide-react";

import { useState } from "react";
import { delDirecto, tuPartido } from "@/lib/sports/marcadores";
import type { CalendarDay, CalendarFixture, HomeWidgetData } from "@/lib/sports/widget-data";
import { Grupos, TuPartido } from "./HomeMarcadores";
import { esDeFavoritos, useSoloFavoritos, type Seguidos } from "@/lib/solo-favoritos";

/** Nº máximo de días a mostrar de entrada — la sección es una lista
 * cronológica, no un calendario visual; capamos para que no se convierta en
 * un muro cuando hay varias competiciones activas a la vez. */
const MAX_DAYS = 7;

/** En pantallas táctiles la lista va sin scroll propio (ver `.hmcal-scroll`
 * en globals.css) y de entrada solo enseña estos días; el resto, tras
 * "Ver más días". */
const DIAS_MOVIL = 2;

export default function HomeCalendarView({ days, data, hoy, seguidos }: {
  days: CalendarDay[];
  data: HomeWidgetData | null;
  hoy: string;
  seguidos: Seguidos;
}) {
  const [soloFav, setSoloFav] = useSoloFavoritos();
  const tieneSeguidos = seguidos.equipos.length > 0;
  const favorito = (f: CalendarFixture) => esDeFavoritos(seguidos, f.teams.home.id, f.teams.away.id);
  const vivos = data?.groups.flatMap(g => g.live.map(delDirecto)) ?? [];
  const finales = data?.groups.flatMap(g => g.finishedToday.map(delDirecto)) ?? [];
  const destacado = tuPartido([...vivos, ...days.flatMap(d => d.fixtures), ...finales], seguidos.equipos, hoy);
  const visible = (f: CalendarFixture) => !soloFav || !tieneSeguidos || favorito(f);
  // 15-dic (dueño): el partido destacado arriba TAMBIÉN sale en su
  // competición de abajo; si no, «el Barça no aparece en el calendario».
  const incluir = visible;
  const primero = (a: CalendarFixture, b: CalendarFixture) => Number(favorito(b)) - Number(favorito(a));
  const directo = vivos.filter(incluir).sort(primero);
  const terminados = finales.filter(incluir).sort(primero);
  // 15-dic (dueño): con «Hoy» elegido no pueden salir partidos de otros días.
  // El antiguo grupo «Tus favoritos» mezclaba hoy, mañana y pasado; ahora solo
  // aporta los de HOY que no estén ya en el calendario (p. ej. de una liga sin
  // página propia) y los favoritos van primero en cada competición.
  const grupoFav = days[0]?.dateKey === "favoritos" ? days[0].fixtures : [];
  days = days.filter(d => d.dateKey !== "favoritos");
  const enCalendario = new Set(days.flatMap(d => d.fixtures.map(f => f.fixture.id)));
  const favHoy = grupoFav.filter(f => f.dayLabel === "Hoy" && !enCalendario.has(f.fixture.id))
    .map(f => ({ ...f, dayLabel: undefined }));
  if (favHoy.length) {
    const i = days.findIndex(d => d.dateKey === hoy);
    if (i >= 0) days[i] = { ...days[i], fixtures: [...days[i].fixtures, ...favHoy] };
    else days = [{ dateKey: hoy, label: "Hoy", fixtures: favHoy }, ...days];
  }
  days = days.map(d => ({ ...d, fixtures: d.fixtures.filter(incluir).sort(primero) })).filter(d => d.fixtures.length);
  const restDays = days.slice(0, MAX_DAYS);

  // De entrada solo van abiertos "Hoy" y el grupo de favoritos (16-oct,
  // pedido del dueño: los demás días cargaban la portada de partidos que
  // quizá no interesan). "Expandir/Contraer todo" fuerza todos; cambiar el
  // modo remonta las tarjetas vía `key`, así se pueden seguir abriendo o
  // cerrando días sueltos después.
  const [modo, setModo] = useState<"auto" | "todo" | "nada">("auto");
  // Si hoy no se juega nada, se abre el primer día que tenga partidos (25-nov):
  // la portada lleva el calendario arriba y nadie debe llegar a una lista
  // de días cerrados.
  const primerDia = (destacado && visible(destacado)) || directo.length || terminados.length || restDays.some((d) => d.label === "Hoy") ? null : restDays[0]?.dateKey;
  const abierto = (day: CalendarDay) =>
    modo === "todo" ||
    (modo === "auto" &&
      (day.label === "Hoy" || day.dateKey === primerDia));
  const [verMas, setVerMas] = useState(false);
  const hoyPendiente = restDays.find(d => d.dateKey === hoy);
  const primeros = restDays.slice(0, DIAS_MOVIL).filter(d => d.dateKey !== hoy);
  const resto = restDays.slice(DIAS_MOVIL);

  return (
    <div className="space-y-3">
      {destacado && visible(destacado) && <TuPartido fx={destacado} />}
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {tieneSeguidos && (
          <label className="solofav">
            <input
              type="checkbox"
              checked={soloFav}
              onChange={(e) => setSoloFav(e.target.checked)}
            />
            <span>
              <Star size={15} aria-hidden fill={soloFav ? "currentColor" : "none"} className="solofav__estrella" />
              Solo mis favoritos
            </span>
          </label>
        )}
        {days.some(d => d.label !== "Hoy") && <button
          type="button"
          className="backbtn"
          onClick={() => setModo((m) => (m === "todo" ? "nada" : "todo"))}
        >
          {modo === "todo" ? "Contraer todo ▴" : "Expandir todo ▾"}
        </button>}
      </div>

      {/* El calendario tiene su propio scroll.
       *
       * Desplegado entero mide varias pantallas, y eso convertía la portada en
       * un túnel: para llegar a la quiniela, al análisis o a cualquier otra
       * cosa había que recorrerlo entero. Encerrándolo en su caja, quien
       * quiera calendario lo recorre aquí dentro, y quien no, sigue bajando
       * por la página como si no existiera.
       *
       * Sin `overscroll-behavior: contain` a propósito: al llegar al final de
       * la lista el gesto continúa moviendo la página, que es lo que espera
       * cualquiera.
       *
       * En el iPhone eso no pasa (15-oct, app): un gesto que empieza dentro
       * de una caja con scroll se queda rebotando en ella. Por eso en
       * táctil la caja no tiene scroll y los días a partir del tercero
       * esperan detrás de "Ver más días" (CSS `.hmcal-resto--oculto`). */}
      <div className="hmcal-scroll space-y-3">
        {soloFav && tieneSeguidos && !days.length && !directo.length && !terminados.length && !(destacado && visible(destacado)) && (
          <p className="panel" style={{ padding: "14px 16px", color: "var(--text-dim)", fontSize: "0.88rem" }}>
            En los próximos días no juega ninguno de tus favoritos.
          </p>
        )}
        <Grupos partidos={directo} vivo />
        {hoyPendiente && <Grupos partidos={hoyPendiente.fixtures} />}
        {terminados.length > 0 && <div>
          <h3 className="mp-titulo">Finalizados hoy</h3>
          <Grupos partidos={terminados} />
        </div>}
        {primeros.map((day) => (
          <DayCard key={`${day.dateKey}-${modo}`} day={day} open={abierto(day)} />
        ))}
        {resto.length > 0 && (
          <div className={`space-y-3 ${verMas ? "" : "hmcal-resto--oculto"}`}>
            {resto.map((day) => (
              <DayCard key={`${day.dateKey}-${modo}`} day={day} open={abierto(day)} />
            ))}
          </div>
        )}
        {resto.length > 0 && !verMas && (
          <button type="button" className="backbtn hmcal-mas" onClick={() => setVerMas(true)}>
            Ver más días ({resto.length}) ▾
          </button>
        )}
      </div>
    </div>
  );
}

function DayCard({ day, open = true }: { day: CalendarDay; open?: boolean }) {
  return (
    <details className="disclosure mp-dia" open={open}>
      <summary
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "14px 16px",
        }}
      >
        <b
          className="mono"
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: "0.8125rem",
            letterSpacing: "0.03em",
            textTransform: "uppercase",
          }}
        >
          {day.label}
        </b>
        <span className="mono" style={{ color: "var(--text-dim)", fontSize: "0.8125rem" }}>
          {day.fixtures.length} partido{day.fixtures.length === 1 ? "" : "s"}
        </span>
        <span className="chev" style={{ color: "var(--text-dim)" }}>
          ▾
        </span>
      </summary>
      <Grupos partidos={day.fixtures} />
    </details>
  );
}
