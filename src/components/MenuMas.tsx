"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { User } from "@supabase/supabase-js";
import {
  ArrowLeftRight, ArrowUpRight, CalendarCheck, Camera, ChevronLeft, Landmark, Mail,
  MessageCircle, Presentation, Settings, Share2, Shirt, Trophy, Users,
} from "lucide-react";
import CompeticionesMenu from "@/components/CompeticionesMenu";
import SelectorTema from "@/components/SelectorTema";
import SelectorBarra from "@/components/SelectorBarra";
import { ADMIN_LINKS, DIRECTOS_LINKS, PERMISO_DE, type AdminLink } from "@/components/UserMenu";
import { signOut } from "@/app/login/actions";

type Vista = "inicio" | "competiciones" | "ajustes" | "cuenta";

type Ficha = { texto: string; icono: ReactNode } & ({ href: string } | { vista: Vista });

const FICHAS: Ficha[] = [
  { texto: "Competiciones", icono: <Trophy />, vista: "competiciones" },
  { texto: "Pizarra táctica", icono: <Presentation />, href: "/pizarra" },
  { texto: "Analiza tu jugada", icono: <Camera />, href: "/pizarra/fotos" },
  { texto: "Comparador", icono: <ArrowLeftRight />, href: "/comparador" },
  { texto: "Pregúntale a Reinaldo", icono: <MessageCircle />, href: "/pregunta" },
  { texto: "Comunidad", icono: <Users />, href: "/pizarra/comunidad" },
  { texto: "Estadios", icono: <Landmark />, href: "/estadios" },
  { texto: "Redes", icono: <Share2 />, href: "/redes" },
  { texto: "Contacto", icono: <Mail />, href: "/contacto" },
  { texto: "Asesoría 1:1", icono: <CalendarCheck />, href: "/asesorias" },
  { texto: "Camisetas", icono: <Shirt />, href: "/camisetas" },
  { texto: "Configuración", icono: <Settings />, vista: "ajustes" },
];

/**
 * Menú «Más» (18-dic, pedido del dueño con FotMob de modelo): una hoja que
 * sube desde abajo con una cuadrícula de iconos, la cara del usuario arriba
 * a la derecha (perfil, cerrar sesión) y la configuración (tema y barra)
 * dentro, en vez de la lista larga de desplegables.
 */
export default function MenuMas({
  user, isAdmin, permisos, onCerrar,
}: {
  user: User | null;
  isAdmin: boolean;
  permisos: string[];
  onCerrar: () => void;
}) {
  const [vista, setVista] = useState<Vista>("inicio");

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    document.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = antes;
    };
  }, [onCerrar]);

  const nombre =
    (user?.user_metadata?.display_name as string | undefined) ?? user?.email?.split("@")[0] ?? "Tú";
  const titulo = { inicio: "Más", competiciones: "Competiciones", ajustes: "Configuración", cuenta: nombre }[vista];
  const atajos: AdminLink[] = isAdmin
    ? ADMIN_LINKS
    : ADMIN_LINKS.filter(a => PERMISO_DE[a.href] && permisos.includes(PERMISO_DE[a.href]!));

  // Fuera del <nav> (sticky, z 40): dentro, la barra de abajo quedaba encima.
  return createPortal(
    <div className="hoja-fondo" onClick={onCerrar}>
      <div className="hoja masmenu" role="dialog" aria-label={titulo} onClick={e => e.stopPropagation()}>
        <div className="hoja__asa" aria-hidden />
        <div className="masmenu__cab">
          {vista !== "inicio" && (
            <button type="button" className="masmenu__atras" onClick={() => setVista("inicio")} aria-label="Volver">
              <ChevronLeft size={22} aria-hidden />
            </button>
          )}
          <h2>{titulo}</h2>
          {vista === "inicio" && (user ? (
            <button type="button" className="masmenu__cara" onClick={() => setVista("cuenta")} aria-label="Tu cuenta">
              {nombre.charAt(0).toUpperCase()}
            </button>
          ) : (
            <Link href="/login" className="masmenu__entrar" onClick={onCerrar}>Entrar</Link>
          ))}
        </div>

        <div className="masmenu__cuerpo">
          {vista === "inicio" && (
            <>
              <ul className="masmenu__rejilla">
                {FICHAS.map(f => (
                  <li key={f.texto}>
                    {"href" in f ? (
                      <Link href={f.href} onClick={onCerrar}>{f.icono}<span>{f.texto}</span></Link>
                    ) : (
                      <button type="button" onClick={() => setVista(f.vista)}>{f.icono}<span>{f.texto}</span></button>
                    )}
                  </li>
                ))}
              </ul>
              {!user && (
                <div className="masmenu__acceso">
                  <Link href="/signup" className="btn btn--accent justify-center" onClick={onCerrar}>Crear cuenta</Link>
                  <Link href="/login" className="btn btn--ghost justify-center" onClick={onCerrar}>Iniciar sesión</Link>
                </div>
              )}
            </>
          )}

          {vista === "competiciones" && (
            <div className="masmenu__comps" onClick={e => { if ((e.target as HTMLElement).closest("a")) onCerrar(); }}>
              <CompeticionesMenu />
            </div>
          )}

          {vista === "ajustes" && (
            <div className="masmenu__ajustes">
              <div className="masmenu__ajuste"><span>Tema</span><SelectorTema /></div>
              <div className="masmenu__ajuste nav__barra"><span>Barra de abajo</span><SelectorBarra /></div>
            </div>
          )}

          {vista === "cuenta" && user && (
            <div className="masmenu__lista">
              <p className="masmenu__email">{user.email}</p>
              <Link href="/perfil" onClick={onCerrar}>Perfil</Link>
              {atajos.map(a => <Enlace key={a.href} a={a} onClick={onCerrar} />)}
              {isAdmin && (
                <>
                  <p className="masmenu__grupo">Directos</p>
                  {DIRECTOS_LINKS.map(a => <Enlace key={a.href} a={a} onClick={onCerrar} />)}
                </>
              )}
              <form action={signOut}>
                <button type="submit" className="masmenu__salir">Cerrar sesión</button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Enlace({ a, onClick }: { a: AdminLink; onClick: () => void }) {
  return a.externo ? (
    <a href={a.href} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      {a.label} <ArrowUpRight className="ico-txt" aria-hidden />
    </a>
  ) : (
    <Link href={a.href} onClick={onClick}>{a.label}</Link>
  );
}
