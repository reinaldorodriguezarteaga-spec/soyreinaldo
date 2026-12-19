"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CalendarDay, HomeWidgetData } from "@/lib/sports/widget-data";
import { diaMadrid, fusionarParcial, medianocheMadrid, siguienteSaque, vistaHoy } from "@/lib/sports/hoy";
import { Marcadores } from "./HomeMarcadores";
import { detectarGoles, type Lado } from "@/lib/sports/marcadores";
import type { Pronosticos } from "@/lib/sports/marcadores-servidor";
import HomeCalendarView from "@/components/HomeCalendarView";
import HomeFechas from "@/components/HomeFechas";
import { useDirecto } from "@/components/useDirecto";
import type { Seguidos } from "@/lib/favoritos-puros";
import { ponerSoloVivo, useSoloVivo } from "@/lib/filtro-vivo";
import Hora, { diaEn, useZona } from "@/components/Hora";

export default function HomeScoreboardTabs({
  widgetData, calendarDays, errorCalendario, respaldo, pronosticos, ahora, seguidos, hoy,
}: {
  hoy: string;
  widgetData: HomeWidgetData | null;
  calendarDays: CalendarDay[] | null;
  errorCalendario: boolean;
  respaldo: boolean;
  pronosticos: Pronosticos;
  ahora: number;
  seguidos: Seguidos;
}) {
  const router = useRouter();
  const [fecha, setFecha] = useState<string | null>(null);
  const [reloj, setReloj] = useState(ahora);
  useEffect(() => {
    const timer = setInterval(() => setReloj(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  // Fuera de España (18-dic: el dueño en EE. UU. veía «Hoy 19» cuando para
  // él aún era 18), la tira de días y «Hoy» van con el día del aparato.
  // `hoy` (Madrid) sigue mandando en el directo y en las cachés.
  const zona = useZona();
  const hoyVista = diaEn(zona, reloj);
  const fueraDeHora = hoyVista !== hoy;
  const viendoHoy = !fecha || fecha === hoyVista;
  const [base, setBase] = useState(widgetData);
  const [data, setData] = useState(widgetData);
  const [fallo, setFallo] = useState(false);
  const [offline, setOffline] = useState(false);
  const enCurso = useRef(false);
  const ultimoAviso = useRef<number | null>(null);
  if (base !== widgetData) {
    setBase(widgetData);
    const conservar = data && diaMadrid(data.actualizado) === hoy && (!widgetData || (widgetData.parcial && !widgetData.groups.length));
    if (!conservar) setData(widgetData && fusionarParcial(data, widgetData));
    setFallo(!!conservar);
  }

  const refrescar = useCallback(async () => {
    if (document.hidden || enCurso.current || !navigator.onLine) return;
    if (diaMadrid(Date.now()) !== hoy) return router.refresh();
    enCurso.current = true;
    try {
      const res = await fetch("/api/sports/home-widget", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      if (!res.ok) throw new Error();
      const nuevo: HomeWidgetData = await res.json();
      if (!Array.isArray(nuevo.groups)) throw new Error();
      const aviso = ultimoAviso.current;
      setData(prev => {
        if (prev && nuevo.actualizado < prev.actualizado) return prev;
        if (nuevo.parcial && !nuevo.groups.length && prev?.groups.length && diaMadrid(prev.actualizado) === diaMadrid(nuevo.actualizado)) return prev;
        const datos = fusionarParcial(prev, nuevo);
        if (prev?.needsPolling && nuevo.proximoSaque === aviso && !nuevo.needsPolling && nuevo.proximoSaque) {
          return { ...datos, needsPolling: true, finVentana: prev.finVentana };
        }
        return datos;
      });
      setFallo(nuevo.parcial);
    } catch {
      setFallo(true);
    } finally {
      enCurso.current = false;
    }
  }, [hoy, router]);

  const fin = data?.finVentana;
  const saque = siguienteSaque(data, calendarDays, hoy);
  const activo = viendoHoy && !!data?.needsPolling && !offline;
  const conectado = useDirecto(refrescar, { esperaMs: 900, activo });
  useEffect(() => {
    if (!activo || !fin) return;
    const intervalo = setInterval(refrescar, conectado ? 60_000 : 20_000);
    const corte = setTimeout(() => {
      clearInterval(intervalo);
      setData(prev => prev && { ...prev, needsPolling: false, finVentana: null });
    }, Math.max(0, fin - Date.now()));
    return () => { clearInterval(intervalo); clearTimeout(corte); };
  }, [activo, conectado, fin, refrescar]);

  useEffect(() => {
    if (!viendoHoy || !saque || activo || offline) return;
    // Si el reloj local va adelantado, la misma respuesta NS no debe
    // encadenar temporizadores de cero milisegundos.
    if (ultimoAviso.current === saque) return;
    const timer = setTimeout(() => {
      ultimoAviso.current = saque;
      // Aunque la primera petición falle, se conserva la ventana acotada.
      const limite = saque + 3 * 3600_000;
      if (Date.now() < limite) {
        setData(prev => prev && { ...prev, proximoSaque: null, needsPolling: true, finVentana: limite });
      }
      void refrescar();
    }, Math.max(0, saque - Date.now()));
    return () => clearTimeout(timer);
  }, [saque, activo, offline, viendoHoy, refrescar]);

  useEffect(() => {
    const volver = () => {
      setOffline(!navigator.onLine);
      if (document.hidden || !navigator.onLine) return;
      if (errorCalendario || diaMadrid(Date.now()) !== hoy) router.refresh();
      else if (viendoHoy) void refrescar();
    };
    const ahora = Date.now();
    const cambio = setTimeout(volver, diaMadrid(ahora) === hoy ? medianocheMadrid(ahora) - ahora : 0);
    if (!navigator.onLine) volver();
    document.addEventListener("visibilitychange", volver);
    window.addEventListener("online", volver);
    window.addEventListener("offline", volver);
    return () => {
      clearTimeout(cambio);
      document.removeEventListener("visibilitychange", volver);
      window.removeEventListener("online", volver);
      window.removeEventListener("offline", volver);
    };
  }, [errorCalendario, hoy, refrescar, router, viendoHoy]);

  const { calendario, error, vacio } = vistaHoy(data, calendarDays, errorCalendario);

  // Comparar únicamente instantáneas aceptadas tras la fusión de G1.
  const [anterior, setAnterior] = useState(data);
  const [goles, setGoles] = useState(() => new Map<number, Lado[]>());
  if (data !== anterior) {
    setAnterior(data);
    if (anterior && data) {
      const previos = anterior.groups.flatMap(g => [...g.live, ...g.finishedToday]);
      const actuales = data.groups.flatMap(g => [...g.live, ...g.finishedToday]);
      const cambios = detectarGoles(previos, actuales);
      if (cambios.size) setGoles(new Map([...goles, ...cambios]));
    }
  }
  // Un gol en otro campo no debe acortar ni reiniciar los ocho segundos.
  const expirar = useCallback((id: number) => {
    setGoles(prev => {
      const copia = new Map(prev);
      copia.delete(id);
      return copia;
    });
  }, []);

  // Filtro «En vivo» (pastilla EN VIVO): solo lo que está en juego, sin
  // pedir nada nuevo. Se apaga al salir de la portada.
  const soloVivo = useSoloVivo();
  useEffect(() => () => ponerSoloVivo(false), []);
  const vivos = data?.groups.filter(g => g.live.length).map(g => ({ ...g, finishedToday: [] })) ?? [];
  if (soloVivo && viendoHoy) {
    return (
      <Marcadores.Provider value={{ seguidos, ahora: reloj, pronosticos, goles }}>
        <div className="envivo-filtro">
          <div className="envivo-filtro__cab">
            <span><span className="livepulse" /> En juego ahora</span>
            <button type="button" className="backbtn" onClick={() => ponerSoloVivo(false)}>Ver todos</button>
          </div>
          {vivos.length && data ? (
            <HomeCalendarView days={[]} data={{ ...data, groups: vivos }} hoy={hoy} seguidos={seguidos} />
          ) : (
            <p className="panel hfechas__aviso">Ahora mismo no hay partidos en juego.</p>
          )}
        </div>
      </Marcadores.Provider>
    );
  }

  const aviso = error || fallo || offline;
  const enDirecto = data?.groups.flatMap(g => [...g.live, ...g.finishedToday]) ?? [];
  return (
    <Marcadores.Provider value={{ seguidos, ahora: reloj, pronosticos, goles }}>
      {Array.from(goles, ([id, lados]) => <AvisoGol key={id} id={id} lados={lados} expirar={expirar} />)}
      <HomeFechas
        hoy={hoyVista}
        zona={fueraDeHora ? zona : undefined}
        enDirecto={enDirecto}
        seguidos={seguidos}
        elegido={fecha ?? hoyVista}
        cambiarFecha={dia => {
          setFecha(dia === hoyVista ? null : dia);
          if (!viendoHoy && dia === hoyVista) void refrescar();
        }}
      >
        {aviso && (
          <div className="panel hfechas__aviso" role="status">
            {offline ? "Sin conexión." : "No se pudieron actualizar todos los partidos."}{" "}
            {respaldo && "Parte del calendario procede de una copia anterior. "}
            {data && !data.parcial && <>Última actualización del directo a las <Hora fecha={data.actualizado} opciones={{ hour: "2-digit", minute: "2-digit", second: "2-digit" }} />. </>}
            <button type="button" className="backbtn" onClick={() => router.refresh()}>Reintentar</button>
          </div>
        )}
        {!!(calendario.length || data?.groups.length) && (
          <HomeCalendarView days={calendario} data={data} hoy={hoy} seguidos={seguidos} />
        )}
        {!aviso && vacio && <p className="panel hfechas__aviso">Hoy no hay partidos de nuestras competiciones.</p>}
      </HomeFechas>
    </Marcadores.Provider>
  );
}

function AvisoGol({ id, lados, expirar }: { id: number; lados: Lado[]; expirar: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => expirar(id), 8000);
    return () => clearTimeout(timer);
  }, [id, lados, expirar]);
  return null;
}
