import type { FichaPartido } from "./datos";
import type { PartesIA } from "./componer";

/**
 * Revisor automático de la prosa de la IA (12-dic-2026). En el ensayo del
 * Barça-City la IA escribió «Haaland igualó con un cabezazo», «octavos en el
 * bolsillo», «fichar portero en enero» y una asistencia «en el minuto 89»
 * (eran los minutos jugados). Ninguna instrucción lo evita al 100 %, así que
 * se marcan para que el dueño lo mire antes de publicar.
 *
 * Dos pruebas: 1) minutos («89'», «minuto 89») que no son de ningún gol ni
 * expulsión; 2) palabras de cosas que la ficha nunca cuenta (cómo fue un gol,
 * el futuro, fichajes, lesiones, rachas). Lógica pura, con tests.
 */

/** Palabra entera con tildes incluidas (`\\b` de JS no ve la «á» de «árbitro»). */
const palabras = (alternativas: string) => new RegExp(`(?<![\\p{L}\\d])(?:${alternativas})(?![\\p{L}\\d])`, "iu");

const RIESGO: [RegExp, string][] = [
  [palabras(String.raw`cabezazo|remate|disparo|chut|zurdazo|derechazo|volea|chilena|tiro libre|falta directa|contragolpe|contraataque|desde fuera del área|dentro del área|al palo|rechace`), "cómo fue la jugada (la ficha no lo dice)"],
  [palabras(String.raw`octavos|cuartos|semifinal|clasificad[oa]s?|eliminad[oa]s?|en el bolsillo|virtualmente`), "pronóstico de clasificación"],
  [palabras(String.raw`enero|verano|mercado|fichar|fichaje|renovaci[oó]n|contrato`), "mercado o fichajes (no está en la ficha)"],
  [palabras(String.raw`lesi[oó]n|lesionad[oa]|sancionad[oa]|tocad[oa]`), "lesiones o sanciones (no está en la ficha)"],
  [palabras(String.raw`racha|seguid[oa]s|consecutiv[oa]s|invicto|sin perder|historial|precedente|últimos? \d+`), "rachas o historial (no está en la ficha)"],
  [palabras(String.raw`declar[oó]|dijo|afirm[oó]|rueda de prensa|Flick|Guardiola|entrenador`), "declaraciones o entrenadores (no está en la ficha)"],
  [palabras(String.raw`árbitro|VAR|penalti no pitado|polémic[oa]`), "arbitraje (no está en la ficha)"],
];

/** Frases de un texto (para citar solo la que tiene el problema). */
const frases = (t: string) =>
  t
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((f) => f.trim())
    .filter(Boolean);

export function revisarProsa(f: FichaPartido, ia: PartesIA): string[] {
  // Los ángulos no se revisan: no salen en el artículo, solo en el correo.
  const textos = [ia.arranque, ia.lecturaNumeros, ia.cierre];
  const minutosReales = new Set(
    [...f.goles.map((g) => g.minuto), ...f.expulsiones.map((e) => e.minuto)].filter((m): m is number => m != null),
  );
  const avisos: string[] = [];
  const visto = new Set<string>();
  const avisar = (frase: string, motivo: string) => {
    const clave = `${frase}|${motivo}`;
    if (visto.has(clave)) return;
    visto.add(clave);
    avisos.push(`«${frase.replace(/\*\*/g, "")}» → ${motivo}`);
  };

  for (const texto of textos) {
    for (const frase of frases(texto)) {
      for (const m of frase.matchAll(/(?:minuto\s+(\d{1,3}))|(?:\b(\d{1,3})['’])/gi)) {
        const n = Number(m[1] ?? m[2]);
        if (!minutosReales.has(n)) avisar(frase, `el minuto ${n} no es de ningún gol ni expulsión`);
      }
      for (const [re, motivo] of RIESGO) if (re.test(frase)) avisar(frase, motivo);
    }
  }
  return avisos;
}
