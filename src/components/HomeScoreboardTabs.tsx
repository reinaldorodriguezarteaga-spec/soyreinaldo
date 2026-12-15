"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CalendarDay, HomeWidgetData } from "@/lib/sports/widget-data";
import { diaMadrid, fusionarParcial, medianocheMadrid, siguienteSaque, vistaHoy } from "@/lib/sports/hoy";
import HomeMatchWidgetClient from "@/components/HomeMatchWidgetClient";
import HomeCalendarView from "@/components/HomeCalendarView";
import HomeFechas from "@/components/HomeFechas";
import { useDirecto } from "@/components/useDirecto";
import type { Seguidos } from "@/lib/favoritos-puros";

export default function HomeScoreboardTabs({
  widgetData, calendarDays, errorCalendario, respaldo, favoriteTeamIds, seguidos, hoy,
}: {
  hoy: string;
  widgetData: HomeWidgetData | null;
  calendarDays: CalendarDay[] | null;
  errorCalendario: boolean;
  respaldo: boolean;
  favoriteTeamIds: number[];
  seguidos: Seguidos;
}) {
  const router = useRouter();
  const [fecha, setFecha] = useState<string | null>(null);
  const viendoHoy = !fecha || fecha === hoy;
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
  const equipos = new Set(favoriteTeamIds);
  const primero = data?.groups.some(g => g.live.some(f => equipos.has(f.teams.home.id) || equipos.has(f.teams.away.id)));
  const directo = data && data.groups.length > 0 ? (
    <HomeMatchWidgetClient key="directo" initial={data} liveOnly favoriteTeamIds={favoriteTeamIds} seguidos={seguidos} />
  ) : null;
  const aviso = error || fallo || offline;
  return (
    <div aria-label="Marcador y calendario">
      <HomeFechas hoy={hoy} seguidos={seguidos} elegido={fecha ?? hoy} cambiarFecha={dia => {
        setFecha(dia === hoy ? null : dia);
        if (!viendoHoy && dia === hoy) void refrescar();
      }}>
        {aviso && (
          <div className="panel hfechas__aviso" role="status">
            {offline ? "Sin conexión." : "No se pudieron actualizar todos los partidos."}{" "}
            {respaldo && "Parte del calendario procede de una copia anterior. "}
            {data && !data.parcial && <>Última actualización del directo a las {new Date(data.actualizado).toLocaleTimeString("es-ES", { timeZone: "Europe/Madrid" })}. </>}
            <button type="button" className="backbtn" onClick={() => router.refresh()}>Reintentar</button>
          </div>
        )}
        {calendario.length ? (
          <HomeCalendarView days={calendario} liveContent={directo} vivoPrimero={primero} seguidos={seguidos} />
        ) : directo}
        {!aviso && vacio && <p className="panel hfechas__aviso">Hoy no hay partidos de nuestras competiciones.</p>}
      </HomeFechas>
    </div>
  );
}
