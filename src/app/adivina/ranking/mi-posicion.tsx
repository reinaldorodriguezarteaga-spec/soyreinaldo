"use client";

import { useEffect, useRef, useState } from "react";

export default function MiPosicion({ puesto, marca }: { puesto: number; marca: string }) {
  const barra = useRef<HTMLDivElement>(null);
  const fila = useRef<HTMLTableRowElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const pie = barra.current;
    const yo = pie?.closest(".ranking")?.querySelector<HTMLTableRowElement>(".board tr.me");
    if (!pie || !yo) return;
    fila.current = yo;
    const nav = document.querySelector("nav.nav");
    let observer: IntersectionObserver;
    const medir = () => {
      const arriba = Math.ceil(nav?.getBoundingClientRect().height ?? 0);
      // El pie incluye el espacio seguro, la barra de la app y el banner si lo hay.
      const abajo = pie.offsetHeight;
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => {
        setVisible(entry.intersectionRatio < 0.5);
      }, { rootMargin: `-${arriba}px 0px -${abajo}px`, threshold: 0.5 });
      observer.observe(yo);
    };
    medir();
    const resize = new ResizeObserver(medir);
    resize.observe(pie);
    if (nav) resize.observe(nav);
    return () => {
      resize.disconnect();
      observer.disconnect();
      fila.current = null;
    };
  }, [puesto, marca]);

  function verFila() {
    fila.current?.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return (
    <div className="ranking__pie" ref={barra} style={{ visibility: visible ? "visible" : "hidden" }}>
      <div className="ranking__posicion">
        <strong className="tabular-nums">Tú · {puesto}.º · {marca}</strong>
        <button type="button" onClick={verFila} aria-label="Ver mi fila en la clasificación">
          Ver
        </button>
      </div>
    </div>
  );
}
