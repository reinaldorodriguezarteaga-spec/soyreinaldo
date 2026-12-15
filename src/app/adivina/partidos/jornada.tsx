"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { progresoJornada } from "@/lib/quiniela-liga/pronosticos";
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

export function PartidosJornada({ cards, maxPuntos }: { cards: LqMatchCardData[]; maxPuntos: number }) {
  const [guardados, setGuardados] = useState(() => new Set<number>());
  const { hechos, total } = progresoJornada(cards, guardados);
  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-2">
      {total > 0 && (
        <p role="status" className="col-span-full font-semibold tabular-nums">
          <span className="text-accent">{hechos} de {total}</span> pronósticos hechos
        </p>
      )}
      {cards.map(c => (
        <LqMatchCard
          key={c.id}
          match={c}
          maxPuntos={maxPuntos}
          onGuardado={() => setGuardados(prev => prev.has(c.id) ? prev : new Set(prev).add(c.id))}
        />
      ))}
    </div>
  );
}
