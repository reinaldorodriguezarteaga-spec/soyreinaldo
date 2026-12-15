"use client";
import { medir } from "@/lib/metricas";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import CompartirJornada from "./compartir";
import { balanceJornada } from "@/lib/quiniela-liga/marcadores";
import { primerPendiente, progresoJornada } from "@/lib/quiniela-liga/pronosticos";
import LqMatchCard, { type LqMatchCardData } from "../match-card";

export function TiraJornadas({ active, children }: { active: number; children: ReactNode }) {
  const tira = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = tira.current;
    const chip = nav?.querySelector('[aria-current="page"]');
    if (!nav || !chip) return;
    // El relleno lateral de la lista permite centrar también J1 y J38.
    const centrar = () => {
      const rect = chip.getBoundingClientRect();
      nav.scrollLeft += rect.left - nav.getBoundingClientRect().left + (rect.width - nav.clientWidth) / 2;
    };
    centrar();
    const observer = new ResizeObserver(centrar);
    observer.observe(nav);
    observer.observe(chip);
    return () => observer.disconnect();
  }, [active]);

  return (
    <nav ref={tira} aria-label="Jornadas" className="-mx-6 overflow-x-auto px-6 sm:mx-0 sm:px-0">
      {children}
    </nav>
  );
}

export function PartidosJornada({
  cards, jornada, liga, ligaId, puesto, ranking, children,
}: {
  cards: LqMatchCardData[];
  jornada: number;
  liga: string;
  ligaId?: string;
  puesto: { puesto: number; puntos: number } | null;
  ranking: string;
  children: ReactNode;
}) {
  const [guardados, setGuardados] = useState(() => new Set<number>());
  const [cerrados, setCerrados] = useState(() => new Set<number>());
  const [guardando, setGuardando] = useState(0);
  const partidos = cards.map(c => cerrados.has(c.id) ? { ...c, locked: true } : c);
  const { hechos, total } = progresoJornada(partidos, guardados);
  const pendiente = primerPendiente(partidos, guardados);
  const { exactos } = balanceJornada(cards);

  function continuar() {
    medir("continuar_clic");
    const tarjeta = document.getElementById(`lqmatch-${pendiente}`);
    tarjeta?.querySelector<HTMLInputElement>("input:enabled")?.focus({ preventScroll: true });
    tarjeta?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
    });
  }

  return (
    <>
      <div className="mb-4 flex items-center gap-2 overflow-x-auto text-[0.8125rem] whitespace-nowrap tabular-nums sm:gap-5 sm:text-base">
        <strong className="min-w-14 flex-1 truncate" title={liga}>{liga}</strong>
        <span>{puesto ? `${puesto.puesto}.º · ${puesto.puntos} pts` : "Sin puesto"}</span>
        {total > 0 && <strong role="status" className="text-accent">{hechos} de {total}<span className="sr-only"> hechos</span></strong>}
        {pendiente != null ? (
          <button type="button" className="chip-pill on" onClick={continuar}>Continuar</button>
        ) : <Link className="chip-pill on" href={ranking}>Ver clasificación</Link>}
      </div>
      {children}
      {cards.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <CompartirJornada jornada={jornada} ligaId={ligaId} disabled={!hechos || guardando > 0} />
            {exactos > 0 && <strong className="text-premio">★ {exactos} {exactos === 1 ? "exacto" : "exactos"}</strong>}
          </div>
          <div className="mt-4 grid items-start gap-3 sm:grid-cols-2">
            {partidos.map(c => (
              <LqMatchCard
                key={c.id}
                match={c}
                onGuardando={valor => setGuardando(n => n + (valor ? 1 : -1))}
                onCerrado={() => setCerrados(prev => new Set(prev).add(c.id))}
                onGuardado={() => setGuardados(prev => prev.has(c.id) ? prev : new Set(prev).add(c.id))}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
