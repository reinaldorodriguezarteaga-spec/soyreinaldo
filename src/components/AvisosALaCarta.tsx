"use client";

import { useState, useTransition } from "react";
import { SlidersHorizontal } from "lucide-react";
import Icono from "@/components/Icono";
import { guardarAvisosApagados } from "@/app/actions/favorites";
import { TIPOS_AVISO } from "@/lib/push/tipos";

/**
 * Avisos a la carta (3-dic-2026, app 1.4): cada tipo de aviso se enciende o
 * se apaga aparte, para todos los equipos y dispositivos del usuario. Lo que
 * se elige por equipo («todo / solo el final / nada») sigue en Favoritos.
 */
export default function AvisosALaCarta({ apagadosIniciales }: { apagadosIniciales: string[] }) {
  const [apagados, setApagados] = useState(() => new Set(apagadosIniciales));
  const [pendiente, start] = useTransition();
  const [error, setError] = useState(false);

  const cambiar = (tipo: string, encendido: boolean) => {
    const antes = apagados;
    const nuevo = new Set(apagados);
    if (encendido) nuevo.delete(tipo);
    else nuevo.add(tipo);
    setApagados(nuevo);
    setError(false);
    start(async () => {
      const r = await guardarAvisosApagados([...nuevo]);
      if (!r.ok) {
        setApagados(antes);
        setError(true);
      }
    });
  };

  const grupos = [...new Set(TIPOS_AVISO.map((t) => t.grupo))];

  return (
    <div className="panel" style={{ padding: 20, marginTop: 20 }}>
      <h2 style={{ margin: "0 0 6px", fontSize: "1.15rem" }}>
        <Icono icono={SlidersHorizontal} tono="azul" tam="sm" /> Qué avisos quieres
      </h2>
      <p style={{ color: "var(--text-dim)", margin: "0 0 14px", fontSize: "0.92rem" }}>
        Apaga los que no te interesen. Vale para el móvil y el ordenador a la vez.
      </p>
      {grupos.map((grupo) => (
        <fieldset key={grupo} className="avisos-carta">
          <legend>{grupo}</legend>
          {TIPOS_AVISO.filter((t) => t.grupo === grupo).map((t) => (
            <label key={t.tipo} className="avisos-carta__fila">
              <span>{t.texto}</span>
              <input
                type="checkbox"
                role="switch"
                className="avisos-carta__interruptor"
                checked={!apagados.has(t.tipo)}
                disabled={pendiente}
                onChange={(e) => cambiar(t.tipo, e.target.checked)}
              />
            </label>
          ))}
        </fieldset>
      ))}
      {error && (
        <p role="alert" style={{ color: "var(--mal)", margin: "8px 0 0", fontSize: "0.9rem" }}>
          No se pudo guardar. Prueba otra vez.
        </p>
      )}
    </div>
  );
}
