"use client";

import { useState } from "react";

/**
 * Selector de competición de los "Totales de la temporada" del jugador
 * (13-dic, como en la ficha de equipo): una pestaña por competición y
 * "Total" al final. Los números de todas ya vienen en la página, así que es
 * estado de cliente: cambiar de pestaña no pide nada a la API.
 */
export default function SelectorTotales({
  paneles,
  inicial,
}: {
  paneles: { clave: string; nombre: string; contenido: React.ReactNode }[];
  inicial: string;
}) {
  const [activa, setActiva] = useState(inicial);
  return (
    <div>
      <div className="tabs tabs--scroll" role="tablist" aria-label="Competición" style={{ marginBottom: 12 }}>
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
    </div>
  );
}
