import type { Fixture } from "@/lib/sports/api-football";
import type { EventoAviso, PushPayload } from "./server";
import { eventoPartido } from "./eventos-partido";

/**
 * Avisos (gol, inicio, final) de los partidos de las ligas extra del
 * calendario —Bundesliga y DFB Pokal de los 4 grandes, amistosos de
 * selecciones— a partir de lo que guarda el cron `directo` (4-dic-2026).
 * Las ligas de la quiniela avisan desde la ingesta (`/api/sports/ingest`);
 * estas no están en `lq_matches`, así que el directo es su única fuente.
 *
 * Solo se compara con la fila anterior: sin ella (primera vez que se ve el
 * partido) no se avisa de goles, para no anunciar como nuevo un marcador
 * que ya venía de antes.
 */
export type AvisoDirecto = { equipos: number[]; payload: PushPayload; evento: EventoAviso };

/** Estas ligas no tienen ficha propia: el aviso abre En vivo. */
const URL_AVISO = "/en-vivo";

export function avisosDeCambio(antes: Fixture | undefined, ahora: Fixture): AvisoDirecto[] {
  const { home, away } = ahora.teams;
  const gl = ahora.goals.home ?? 0;
  const gv = ahora.goals.away ?? 0;
  const id = ahora.fixture.id;
  const avisos: AvisoDirecto[] = [];

  const evento = eventoPartido(antes?.fixture.status.short, ahora.fixture.status.short);
  if (evento === "inicio") {
    avisos.push({
      equipos: [home.id, away.id],
      evento,
      payload: {
        title: `🟢 Empieza ${home.name} – ${away.name}`,
        body: "Sigue el partido en directo en soyreinaldo.com",
        url: URL_AVISO,
        tag: `inicio-${id}`,
      },
    });
  }

  if (antes) {
    const localMarco = gl > (antes.goals.home ?? 0);
    const visitanteMarco = gv > (antes.goals.away ?? 0);
    if (localMarco || visitanteMarco) {
      const minuto = ahora.fixture.status.elapsed;
      avisos.push({
        equipos: [home.id, away.id],
        evento: "gol",
        payload: {
          title: `⚽ Gol del ${localMarco ? home.name : away.name}`,
          body: `${home.name} ${gl}–${gv} ${away.name}` + (minuto != null ? ` · min ${minuto}` : ""),
          url: URL_AVISO,
          // Mismo partido = el aviso se sustituye, no se apila.
          tag: `gol-${id}`,
        },
      });
    }
  }

  // El final solo si se vio el partido en juego: un partido que aparece ya
  // terminado no se anuncia.
  if (evento === "final" && antes) {
    avisos.push({
      equipos: [home.id, away.id],
      evento,
      payload: {
        title: `🏁 Final: ${home.name} ${gl}–${gv} ${away.name}`,
        body: "Mira cómo han ido el resto de partidos en soyreinaldo.com",
        url: URL_AVISO,
        tag: `final-${id}`,
      },
    });
  }
  return avisos;
}
