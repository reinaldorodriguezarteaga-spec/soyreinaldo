"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type Equipo = { name: string; logo: string };

export default function MarcadorCompacto({ home, away, resultado, texto, tanda, live }: {
  home: Equipo;
  away: Equipo;
  resultado: string;
  texto: string;
  tanda: string | null;
  live: boolean;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const panel = document.getElementById("cabecera-partido");
    const pagina = panel?.closest("main");
    const nav = document.querySelector("nav.nav");
    if (!panel || !pagina) return;
    let observer: IntersectionObserver;
    const medir = () => {
      const alto = Math.ceil(nav?.getBoundingClientRect().height ?? 0);
      pagina.style.setProperty("--alto-nav", `${alto}px`);
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => {
        setVisible(!entry.isIntersecting && entry.boundingClientRect.bottom <= alto);
      }, { rootMargin: `-${alto}px 0px 0px` });
      observer.observe(panel);
    };
    medir();
    const resize = new ResizeObserver(medir);
    if (nav) resize.observe(nav);
    return () => {
      resize.disconnect();
      observer.disconnect();
      pagina.style.removeProperty("--alto-nav");
    };
  }, []);

  if (!visible) return null;
  return (
    <div className="marcador-compacto" aria-hidden="true">
      <span className="truncate text-right">
        {home.name}
      </span>
      <Image src={home.logo} alt="" width={24} height={24} unoptimized />
      <div className="text-center tabular-nums leading-tight">
        <strong className="text-lg leading-none">{resultado}</strong>
        {tanda && <span className="ml-1 text-sm">{tanda}</span>}
        <div className={live ? "text-mal" : "text-text-dim"}>{texto}</div>
      </div>
      <Image src={away.logo} alt="" width={24} height={24} unoptimized />
      <span className="truncate">
        {away.name}
      </span>
    </div>
  );
}
