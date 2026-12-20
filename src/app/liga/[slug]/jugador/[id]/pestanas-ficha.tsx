"use client";

import { useState } from "react";

export type VistaFicha = "perfil" | "estadisticas" | "carrera";

/**
 * Pestañas de la ficha de jugador, como FotMob: Perfil · Estadísticas ·
 * Carrera (19-dic-2026, pedido del dueño: «seccionar más»). Todo viene ya en
 * la página: cambiar de pestaña no pide nada. La elegida se apunta en la URL
 * (`?vista=`) para que al cambiar de temporada, que recarga la página, no se
 * vuelva a Perfil.
 */
export default function PestanasFicha({
  inicial,
  paneles,
}: {
  inicial: VistaFicha;
  paneles: { clave: VistaFicha; nombre: string; contenido: React.ReactNode }[];
}) {
  const [activa, setActiva] = useState<VistaFicha>(
    paneles.some((p) => p.clave === inicial) ? inicial : paneles[0].clave,
  );

  function elegir(v: VistaFicha) {
    setActiva(v);
    const url = new URL(window.location.href);
    if (v === "perfil") url.searchParams.delete("vista");
    else url.searchParams.set("vista", v);
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <>
      <div className="jf-pestanas" role="tablist" aria-label="Secciones de la ficha">
        {paneles.map((p) => (
          <button
            key={p.clave}
            type="button"
            role="tab"
            id={`jf-tab-${p.clave}`}
            aria-controls={`jf-panel-${p.clave}`}
            aria-selected={p.clave === activa}
            className={p.clave === activa ? "on" : ""}
            onClick={() => elegir(p.clave)}
          >
            {p.nombre}
          </button>
        ))}
      </div>
      {paneles.map((p) => (
        <div
          key={p.clave}
          id={`jf-panel-${p.clave}`}
          role="tabpanel"
          aria-labelledby={`jf-tab-${p.clave}`}
          hidden={p.clave !== activa}
        >
          {p.contenido}
        </div>
      ))}
    </>
  );
}
