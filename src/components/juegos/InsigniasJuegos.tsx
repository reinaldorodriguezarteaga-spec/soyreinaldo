"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarCheck, Crown, Flame, LayoutGrid, Medal, Zap, type LucideIcon } from "lucide-react";
import { misInsignias } from "@/app/juegos/acciones";
import type { ClaveInsignia, Insignia } from "@/lib/juegos/insignias";

const ICONOS: Record<ClaveInsignia, LucideIcon> = {
  semana: Flame,
  mes: CalendarCheck,
  todoterreno: LayoutGrid,
  valiente: Zap,
  veterano: Medal,
  mejor: Crown,
};

/**
 * Insignias de los juegos (13-dic-2026) en la portada de /juegos: las
 * conseguidas en color y las que faltan en gris con su progreso. Solo con
 * sesión: sin ella, una línea que invita a entrar.
 */
export default function InsigniasJuegos() {
  const [insignias, setInsignias] = useState<Insignia[] | null | undefined>(undefined);

  useEffect(() => {
    misInsignias()
      .then(setInsignias)
      .catch(() => setInsignias(null));
  }, []);

  if (insignias === undefined) return null;
  if (insignias === null) {
    return (
      <p className="jg-insignias__nota" id="insignias">
        🏅 Con cuenta, cada reto del día suma para tus insignias: rachas, Todoterreno, Sin miedo…{" "}
        <Link href="/login?redirect=/juegos">Entra</Link>
      </p>
    );
  }

  const hechas = insignias.filter((i) => i.conseguida).length;
  return (
    <section className="jg-insignias" id="insignias" aria-label="Tus insignias">
      <p className="jg-insignias__titulo">
        Tus insignias <span className="mono">{hechas} de {insignias.length}</span>
      </p>
      <ul>
        {insignias.map((i) => {
          const I = ICONOS[i.clave];
          return (
            <li key={i.clave} className={i.conseguida ? "is-on" : ""} title={i.descripcion}>
              <I aria-hidden className="jg-insignias__ico" />
              <span className="jg-insignias__nombre">
                {i.nombre}
                {i.veces > 1 && <strong> ×{i.veces}</strong>}
              </span>
              <span className="jg-insignias__desc">{i.descripcion}</span>
              {!i.conseguida && (
                <span className="jg-insignias__barra" aria-label={`${i.actual} de ${i.objetivo}`}>
                  <span style={{ width: `${(i.actual / i.objetivo) * 100}%` }} />
                  <em className="mono">
                    {i.actual}/{i.objetivo}
                  </em>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
