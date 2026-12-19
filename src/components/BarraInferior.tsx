"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ocultarCapasFijas } from "@/lib/chat/burbuja";
import BuscadorAbajo from "@/components/BuscadorAbajo";

const PESTANAS = [
  {
    href: "/",
    label: "Inicio",
    activa: (p: string) => p === "/",
    icono: <path strokeLinejoin="round" d="M3 10 12 2l9 8v11h-7v-7h-4v7H3z" />,
  },
  {
    href: "/analisis",
    label: "Análisis",
    activa: (p: string) => p.startsWith("/analisis"),
    icono: (
      <>
        <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
        <path d="M18 14h-8M15 18h-5M10 6h8v4h-8z" />
      </>
    ),
  },
  {
    href: "/adivina",
    // El juego es «Adivina el marcador» (termino.ts); no cabe entero.
    label: "Adivina",
    activa: (p: string) => p.startsWith("/adivina") || p.startsWith("/quiniela") || p.startsWith("/mi-jornada") || p.startsWith("/mi-temporada"),
    icono: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h3M8 12h3M8 16h3M14.5 8l1 1 2-2M14.5 12l1 1 2-2" />
      </>
    ),
  },
  {
    href: "/juegos",
    label: "Juegos",
    activa: (p: string) => p.startsWith("/juegos") || p.startsWith("/reto"),
    icono: (
      <>
        <rect x="2.5" y="7" width="19" height="11" rx="5.5" />
        <path d="M7 11v3M5.5 12.5h3" />
        <circle cx="15.5" cy="11.5" r="0.9" fill="currentColor" />
        <circle cx="17.5" cy="13.8" r="0.9" fill="currentColor" />
      </>
    ),
  },
  {
    href: "/favoritos",
    label: "Favoritos",
    activa: (p: string) => p.startsWith("/favoritos"),
    icono: <path strokeLinejoin="round" d="M12 2.5l2.9 6.6 7.1.7-5.4 4.8 1.6 7-6.2-3.8-6.2 3.8 1.6-7-5.4-4.8 7.1-.7z" />,
  },
];

/**
 * Barra de abajo del móvil (18-dic, «como FotMob»): cinco secciones con
 * Adivina en el centro, destacada, y la lupa aparte. La búsqueda se abre
 * desde abajo, donde llega el pulgar, sin cambiar de página.
 */
export default function BarraInferior() {
  const pathname = usePathname() ?? "/";
  const [buscando, setBuscando] = useState(false);
  if (ocultarCapasFijas(pathname)) return null;

  return (
    <>
      <nav className="tabbar" aria-label="Secciones">
        <div className="tabbar__grupo">
          {PESTANAS.map(t => {
            const activa = t.activa(pathname);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={[activa && "is-on", t.href === "/adivina" && "tabbar__centro"].filter(Boolean).join(" ") || undefined}
                aria-current={activa ? "page" : undefined}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  {t.icono}
                </svg>
                <span>{t.label}</span>
              </Link>
            );
          })}
        </div>
        <button
          type="button"
          className="tabbar__buscar"
          aria-label="Buscar equipo o jugador"
          aria-expanded={buscando}
          onClick={() => setBuscando(true)}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
          </svg>
          <span>Buscar</span>
        </button>
      </nav>
      {buscando && <BuscadorAbajo onCerrar={() => setBuscando(false)} />}
    </>
  );
}
