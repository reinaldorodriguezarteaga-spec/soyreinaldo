"use client";

import { useState } from "react";
import CompartirFoto from "@/components/CompartirFoto";

/**
 * Selector de competición de los "Totales de la temporada" del jugador
 * (13-dic, como en la ficha de equipo): una pestaña por competición y
 * "Total" al final. Los números de todas ya vienen en la página, así que es
 * estado de cliente: cambiar de pestaña no pide nada a la API.
 */
export default function SelectorTotales({
  paneles,
  inicial,
  foto,
}: {
  paneles: { clave: string; nombre: string; contenido: React.ReactNode }[];
  inicial: string;
  /** Para «Compartir foto»: de quién es y de qué temporada. La foto es la
   * pestaña que se está viendo. */
  foto: { titulo: string; logo?: string | null; temporada: string };
}) {
  const [activa, setActiva] = useState(inicial);
  const panel = paneles.find((p) => p.clave === activa) ?? paneles[0];
  const queComp = panel.clave === "total" ? "Todas las competiciones" : panel.nombre;
  const sub = `${queComp} · Temporada ${foto.temporada}`;
  return (
    <CompartirFoto
      titulo={foto.titulo}
      subtitulo={sub}
      logo={foto.logo}
      redondo
      texto={`${foto.titulo} · ${sub} — soyreinaldo.com`}
    >
      <div className="tabs tabs--scroll" role="tablist" aria-label="Competición" data-no-foto style={{ marginBottom: 12 }}>
        {paneles.map((p) => (
          <button
            key={p.clave}
            type="button"
            role="tab"
            aria-selected={p.clave === activa}
            className={p.clave === activa ? "on" : ""}
            onClick={() => setActiva(p.clave)}
          >
            {p.nombre}
          </button>
        ))}
      </div>
      {paneles.map((p) => (
        <div key={p.clave} role="tabpanel" hidden={p.clave !== activa}>
          {p.contenido}
        </div>
      ))}
    </CompartirFoto>
  );
}
