"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { medir } from "@/lib/metricas";

export function Completar({ href, children, className }: {
  href: string; children: ReactNode; className?: string;
}) {
  return <Link href={href} className={className} onClick={() => medir("completar_clic")}>{children}</Link>;
}

export function InvitarLiga({ ruta }: { ruta: string | null }) {
  const [copiado, setCopiado] = useState(false);
  if (!ruta) return null;
  async function invitar() {
    const url = window.location.origin + ruta;
    if (navigator.share) {
      try {
        await navigator.share({ text: "Únete a mi liga en Adivina el marcador", url });
        medir("invitar_liga");
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      if (window.prompt("Copia este enlace", url) === null) return;
    }
    medir("invitar_liga");
  }
  return <button type="button" className="compartir__btn self-start" onClick={invitar} aria-live="polite">
    {copiado ? "Enlace copiado ✓" : "Invitar a mi liga"}
  </button>;
}
