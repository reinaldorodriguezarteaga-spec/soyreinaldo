import type { CalendarDay, HomeWidgetData } from "./widget-data";

const madrid = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" });
export const diaMadrid = (ms: number) => madrid.format(ms);

export function fusionarParcial(prev: HomeWidgetData | null, nuevo: HomeWidgetData): HomeWidgetData {
  if (!nuevo.parcial || !prev || diaMadrid(prev.actualizado) !== diaMadrid(nuevo.actualizado)) return nuevo;
  const recibidos = new Set(nuevo.groups.map(g => g.competition.slug));
  const faltantes = prev.groups.filter(g => !recibidos.has(g.competition.slug));
  return { ...nuevo, groups: [...nuevo.groups, ...faltantes] };
}

// Busca el primer milisegundo del día siguiente, también en días de 23 o 25 h.
export function medianocheMadrid(ahora: number) {
  const hoy = diaMadrid(ahora);
  let fin = ahora + 26 * 3600_000;
  while (fin - ahora > 1) {
    const medio = Math.floor((ahora + fin) / 2);
    if (diaMadrid(medio) === hoy) ahora = medio;
    else fin = medio;
  }
  return fin;
}

export function vistaHoy(directo: HomeWidgetData | null, dias: CalendarDay[] | null, errorCalendario: boolean) {
  const visibles = new Set(directo?.groups.flatMap(g => [...g.live, ...g.finishedToday].map(f => f.fixture.id)));
  const calendario = (dias ?? []).map(d => ({
    ...d, fixtures: d.fixtures.filter(f => !visibles.has(f.fixture.id)),
  })).filter(d => d.fixtures.length);
  const error = !directo || directo.parcial || !dias || errorCalendario;
  return { calendario, error, vacio: !error && !visibles.size && !calendario.length };
}

// El calendario también cubre ligas extra y saques fuera de la ventana
// del proveedor. Nunca reactivar por un próximo antiguo que ya terminó.
export function siguienteSaque(datos: HomeWidgetData | null, dias: CalendarDay[] | null, hoy: string) {
  let saque = datos?.proximoSaque ?? null;
  for (const dia of dias ?? []) {
    if (dia.dateKey !== hoy && dia.dateKey !== "favoritos") continue;
    for (const f of dia.fixtures) {
      const ms = Date.parse(f.fixture.date);
      if (f.fixture.status.short === "NS" && ms > (datos?.actualizado ?? 0) && diaMadrid(ms) === hoy) {
        saque = Math.min(saque ?? ms, ms);
      }
    }
  }
  return saque;
}
