"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { User } from "@supabase/supabase-js";
import {
  ArrowLeftRight, ArrowUpRight, CalendarCheck, Camera, ChevronLeft, ChevronRight, Landmark, Mail,
  Gamepad2, Star, TrendingUp, Trophy, MessageCircle, Newspaper, Presentation, Settings, Share2, Shirt, UserRound,
} from "lucide-react";
import SelectorTema from "@/components/SelectorTema";
import SelectorNavidad from "@/components/SelectorNavidad";
import SelectorBarra from "@/components/SelectorBarra";
import { ADMIN_LINKS, DIRECTOS_LINKS, PERMISO_DE, type AdminLink } from "@/components/UserMenu";
import { signOut } from "@/app/login/actions";
import { useArrastrarHoja } from "@/components/useArrastrarHoja";
import type { FavoriteNavItem } from "@/components/Header";

type Vista = "inicio" | "ajustes" | "cuenta";

type Ficha = { texto: string; icono: ReactNode } & ({ href: string } | { vista: Vista });

const FICHAS: Ficha[] = [
  { texto: "Análisis", icono: <Newspaper />, href: "/analisis" },
  { texto: "Juegos", icono: <Gamepad2 />, href: "/juegos" },
  { texto: "Pizarra táctica", icono: <Presentation />, href: "/pizarra" },
  { texto: "Analiza tu jugada", icono: <Camera />, href: "/pizarra/fotos" },
  { texto: "Comparador", icono: <ArrowLeftRight />, href: "/comparador" },
  { texto: "Pregúntale a Reinaldo", icono: <MessageCircle />, href: "/pregunta" },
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
  user, usuario, favoritos, isAdmin, permisos, onCerrar,
}: {
  user: User | null;
  usuario: string | null;
  favoritos: FavoriteNavItem[];
  isAdmin: boolean;
  permisos: string[];
  onCerrar: () => void;
}) {
  const [vista, setVista] = useState<Vista>("inicio");
  const { hojaRef, fondoRef, cuerpoRef, tirador, tocarFondo } = useArrastrarHoja(onCerrar);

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
  const titulo = { inicio: "Más", ajustes: "Configuración", cuenta: nombre }[vista];
  const atajos: AdminLink[] = isAdmin
    ? ADMIN_LINKS
    : ADMIN_LINKS.filter(a => PERMISO_DE[a.href] && permisos.includes(PERMISO_DE[a.href]!));

  // Fuera del <nav> (sticky, z 40): dentro, la barra de abajo quedaba encima.
  return createPortal(
    <div className="hoja-fondo" ref={fondoRef} onClick={tocarFondo}>
      <div className="hoja masmenu" ref={hojaRef} role="dialog" aria-label={titulo} onClick={e => e.stopPropagation()}>
        <div className="hoja__tirador" {...tirador}>
          <div className="hoja__asa" aria-hidden />
          <div className="masmenu__cab">
            {vista !== "inicio" && (
              <button type="button" className="masmenu__atras" onClick={() => setVista("inicio")} aria-label="Volver">
                <ChevronLeft size={22} aria-hidden />
              </button>
            )}
            <h2>{titulo}</h2>
            {vista === "inicio" && (user ? (
              <button type="button" className="masmenu__perfil" onClick={() => setVista("cuenta")}>
                <span className="masmenu__silueta"><UserRound aria-hidden /></span>Mi perfil
              </button>
            ) : (
              <Link href="/login" className="masmenu__perfil" onClick={onCerrar}>
                <span className="masmenu__silueta"><UserRound aria-hidden /></span>Entrar
              </Link>
            ))}
          </div>
        </div>

        <div className="masmenu__cuerpo" ref={cuerpoRef}>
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
              {user && usuario && <LoTuyo usuario={usuario} favoritos={favoritos} onCerrar={onCerrar} />}
              {!user && (
                <div className="masmenu__acceso">
                  <p>Crea tu cuenta para seguir a tus equipos, recibir avisos de gol y jugar a Adivina el marcador.</p>
                  <Link href="/signup" className="btn btn--accent justify-center" onClick={onCerrar}>Crear cuenta</Link>
                  <Link href="/login" className="btn btn--ghost justify-center" onClick={onCerrar}>Iniciar sesión</Link>
                </div>
              )}
            </>
          )}

          {vista === "ajustes" && (
            <div className="masmenu__ajustes">
              <div className="masmenu__ajuste"><span>Tema</span><SelectorTema /></div>
              <div className="masmenu__ajuste nav__barra"><span>Barra de abajo</span><SelectorBarra /></div>
              <div className="masmenu__ajuste solo-fiestas"><span>Adornos de Navidad</span><SelectorNavidad /></div>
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

/**
 * «Lo tuyo» (19-dic, pedido del dueño: al estirar la hoja sobraba sitio):
 * tu temporada y tu última jornada en Adivina, y tus favoritos con escudo.
 */
function LoTuyo({ usuario, favoritos, onCerrar }: { usuario: string; favoritos: FavoriteNavItem[]; onCerrar: () => void }) {
  const u = encodeURIComponent(usuario);
  return (
    <section className="masmenu__tuyo" aria-label="Lo tuyo">
      <h3>Lo tuyo</h3>
      <div className="masmenu__accesos">
        <Link href={`/mi-temporada/${u}`} onClick={onCerrar}>
          <TrendingUp aria-hidden /><span>Mi temporada</span><ChevronRight aria-hidden />
        </Link>
        <Link href={`/mi-jornada/${u}`} onClick={onCerrar}>
          <Trophy aria-hidden /><span>Mi jornada</span><ChevronRight aria-hidden />
        </Link>
      </div>
      <div className="masmenu__favcab">
        <h3>Mis favoritos</h3>
        <Link href="/favoritos" onClick={onCerrar}>{favoritos.length ? "Editar" : "Elegir"}</Link>
      </div>
      {favoritos.length ? (
        filasFavoritos(favoritos).map(fila => (
          <div key={fila.titulo} className="masmenu__fila">
            <p>{fila.titulo}</p>
            <ul className="masmenu__favs">
              {fila.items.map(f => (
                <li key={f.linkPath}>
                  <Link href={f.linkPath} onClick={onCerrar}>
                    <span className={`masmenu__escudo${f.kind === "player" ? " is-cara" : ""}`}>
                      {f.imagen
                        // eslint-disable-next-line @next/next/no-img-element -- escudo de la CDN de la API
                        ? <img src={f.imagen} alt="" width={40} height={40} loading="lazy" />
                        : <Star aria-hidden />}
                    </span>
                    <span>{f.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <Link href="/favoritos" className="masmenu__elegir" onClick={onCerrar}>
          <Star aria-hidden />Elige tus equipos, ligas y jugadores para tenerlos a mano
        </Link>
      )}
    </section>
  );
}

/** Una fila por tipo (19-dic, pedido del dueño): clubes con las selecciones
 * detrás, luego ligas y, si hay, jugadores. Las filas vacías no salen. */
function filasFavoritos(favs: FavoriteNavItem[]) {
  const equipos = favs.filter(f => f.kind === "team");
  const clubes = equipos.filter(f => !f.seleccion);
  const selecciones = equipos.filter(f => f.seleccion);
  const titulo = !clubes.length ? "Selecciones" : selecciones.length ? "Clubes y selecciones" : "Clubes";
  return [
    { titulo, items: [...clubes, ...selecciones] },
    { titulo: "Ligas", items: favs.filter(f => f.kind === "competition") },
    { titulo: "Jugadores", items: favs.filter(f => f.kind === "player") },
  ].filter(f => f.items.length > 0);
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
