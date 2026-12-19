"use client";

import { useEffect, useState } from "react";
import { CLAVE_BARRA, leerBarra, type Barra } from "@/lib/barra";

const OPCIONES: { valor: Barra; texto: string }[] = [
  { valor: "flotante", texto: "Flotante" },
  { valor: "fija", texto: "Fija" },
];

/** Flotante / Fija, para la barra de abajo del móvil. Se guarda en este aparato. */
export default function SelectorBarra() {
  const [barra, setBarra] = useState<Barra | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el cliente
    setBarra(leerBarra(localStorage.getItem(CLAVE_BARRA)));
  }, []);

  return (
    <div className="selector-tema" role="radiogroup" aria-label="Barra de abajo">
      {OPCIONES.map(o => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={barra === o.valor}
          className="selector-tema__op"
          onClick={() => {
            try { localStorage.setItem(CLAVE_BARRA, o.valor); } catch {}
            if (o.valor === "fija") document.documentElement.dataset.barra = "fija";
            else delete document.documentElement.dataset.barra;
            setBarra(o.valor);
          }}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}
