"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ocultarCapasFijas } from "@/lib/chat/burbuja";
import BuscadorAbajo from "@/components/BuscadorAbajo";

const PESTANAS = [
  {
    href: "/",
    label: "Partidos",
    activa: (p: string) => p === "/" || p.startsWith("/partido") || p.startsWith("/en-vivo"),
    icono: (
      <>
        {/* Campo visto desde arriba (19-dic): círculo central amplio y
            áreas a los lados; el de antes, tan pequeño, parecía recortado. */}
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M12 5v14M2 9.5h2.5v5H2M22 9.5h-2.5v5H22" />
        <circle cx="12" cy="12" r="3.2" />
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
    href: "/ligas",
    label: "Ligas",
    activa: (p: string) => p.startsWith("/ligas") || p.startsWith("/liga/"),
    icono: (
      <>
        <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
        <path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3.4M17 6h2.5a2.5 2.5 0 0 1-2.6 3.4M12 14v3M8.5 20h7M10 17h4" />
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
 * Encoge la barra al bajar y la recupera al subir (2-nov, «como Instagram»;
 * la quitó el rediseño del 15-dic y el dueño la echó de menos el 18-dic):
 * pone o quita `tabbar-mini` en <html>; el resto es CSS (solo en el modo
 * flotante). Ignora los saltos de menos de `UMBRAL` px para no parpadear, y
 * arriba del todo va siempre grande.
 */
const UMBRAL = 8;
function useEncogerAlBajar(pathname: string) {
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.classList.remove("tabbar-mini");
    let ultima = window.scrollY;
    let pendiente = false;
    const mirar = () => {
      pendiente = false;
      const y = window.scrollY;
      if (y < 40) raiz.classList.remove("tabbar-mini");
      else if (y - ultima > UMBRAL) raiz.classList.add("tabbar-mini");
      else if (ultima - y > UMBRAL) raiz.classList.remove("tabbar-mini");
      else return;
      ultima = y;
    };
    const alDesplazar = () => {
      if (!pendiente) {
        pendiente = true;
        requestAnimationFrame(mirar);
      }
    };
    window.addEventListener("scroll", alDesplazar, { passive: true });
    return () => {
      window.removeEventListener("scroll", alDesplazar);
      raiz.classList.remove("tabbar-mini");
    };
  }, [pathname]);
}

/**
 * Barra de abajo del móvil (18-dic, «como FotMob»): Partidos · Adivina
 * (destacada, donde FotMob pone Noticias) · Ligas · Favoritos y la lupa
 * aparte. Con cinco iba cargada; Análisis y Juegos viven en el menú «Más». La búsqueda se abre
 * desde abajo, donde llega el pulgar, sin cambiar de página.
 */
export default function BarraInferior() {
  const pathname = usePathname() ?? "/";
  const [buscando, setBuscando] = useState(false);
  useEncogerAlBajar(pathname);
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
