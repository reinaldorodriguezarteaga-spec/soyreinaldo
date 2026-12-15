"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { isFinal, type Fixture } from "@/lib/sports/api-football";
import { cuantosMostrar, guardarEnUrl } from "@/lib/sports/url-estado";
import CompactMatchRow from "@/components/CompactMatchRow";

const PASO = 10;
const MADRID_TZ = "Europe/Madrid";

function dayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MADRID_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function dayLabel(iso: string, todayKey: string, tomorrowKey: string, yesterdayKey: string): string {
  const k = dayKey(iso);
  if (k === todayKey) return "Hoy";
  if (k === tomorrowKey) return "Mañana";
  if (k === yesterdayKey) return "Ayer";
  const d = new Date(iso);
  const wd = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID_TZ, weekday: "short" }).format(d);
  const day = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID_TZ, day: "numeric" }).format(d);
  const mon = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID_TZ, month: "short" }).format(d);
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${day} ${mon}`.replace(/\./g, "");
}

/**
 * Partidos del equipo agrupados por día, en dos listas (15-dic, pedido del
 * dueño): «Partidos» (en juego y próximos, del más cercano al más lejano) y
 * «Finalizados» (del más reciente hacia atrás). En vez de páginas, «Ver
 * más», y lo cargado se guarda en la URL (?np= / ?nf=): al volver desde un
 * partido se ve lo mismo y el navegador recupera el scroll.
 */
export default function TeamFixturesList({
  fixtures,
  slug,
  modo = "proximos",
}: {
  fixtures: Fixture[];
  slug: string;
  modo?: "proximos" | "finalizados";
}) {
  const params = useSearchParams();
  const clave = modo === "finalizados" ? "nf" : "np";
  const lista = modo === "finalizados"
    ? fixtures.filter(isFinal).sort((a, b) => Date.parse(b.fixture.date) - Date.parse(a.fixture.date))
    : fixtures.filter((f) => !isFinal(f)).sort((a, b) => Date.parse(a.fixture.date) - Date.parse(b.fixture.date));
  const [cuantos, setCuantos] = useState(() => cuantosMostrar(params.get(clave), lista.length, PASO));
  // La hora de referencia se fija UNA vez al montar, para los rótulos
  // hoy/ayer/mañana (leer el reloj en cada render es impuro).
  const [ahora] = useState(() => Date.now());

  // A ancho completo del `.wrap` (hasta 1240px) las filas compactas quedaban
  // ilegibles: columna acotada + variante ampliada (--lg), como en /en-vivo.
  const columna = { maxWidth: 780, margin: "0 auto" } as const;

  if (lista.length === 0) {
    return (
      <div
        className="panel"
        style={{ ...columna, padding: 28, textAlign: "center", borderStyle: "dashed", color: "var(--text-dim)" }}
      >
        {modo === "finalizados" ? "Aún no hay partidos terminados." : "No hay partidos por jugar."}
      </div>
    );
  }

  const slice = lista.slice(0, cuantos);
  const verMas = () => {
    const n = Math.min(cuantos + PASO, lista.length);
    setCuantos(n);
    guardarEnUrl(clave, String(n));
  };

  const todayKey = dayKey(new Date(ahora).toISOString());
  const tomorrowKey = dayKey(new Date(ahora + 86400000).toISOString());
  const yesterdayKey = dayKey(new Date(ahora - 86400000).toISOString());

  // Agrupar por día (para los rótulos).
  const groups: { key: string; label: string; items: Fixture[] }[] = [];
  for (const f of slice) {
    const k = dayKey(f.fixture.date);
    const last = groups[groups.length - 1];
    if (last && last.key === k) last.items.push(f);
    else groups.push({ key: k, label: dayLabel(f.fixture.date, todayKey, tomorrowKey, yesterdayKey), items: [f] });
  }

  return (
    <div style={columna}>
      <div className="panel" style={{ overflow: "hidden" }}>
        {groups.map((g) => (
          <div key={g.key}>
            <p
              className="mono"
              style={{
                color: "var(--text-dim)",
                fontSize: "0.62rem",
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                margin: 0,
                padding: "10px 14px 2px",
                borderTop: "1px solid var(--line)",
                background: "var(--surface-2)",
              }}
            >
              {g.label}
            </p>
            <div className="hmrowlist hmrowlist--lg" style={{ padding: "0 8px" }}>
              {g.items.map((f) => (
                <CompactMatchRow
                  key={f.fixture.id}
                  fx={f}
                  href={`/liga/${slug}/partido/${f.fixture.id}`}
                  badge={f.league?.name}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {cuantos < lista.length && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 16, marginTop: 16 }}>
          <button type="button" className="btn btn--ghost" onClick={verMas}>
            Ver más
          </button>
          <span className="mono" style={{ color: "var(--text-dim)", fontSize: "0.8rem" }}>
            {cuantos} de {lista.length}
          </span>
        </div>
      )}
    </div>
  );
}
