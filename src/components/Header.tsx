"use client";

import { MessageCircle } from "lucide-react";
import { ocultarBurbuja } from "@/lib/chat/burbuja";
import BackButton from "@/components/BackButton";
import CompeticionesMenu from "@/components/CompeticionesMenu";
import Link from "next/link";
import HeaderSearch from "@/components/HeaderSearch";
import { usePathname } from "next/navigation";
import { Suspense, use, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import UserMenu from "./UserMenu";
import MenuMas from "@/components/MenuMas";
import { alternarSoloVivo, useSoloVivo } from "@/lib/filtro-vivo";
import { T } from "@/components/EnApp";

const PRODUCTOS = [
  {
    href: "/asesorias",
    label: "Asesoría 1:1",
    desc: "Sesión 1:1 para impulsar tus redes — 75€",
  },
  {
    href: "/camisetas",
    label: "Camisetas",
    desc: "Tienda partner con tu código de descuento",
  },
];

const NAV_LINKS = [
  { href: "/analisis", label: "Análisis" },
  { href: "/juegos", label: "Juegos" },
  { href: "/adivina", label: "Adivina el marcador" },
];

/** Las tres pizarras (22-oct, pedido del dueño: no se distinguían). Van
 * entre Análisis y Juegos. */
const PIZARRAS = [
  { href: "/pizarra", label: "Pizarra táctica", desc: "Monta los onces, mueve jugadores y anima la jugada" },
  { href: "/pizarra/fotos", label: "Analiza tu jugada", desc: "Marca fotos y fotogramas de vídeo del partido real" },
  { href: "/pizarra/comunidad", label: "Pizarras de la comunidad", desc: "Las que ha publicado la gente" },
  { href: "/comparador", label: "Comparador de jugadores", desc: "Dos jugadores, la temporada y la competición que quieras" },
];

/** Estadios, Redes y Contáctame se agrupan aquí: sueltos eran tres enlaces
 * de los siete de la barra, y el nav se había quedado largo (pedido del
 * dueño: "hay muchas opciones"). */
const CONTACTO = [
  {
    href: "/redes",
    label: "Redes",
    desc: "YouTube, Instagram, TikTok, Facebook y Threads",
  },
  {
    href: "/contacto",
    label: "Contáctame",
    desc: "Colaboraciones, prensa o cualquier consulta",
  },
  {
    href: "/estadios",
    label: "Estadios",
    desc: "Mapa de los estadios que hemos visitado",
  },
];

function Caret() {
  return (
    <svg
      className="caret"
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
    </svg>
  );
}

export type FavoriteNavItem = {
  kind: "competition" | "team" | "player";
  label: string;
  linkPath: string;
  /** Escudo, cara o logo (menú «Más»). */
  imagen?: string | null;
  /** Equipo que es selección (va tras los clubes en el menú «Más»). */
  seleccion?: boolean;
};

export default function Header({
  initialUser,
  hasLiveMatch = false,
  favorites = [],
  usuario = null,
  isAdmin = false,
  permisos = [],
}: {
  initialUser: User | null;
  hasLiveMatch?: boolean | Promise<boolean>;
  favorites?: FavoriteNavItem[];
  /** Nombre de usuario (o id) para sus páginas: «Mi temporada», «Mi jornada». */
  usuario?: string | null;
  isAdmin?: boolean;
  /** Permisos por sección de quien no es admin («imagenes», «analisis»). */
  permisos?: string[];
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<
    "favoritos" | "competiciones" | "contacto" | "productos" | "pizarra" | null
  >(null);
  const linksRef = useRef<HTMLDivElement>(null);
  // Buscador desplegable del header: mientras está abierto, los enlaces del
  // nav se apartan hacia abajo y la barra ocupa su sitio.
  const [buscando, setBuscando] = useState(false);

  // Cerrar dropdowns al hacer click fuera
  useEffect(() => {
    if (!openMenu) return;
    function onDown(e: MouseEvent) {
      if (linksRef.current && !linksRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [openMenu]);

  // Cerrar todo al navegar. Ajuste DURANTE EL RENDER (patrón de react.dev
  // "adjusting state when props change") en vez de un efecto: hacerlo con
  // setState dentro de useEffect provoca renders en cascada — y además así
  // los menús no llegan a pintarse abiertos un frame en la página nueva.
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setOpenMenu(null);
    setMobileOpen(false);
    setBuscando(false);
  }

  const isActive = (href: string) => pathname === href;

  return (
    <>
      {/* Nav */}
      <nav className="nav">
        <div className="wrap">
          <div className="nav__in">
            <BackButton />
            <Link href="/" className={`brand${pathname === "/" ? "" : " brand--con-atras"}`} onClick={() => setMobileOpen(false)}>
              <span className="brand__mark">R</span>
              <span>Soy Reinaldo</span>
            </Link>

            <Suspense fallback={null}>
              <LiveMatchLink value={hasLiveMatch} className="navlive" onNavigate={() => setMobileOpen(false)} />
            </Suspense>

            <div
              className={`nav__links${buscando ? " nav__links--fuera" : ""}`}
              ref={linksRef}
            >
              {/* Favoritos — primero, así lo tuyo se ve antes que las 9 competiciones */}
              {favorites.length > 0 && (
                <div className="navdrop">
                  <button
                    type="button"
                    className="navdrop__btn"
                    aria-expanded={openMenu === "favoritos"}
                    onClick={() =>
                      setOpenMenu((m) => (m === "favoritos" ? null : "favoritos"))
                    }
                  >
                    Favoritos <Caret />
                  </button>
                  {openMenu === "favoritos" && (
                    <div className="navdrop__menu">
                      {favorites.map((f) => (
                        <Link
                          key={`${f.kind}-${f.linkPath}`}
                          href={f.linkPath}
                          className="navdrop__item"
                        >
                          {f.label}
                          <span className="d">
                            {f.kind === "competition"
                              ? "Liga"
                              : f.kind === "team"
                                ? "Equipo"
                                : "Jugador"}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Competiciones */}
              <div className="navdrop">
                <button
                  type="button"
                  className={`navdrop__btn ${pathname.startsWith("/liga") ? "is-active" : ""}`}
                  aria-expanded={openMenu === "competiciones"}
                  onClick={() =>
                    setOpenMenu((m) => (m === "competiciones" ? null : "competiciones"))
                  }
                >
                  Competiciones <Caret />
                </button>
                {openMenu === "competiciones" && (
                  <div className="navdrop__menu navdrop__menu--comps">
                    <CompeticionesMenu onNavigate={() => setOpenMenu(null)} />
                  </div>
                )}
              </div>

              {/* Links simples, con el desplegable de la pizarra tras Análisis */}
              {NAV_LINKS.slice(0, 1).map((n) => (
                <Link key={n.href} href={n.href} className={isActive(n.href) ? "is-active" : ""}>
                  <T>{n.label}</T>
                </Link>
              ))}
              <div className="navdrop">
                <button
                  type="button"
                  className={`navdrop__btn${pathname.startsWith("/pizarra") ? " is-active" : ""}`}
                  aria-expanded={openMenu === "pizarra"}
                  onClick={() => setOpenMenu((m) => (m === "pizarra" ? null : "pizarra"))}
                >
                  Pizarra <Caret />
                </button>
                {openMenu === "pizarra" && (
                  <div className="navdrop__menu">
                    {PIZARRAS.map((p) => (
                      <Link key={p.href} href={p.href} className="navdrop__item">
                        {p.label}
                        <span className="d">{p.desc}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              {NAV_LINKS.slice(1).map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={isActive(n.href) ? "is-active" : ""}
                >
                  <T>{n.label}</T>
                </Link>
              ))}

              {/* Contacto y redes */}
              <div className="navdrop">
                <button
                  type="button"
                  className="navdrop__btn"
                  aria-expanded={openMenu === "contacto"}
                  onClick={() =>
                    setOpenMenu((m) => (m === "contacto" ? null : "contacto"))
                  }
                >
                  Contacto y redes <Caret />
                </button>
                {openMenu === "contacto" && (
                  <div className="navdrop__menu">
                    {CONTACTO.map((c) => (
                      <Link key={c.href} href={c.href} className="navdrop__item">
                        {c.label}
                        <span className="d">{c.desc}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Productos */}
              <div className="navdrop">
                <button
                  type="button"
                  className="navdrop__btn"
                  aria-expanded={openMenu === "productos"}
                  onClick={() =>
                    setOpenMenu((m) => (m === "productos" ? null : "productos"))
                  }
                >
                  Productos <Caret />
                </button>
                {openMenu === "productos" && (
                  <div className="navdrop__menu">
                    {PRODUCTOS.map((p) => (
                      <Link key={p.href} href={p.href} className="navdrop__item">
                        {p.label}
                        <span className="d">{p.desc}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="nav__cta">
              {!buscando && !ocultarBurbuja(pathname) && (
                <Link href="/pregunta" className="nav__chat" aria-label="Pregúntale a Reinaldo">
                  <MessageCircle size={21} aria-hidden />
                </Link>
              )}
              <HeaderSearch
                abierto={buscando}
                onAbrir={() => setBuscando(true)}
                onCerrar={() => setBuscando(false)}
              />
              {initialUser ? (
                <UserMenu initialUser={initialUser} isAdmin={isAdmin} permisos={permisos} />
              ) : (
                <>
                  <Link href="/login" className="btn btn--ghost nav__entrar">
                    Iniciar sesión
                  </Link>
                  <Link href="/signup" className="btn btn--accent nav__entrar">
                    Crear cuenta
                  </Link>
                </>
              )}
              {/* Botón menú móvil */}
              <button
                type="button"
                aria-label="Menú"
                onClick={() => setMobileOpen((v) => !v)}
                className="min-[1280px]:hidden grid h-10 w-10 place-items-center rounded-full bg-[color-mix(in_oklch,var(--text-dim)_14%,transparent)] text-[var(--text)]"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
                  {mobileOpen ? (
                    <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                  ) : (
                    <path strokeLinecap="round" d="M3 6h18M3 12h18M3 18h18" />
                  )}
                </svg>
              </button>
            </div>
          </div>

          {/* Menú «Más»: hoja que sube desde abajo (18-dic, como FotMob). */}
          {mobileOpen && (
            <MenuMas
              user={initialUser}
              usuario={usuario}
              favoritos={favorites}
              isAdmin={isAdmin}
              permisos={permisos}
              onCerrar={() => setMobileOpen(false)}
            />
          )}
        </div>
      </nav>

      {/* Móvil: el aviso de "en vivo" vive abajo, no en el header. Dentro del
          header ahogaba al buscador (medido: la barra caía de 235 a 124 px en
          una pantalla de 375). Va FUERA del <nav> a propósito: el
          backdrop-filter del header lo convierte en marco de referencia de los
          elementos fijos, y anclado ahí dentro la pastilla se quedaba arriba. */}
      <Suspense fallback={null}>
        <LiveMatchLink value={hasLiveMatch} className="livepill" onNavigate={() => setMobileOpen(false)} />
      </Suspense>
    </>
  );
}

/** Solo las dos pastillas esperan el directo; el menú ya funciona mientras tanto.
 * En la portada no cambian de página: filtran la lista a lo que está en juego
 * (18-dic, como FotMob). En el resto, llevan a /en-vivo como siempre. */
function LiveMatchLink({ value, className, onNavigate }: {
  value: boolean | Promise<boolean>; className: string; onNavigate: () => void;
}) {
  const live = typeof value === "boolean" ? value : use(value);
  const pathname = usePathname();
  const soloVivo = useSoloVivo();
  if (!live) return null;
  if (pathname === "/") {
    return (
      <button
        type="button"
        className={`${className}${soloVivo ? " is-on" : ""}`}
        aria-pressed={soloVivo}
        onClick={() => { onNavigate(); alternarSoloVivo(); document.getElementById("partidos")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
        title={soloVivo ? "Ver todos los partidos" : "Ver solo los partidos en juego"}
      >
        <span className="livepulse" />
        {soloVivo ? "EN VIVO ✓" : "EN VIVO"}
      </button>
    );
  }
  return (
    <Link href="/en-vivo" className={className} onClick={onNavigate} title="Hay partidos en juego — verlos todos">
      <span className="livepulse" />
      EN VIVO
    </Link>
  );
}
