"use client";
import { ArrowUpRight } from "lucide-react";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { signOut } from "@/app/login/actions";
import type { User } from "@supabase/supabase-js";

export type AdminLink = { href: string; label: string; externo?: boolean };

// Escribir va primero: es lo que más se usa y lo único que no puede copiar
// la competencia. El resto de apps y URLs de un directo (multichat,
// marcadores para OBS) van aparte, en la subpestaña "Directos" — de aquí
// no se toca nada más entre partido y partido.
export const ADMIN_LINKS: AdminLink[] = [
  { href: "/admin/analisis", label: "Escribir análisis" },
  { href: "/admin/metricas", label: "Métricas" },
  { href: "/admin/ligas", label: "Ligas" },
  { href: "/admin/quiniela-liga", label: "Final Adivina el marcador LaLiga" },
  { href: "/admin/seguidores", label: "Redes (seguidores)" },
  { href: "/admin/imagenes", label: "Imágenes (extractor)" },
];

/** Qué permiso abre cada atajo (migración 087). */
export const PERMISO_DE: Record<string, string | undefined> = {
  "/admin/analisis": "analisis",
  "/admin/imagenes": "imagenes",
};

// Apps hermanas fuera de esta web y URLs para pegar en OBS — todo lo que
// hace falta a mano durante un directo, agrupado aparte porque antes había
// que ir pidiéndolo enlace a enlace.
export const DIRECTOS_LINKS: AdminLink[] = [
  { href: "https://chat.soyreinaldo.com", label: "Multichat", externo: true },
  {
    href: "https://chat.soyreinaldo.com/marcador/control",
    label: "Marcador en vivo (control)",
    externo: true,
  },
  // La URL que se pega en OBS como fuente de navegador (overlay 1920×200).
  {
    href: "https://chat.soyreinaldo.com/marcador",
    label: "Marcador overlay (URL para OBS)",
    externo: true,
  },
  // Marcador completo vertical (720×1280): alineaciones, estadísticas y
  // cambios, también como fuente de navegador en OBS.
  {
    href: "https://chat.soyreinaldo.com/marcador/completo",
    label: "Marcador completo (URL para OBS)",
    externo: true,
  },
  // Encuesta abierta más reciente con sus porcentajes en vivo (1920×1080,
  // fondo transparente). Se lanza desde la ficha del partido.
  {
    href: "https://www.soyreinaldo.com/api/obs/encuesta",
    label: "Encuesta en directo (URL para OBS)",
    externo: true,
  },
];

function AdminLinkItem({ a, onClick }: { a: AdminLink; onClick: () => void }) {
  const className =
    "rounded-lg px-3 py-2 text-sm text-[var(--text-dim)] transition hover:bg-[var(--surface-2)] hover:text-white";
  if (a.externo) {
    return (
      <a
        href={a.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        className={className}
      >
        {a.label} <ArrowUpRight className="ico-txt" aria-hidden />
      </a>
    );
  }
  return (
    <Link href={a.href} onClick={onClick} className={className}>
      {a.label}
    </Link>
  );
}

export default function UserMenu({
  initialUser,
  isAdmin = false,
  permisos = [],
}: {
  initialUser: User | null;
  isAdmin?: boolean;
  permisos?: string[];
}) {
  const [user, setUser] = useState<User | null>(initialUser);
  const [open, setOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [directosOpen, setDirectosOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Cierra el menú entero y, con él, el acordeón "Admin" — así no queda
  // desplegado la próxima vez que se abra.
  function closeMenu() {
    setOpen(false);
    setAdminOpen(false);
    setDirectosOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function handleClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        closeMenu();
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  if (!user) {
    return (
      <Link
        href="/login"
        className="rounded-full bg-[var(--accent-fill)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
      >
        Iniciar sesión
      </Link>
    );
  }

  const displayName =
    (user.user_metadata?.display_name as string | undefined) ??
    user.email?.split("@")[0] ??
    "Tú";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex h-10 items-center gap-2 rounded-full bg-[color-mix(in_oklch,var(--text-dim)_14%,transparent)] pl-2 pr-3 text-sm transition hover:bg-[color-mix(in_oklch,var(--text-dim)_22%,transparent)]"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-fill)] text-xs font-semibold text-white">
          {displayName.charAt(0).toUpperCase()}
        </span>
        <span className="hidden max-w-[140px] truncate font-medium sm:inline">
          {displayName}
        </span>
        <svg
          className={`h-3.5 w-3.5 text-[var(--text-dim)] transition-transform ${
            open ? "rotate-180" : ""
          }`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
          <div className="px-3 pb-2 pt-1">
            <div className="text-sm font-medium">{displayName}</div>
            <div className="truncate text-xs text-[var(--text-dim)]">{user.email}</div>
          </div>
          <div className="my-1 h-px bg-[var(--line)]" />
          <Link
            href="/perfil"
            onClick={closeMenu}
            className="block rounded-lg px-3 py-2 text-sm transition hover:bg-[var(--surface-2)]"
          >
            Perfil
          </Link>

          {/* Quien tiene permiso para alguna sección (sin ser admin): sus atajos. */}
          {!isAdmin &&
            ADMIN_LINKS.filter((a) => PERMISO_DE[a.href] && permisos.includes(PERMISO_DE[a.href]!)).map((a) => (
              <AdminLinkItem key={a.href} a={a} onClick={closeMenu} />
            ))}

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setAdminOpen((o) => !o)}
                aria-expanded={adminOpen}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition hover:bg-[var(--surface-2)]"
              >
                <span>Admin</span>
                <svg
                  className={`h-3.5 w-3.5 text-[var(--text-dim)] transition-transform ${
                    adminOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>
              {adminOpen && (
                <div className="ml-2 mt-0.5 flex flex-col gap-0.5 border-l border-[var(--line)] pl-2">
                  {ADMIN_LINKS.map((a) => (
                    <AdminLinkItem key={a.href} a={a} onClick={closeMenu} />
                  ))}

                  <button
                    type="button"
                    onClick={() => setDirectosOpen((o) => !o)}
                    aria-expanded={directosOpen}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm text-[var(--text-dim)] transition hover:bg-[var(--surface-2)] hover:text-white"
                  >
                    <span>Directos</span>
                    <svg
                      className={`h-3.5 w-3.5 transition-transform ${
                        directosOpen ? "rotate-180" : ""
                      }`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </button>
                  {directosOpen && (
                    <div className="ml-2 flex flex-col gap-0.5 border-l border-[var(--line)] pl-2">
                      {DIRECTOS_LINKS.map((a) => (
                        <AdminLinkItem key={a.href} a={a} onClick={closeMenu} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <div className="my-1 h-px bg-[var(--line)]" />
          <form action={signOut}>
            <button
              type="submit"
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-300 transition hover:bg-[var(--surface-2)]"
            >
              Cerrar sesión
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
