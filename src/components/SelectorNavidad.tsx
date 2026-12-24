"use client";

import { useEffect, useState } from "react";
import { CLAVE_NAVIDAD } from "@/lib/navidad";

/** Poner o quitar los adornos de Navidad. Se guarda en este aparato. */
export default function SelectorNavidad() {
  const [puesta, setPuesta] = useState<boolean | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lo decide el script del <head>, solo en el cliente
    setPuesta("navidad" in document.documentElement.dataset);
  }, []);

  return (
    <div className="selector-tema" role="radiogroup" aria-label="Adornos de Navidad">
      {[true, false].map(v => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={puesta === v}
          className="selector-tema__op"
          onClick={() => {
            try { localStorage.setItem(CLAVE_NAVIDAD, v ? "si" : "no"); } catch {}
            if (v) document.documentElement.dataset.navidad = "";
            else delete document.documentElement.dataset.navidad;
            setPuesta(v);
          }}
        >
          {v ? "Sí" : "No"}
        </button>
      ))}
    </div>
  );
}
