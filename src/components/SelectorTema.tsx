"use client";

import { useEffect, useState } from "react";
import { CLAVE_TEMA, COLOR_BARRA, leerTema, temaEfectivo, type Tema } from "@/lib/tema";

const OPCIONES: { valor: Tema; texto: string }[] = [
  { valor: "oscuro", texto: "Oscuro" },
  { valor: "claro", texto: "Claro" },
  { valor: "sistema", texto: "Sistema" },
];

function aplicar(tema: Tema) {
  const claro = temaEfectivo(tema, matchMedia("(prefers-color-scheme: light)").matches) === "claro";
  if (claro) document.documentElement.dataset.tema = "claro";
  else delete document.documentElement.dataset.tema;
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", claro ? COLOR_BARRA.claro : COLOR_BARRA.oscuro);
}

/** Oscuro / Claro / Sistema. Se guarda en este aparato (localStorage). */
export default function SelectorTema({ className }: { className?: string }) {
  const [tema, setTema] = useState<Tema | null>(null);

  useEffect(() => {
    const guardado = leerTema(localStorage.getItem(CLAVE_TEMA));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el cliente
    setTema(guardado);
    if (guardado !== "sistema") return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const cambio = () => aplicar("sistema");
    mq.addEventListener("change", cambio);
    return () => mq.removeEventListener("change", cambio);
  }, [tema]);

  return (
    <div className={`selector-tema ${className ?? ""}`} role="radiogroup" aria-label="Tema de la web">
      {OPCIONES.map(o => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={tema === o.valor}
          className="selector-tema__op"
          onClick={() => {
            localStorage.setItem(CLAVE_TEMA, o.valor);
            aplicar(o.valor);
            setTema(o.valor);
          }}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}
