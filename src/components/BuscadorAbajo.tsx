"use client";

import { useEffect, useRef, useState } from "react";
import ResultadosBusqueda from "@/components/search/resultados";
import { useBusqueda } from "@/components/search/use-busqueda";

/**
 * Buscador que se abre desde la barra de abajo (18-dic, pedido del dueño:
 * «la búsqueda debería estar abajo, es más fácil»). El campo queda abajo,
 * al alcance del pulgar, y los resultados suben por encima.
 */
export default function BuscadorAbajo({ onCerrar }: { onCerrar: () => void }) {
  const [q, setQ] = useState("");
  const { term, res, cargando, vacio, destacados } = useBusqueda(q);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    document.addEventListener("keydown", tecla);
    // Sin desplazar la página de detrás mientras se busca.
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = antes;
    };
  }, [onCerrar]);

  return (
    <div className="hoja-fondo" onClick={onCerrar}>
      <div className="buscabajo" role="dialog" aria-label="Buscar equipo o jugador" onClick={e => e.stopPropagation()}>
        <div className="buscabajo__res">
          {(term.length > 0 || destacados.length > 0) && (
            <ResultadosBusqueda
              term={term}
              res={res}
              cargando={cargando}
              vacio={vacio}
              onNavegar={onCerrar}
              compacto
              destacados={destacados}
            />
          )}
        </div>
        <div className="buscabajo__fila">
          <div className="buscabajo__caja">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
            </svg>
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              placeholder="Equipo o jugador…"
              value={q}
              onChange={e => setQ(e.target.value)}
              aria-label="Buscar equipo o jugador"
            />
          </div>
          <button type="button" className="buscabajo__cancelar" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
