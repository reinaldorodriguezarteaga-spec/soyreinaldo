import { generateText, Output } from "ai";
import { z } from "zod";
import { MODELO_CHAT, costeDolares } from "@/lib/chat/config";
import type { FichaPartido } from "./datos";
import { componerCuerpo } from "./componer";
import { revisarProsa } from "./revisar";

/**
 * Redacta el BORRADOR de análisis de un partido del Barça con la voz de
 * Reinaldo (guía: skill «analisis-futbol-reinaldo»). Nunca se publica solo:
 * va a /admin/analisis para que él ponga su tesis y lo publique.
 *
 * Primer ensayo (Barça 2-1 City, 12-dic): con el cuerpo entero en manos de
 * la IA se inventó una remontada que no hubo, contexto que no estaba en los
 * datos («segunda victoria seguida contra un gordo») y se saltó el formato.
 * Ahora la IA solo escribe la prosa; goles, notas, números y tabla los monta
 * `componer.ts` con la ficha, y los hechos que se prestan a error (si hubo
 * remontada, la diferencia en la tabla) van ya calculados.
 */

export type Borrador = {
  titulo: string;
  extracto: string;
  cuerpo: string;
  dolares: number;
  /** Solo para el correo, nunca en el cuerpo: lo que conviene comprobar… */
  avisos: string[];
  /** …y las ideas por si quiere añadir su opinión. */
  angulos: string[];
};

export type EjemploEstilo = { titulo: string; extracto: string | null; cuerpo: string };

/** Hechos clave en frases, calculados por código: la IA no los deduce. */
export function hechosClave(f: FichaPartido): string[] {
  const rival = f.barcaEsLocal ? f.visitante : f.local;
  const hechos = [
    `Resultado: ${f.local} ${f.marcador} ${f.visitante} (${f.resultadoBarca} del Barça), ${f.competicion}${f.ronda ? `, ${f.ronda}` : ""}${f.estadio ? `, en el ${f.estadio}` : ""}.`,
    `El Barça jugó como ${f.barcaEsLocal ? "local" : "visitante"} contra el ${rival}.`,
  ];
  if (f.resultadoBarca === "victoria") {
    hechos.push(
      f.barcaFuePerdiendo
        ? "El Barça fue perdiendo en algún momento y le dio la vuelta: SÍ fue una remontada."
        : "El Barça NUNCA fue perdiendo: NO fue una remontada; no uses esa palabra.",
    );
  } else if (f.resultadoBarca === "empate" && f.barcaFueGanando) {
    hechos.push("El Barça fue ganando y se dejó empatar.");
  } else if (f.resultadoBarca === "derrota" && f.barcaFueGanando) {
    hechos.push("El Barça fue ganando y acabó perdiendo.");
  }
  for (const g of f.goles) {
    hechos.push(
      `Minuto ${g.minuto ?? "?"}: gol de ${g.jugador} (${g.equipo}${g.tipo !== "gol" ? `, ${g.tipo}` : ""}${g.asistencia ? `, asistencia de ${g.asistencia}` : ""}), ${g.marcador}.`,
    );
  }
  for (const e of f.expulsiones) hechos.push(`Minuto ${e.minuto ?? "?"}: expulsado ${e.jugador} (${e.equipo}).`);
  return hechos;
}

function instrucciones(ejemplos: EjemploEstilo[]): string {
  const muestras = ejemplos
    .map((e, i) => `--- EJEMPLO ${i + 1} ---\nTítulo: ${e.titulo}\nEntradilla: ${e.extracto ?? ""}\n${e.cuerpo.slice(0, 2000)}`)
    .join("\n\n");

  return `Escribes piezas de un BORRADOR de análisis para la web de Reinaldo Rodríguez (@SoyReinaldoR), creador de contenido culé. Las tablas de goles, notas y estadísticas ya las pone la web: tú solo escribes la prosa. Él revisará el borrador antes de publicarlo.

VOZ DE REINALDO
- Primera persona, culé declarado, cercano y directo. Español LATINO: «ustedes», nunca «vosotros».
- Recursos suyos: anáfora en tres tiempos con giro final, paréntesis irónico, veredictos secos, cierre seco o con pregunta al lector. Úsalos solo si encajan con los hechos.
- Como mucho una palabra en MAYÚSCULAS en todo el texto. Nada de palabras pomposas. Sin emojis.
- Respeto a todos, también al rival y al árbitro.

DATOS: SOLO LOS QUE TE DOY
- Cuenta SOLO lo que dicen los HECHOS CLAVE y la FICHA. Nada de rachas, historial, lesiones, declaraciones, sorteos, polémicas ni «la semana que viene»: no los sabes.
- Respeta los HECHOS CLAVE al pie de la letra (si dicen que NO fue remontada, no lo fue).
- Llama a los jugadores como vienen en la ficha.
- NO describas cómo fue un gol (cabezazo, disparo, desde dónde, de qué jugada): la ficha solo dice minuto, autor y asistencia.
- NO hables del futuro (clasificaciones, octavos, próximos partidos, mercado de fichajes) ni de lo que pasó antes de este partido.
- Un minuto con apóstrofo (34') es SOLO el minuto de un gol o una expulsión. Los minutos JUGADOS se escriben «jugó 89 minutos».

OPINIÓN: LA PONE ÉL
- No te inventes lo que piensa Reinaldo de jugadores, entrenador o árbitro. En «angulos» propones temas para que él opine, apoyados en un dato de la ficha, en forma de pregunta o de idea breve.

LO QUE DEVUELVES
- titulo: corto y con ángulo, no el titular genérico de un periódico; sin comillas.
- extracto: entradilla de 15 a 25 palabras que AÑADA algo al título.
- arranque: 2 párrafos (120-200 palabras en total) en su voz con el resultado y cómo fue. Puede llevar **negritas** en nombres y datos.
- lecturaNumeros: 2-3 frases que interpreten la tabla de estadísticas (posesión, tiros, xG…).
- angulos: 2 o 3 temas para su opinión (se los mandamos aparte, no salen en el texto).
- En arranque, lecturaNumeros y cierre, nada de notas para él, corchetes, huecos por rellenar ni avisos: el texto tiene que poder publicarse tal cual.
- cierre: una frase final seca o una pregunta al lector.

Así escribe Reinaldo (imita el tono; NO copies frases ni datos de estos ejemplos):

${muestras}`;
}

const esquema = z.object({
  titulo: z.string().min(5).max(110),
  extracto: z.string().min(20).max(260),
  arranque: z.string().min(200),
  lecturaNumeros: z.string().min(40),
  angulos: z.array(z.string().min(10)).min(2).max(3),
  cierre: z.string().min(5).max(300),
});

export async function redactarBorrador(ficha: FichaPartido, ejemplos: EjemploEstilo[]): Promise<Borrador> {
  const { output, usage } = await generateText({
    model: MODELO_CHAT,
    system: instrucciones(ejemplos),
    prompt: `HECHOS CLAVE (calculados, son la verdad):\n- ${hechosClave(ficha).join("\n- ")}\n\nFICHA DEL PARTIDO:\n${JSON.stringify(ficha)}`,
    output: Output.object({ schema: esquema }),
    maxOutputTokens: 3000,
    temperature: 0.6,
  });
  return {
    titulo: output.titulo.trim().replace(/^["«]|["»]$/g, ""),
    extracto: output.extracto.trim(),
    cuerpo: componerCuerpo(ficha, output),
    avisos: revisarProsa(ficha, output),
    angulos: output.angulos.map((a) => a.trim()),
    dolares: costeDolares(usage.inputTokens ?? 0, usage.outputTokens ?? 0),
  };
}
