"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { guardarEnUrl } from "@/lib/sports/url-estado";

type Tab = "partidos" | "finalizados" | "jugadores" | "clasificacion";

/**
 * Pestañas de la ficha de equipo: «Partidos» (en juego y próximos),
 * «Finalizados» (resultados, del más reciente hacia atrás), «Jugadores» y
 * «Clasificación» (se OCULTA si la competición no tiene tabla, p. ej. Copa
 * del Rey).
 *
 * La pestaña abierta vive en la URL (?tab=, 15-dic, pedido del dueño): al
 * entrar a un partido y volver atrás, la ficha se abre en la misma pestaña,
 * no en la principal.
 */
export default function TeamTabs({
  partidos,
  finalizados,
  jugadores,
  clasificacion,
  hasSquad,
}: {
  partidos: React.ReactNode;
  finalizados: React.ReactNode;
  jugadores: React.ReactNode;
  /** `undefined` si la competición no tiene tabla (standingsMode "none"). */
  clasificacion?: React.ReactNode;
  hasSquad: boolean;
}) {
  const params = useSearchParams();
  const disponibles: Tab[] = [
    "partidos",
    "finalizados",
    ...(hasSquad ? (["jugadores"] as const) : []),
    ...(clasificacion ? (["clasificacion"] as const) : []),
  ];
  const pedida = params.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(pedida && disponibles.includes(pedida) ? pedida : "partidos");

  const elegir = (t: Tab) => {
    setTab(t);
    guardarEnUrl("tab", t === "partidos" ? null : t);
  };

  const nombre: Record<Tab, string> = {
    partidos: "Partidos",
    finalizados: "Finalizados",
    jugadores: "Jugadores",
    clasificacion: "Clasificación",
  };

  return (
    <div>
      <div className="tabs tabs--scroll" style={{ marginBottom: 24, maxWidth: 140 * disponibles.length }}>
        {disponibles.map((t) => (
          <button key={t} type="button" className={tab === t ? "on" : ""} onClick={() => elegir(t)}>
            {nombre[t]}
          </button>
        ))}
      </div>
      <div hidden={tab !== "partidos"}>{partidos}</div>
      <div hidden={tab !== "finalizados"}>{finalizados}</div>
      {hasSquad && <div hidden={tab !== "jugadores"}>{jugadores}</div>}
      {clasificacion && <div hidden={tab !== "clasificacion"}>{clasificacion}</div>}
    </div>
  );
}
