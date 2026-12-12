"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// El panel (y el AI SDK) solo se descarga al abrir la burbuja: la web no
// carga ni un byte más para quien no la toca.
const ChatPanel = dynamic(() => import("./ChatPanel"), { ssr: false });

/** Páginas donde la burbuja estorba: herramientas a pantalla completa, el
 * propio chat y el panel de admin. */
const SIN_BURBUJA = /^\/(pregunta|admin|pizarra|pizarras|lienzo|login|signup|recuperar|nueva-contrasena)(\/|$)/;

export default function ChatBurbuja({ conSesion }: { conSesion: boolean }) {
  const pathname = usePathname() ?? "/";
  const [abierto, setAbierto] = useState(false);
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    const alEscape = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", alEscape);
    return () => window.removeEventListener("keydown", alEscape);
  }, [abierto]);

  if (SIN_BURBUJA.test(pathname)) return null;

  return (
    <>
      {montado && (
        // Se queda montado al cerrar para no perder la conversación.
        <div className="chatr-flotante" hidden={!abierto}>
          <ChatPanel conSesion={conSesion} onCerrar={() => setAbierto(false)} />
        </div>
      )}
      {!abierto && (
        <button
          type="button"
          className="chatr-burbuja"
          onClick={() => {
            setMontado(true);
            setAbierto(true);
          }}
          aria-label="Pregúntale a Reinaldo"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/avatar.jpg" alt="" width={44} height={44} />
          <span className="chatr-burbuja__texto">Pregúntame</span>
        </button>
      )}
    </>
  );
}
