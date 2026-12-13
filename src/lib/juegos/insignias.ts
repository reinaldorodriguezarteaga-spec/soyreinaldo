import { JUEGOS_DIARIOS } from "@/lib/juegos/reto-del-dia";

/**
 * Insignias de los juegos (13-dic-2026, pedido del dueño): un motivo más para
 * volver cada día y para jugar con cuenta. Puras: salen de los retos del día
 * guardados (`juego_resultados`), sin guardar nada aparte. Las que faltan se
 * enseñan con su progreso.
 */

export type FilaJuego = { juego: string; dia: number; nivel: string };

export type ClaveInsignia = "semana" | "mes" | "todoterreno" | "valiente" | "veterano" | "mejor";

export type Insignia = {
  clave: ClaveInsignia;
  nombre: string;
  descripcion: string;
  conseguida: boolean;
  /** Progreso hacia el objetivo (sin pasar del objetivo). */
  actual: number;
  objetivo: number;
  /** Cuántas veces, en las que se repiten («el mejor del día»). */
  veces: number;
};

const DEF: { clave: ClaveInsignia; nombre: string; descripcion: string; objetivo: number }[] = [
  { clave: "semana", nombre: "Una semana seguida", descripcion: "7 días seguidos terminando algún reto del día", objetivo: 7 },
  { clave: "mes", nombre: "Un mes seguido", descripcion: "30 días seguidos terminando algún reto del día", objetivo: 30 },
  { clave: "todoterreno", nombre: "Todoterreno", descripcion: `Terminar el reto del día de los ${JUEGOS_DIARIOS.length} juegos`, objetivo: JUEGOS_DIARIOS.length },
  { clave: "valiente", nombre: "Sin miedo", descripcion: "10 retos del día en nivel difícil", objetivo: 10 },
  { clave: "veterano", nombre: "Veterano", descripcion: "50 retos del día terminados", objetivo: 50 },
  { clave: "mejor", nombre: "El mejor del día", descripcion: "Más puntos que nadie en un reto del día", objetivo: 1 },
];

/** La racha más larga de días seguidos de toda la historia. */
export function mejorRacha(dias: Iterable<number>): number {
  const orden = [...new Set(dias)].sort((a, b) => a - b);
  let mejor = 0;
  let racha = 0;
  for (let i = 0; i < orden.length; i++) {
    racha = i > 0 && orden[i] === orden[i - 1] + 1 ? racha + 1 : 1;
    mejor = Math.max(mejor, racha);
  }
  return mejor;
}

/** Todas las insignias, conseguidas o no. `ganados`: retos del día en los
 * que nadie sacó más puntos (función `juegos_dias_ganados`). */
export function insigniasJuegos(filas: FilaJuego[], ganados = 0): Insignia[] {
  const racha = mejorRacha(filas.map((f) => f.dia));
  const juegos = new Set(filas.map((f) => f.juego)).size;
  const valor: Record<ClaveInsignia, number> = {
    semana: racha,
    mes: racha,
    todoterreno: juegos,
    valiente: filas.filter((f) => f.nivel === "dificil").length,
    veterano: filas.length,
    mejor: ganados,
  };
  return DEF.map((d) => ({
    ...d,
    conseguida: valor[d.clave] >= d.objetivo,
    actual: Math.min(valor[d.clave], d.objetivo),
    veces: d.clave === "mejor" ? ganados : valor[d.clave] >= d.objetivo ? 1 : 0,
  }));
}

/** Las que se acaban de conseguir entre dos momentos. */
export const insigniasNuevas = (antes: Insignia[], despues: Insignia[]): Insignia[] =>
  despues.filter((d) => d.conseguida && !antes.find((a) => a.clave === d.clave)?.conseguida);
