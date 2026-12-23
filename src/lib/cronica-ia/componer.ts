import type { FichaPartido } from "./datos";

/**
 * Monta el cuerpo del borrador. Las secciones de DATOS (goles, notas,
 * números, tabla) las escribe este código a partir de la ficha: así no hay
 * cifra que la IA pueda torcer. La IA solo pone la prosa de Reinaldo
 * (arranque, lectura de los números y cierre).
 *
 * El cuerpo sale LIMPIO, sin nada que borrar (23-dic-2026, pedido del dueño:
 * lo revisa desde el móvil y borrar ahí es un lío; además se publicaron restos
 * del cuadro de avisos y de los «[PARA TI]»). Los avisos del revisor y las
 * ideas para su opinión van en el correo.
 * Lógica pura, probada en `__tests__/componer.test.ts`.
 */

export type PartesIA = {
  arranque: string;
  lecturaNumeros: string;
  angulos: string[];
  cierre: string;
};

const nota = (n: number | null) => (n == null ? "—" : n.toFixed(1).replace(".", ","));
const min = (m: number | null) => (m == null ? "" : `${m}'`);

export function seccionGoles(f: FichaPartido): string {
  if (f.goles.length === 0) return "Sin goles.";
  return f.goles
    .map((g) => {
      const extra = g.tipo === "penalti" ? " (de penalti)" : g.tipo === "autogol" ? " (en propia puerta)" : "";
      const asist = g.asistencia ? `, asistencia de **${g.asistencia}**` : "";
      return `- **${min(g.minuto)}** · ${g.marcador} · **${g.jugador}**${extra}${asist} (${g.equipo})`;
    })
    .join("\n");
}

export function seccionNotas(f: FichaPartido): string {
  if (f.notasBarca.length === 0) return "";
  const filas = f.notasBarca.map(
    (p) => `| ${p.jugador} | ${p.minutos ?? "—"} | ${nota(p.nota)} | ${p.goles || ""} | ${p.asistencias || ""} |`,
  );
  const conNota = f.notasBarca.filter((p) => p.nota != null);
  const mejor = conNota[0];
  const peor = conNota.at(-1);
  const frase =
    mejor && peor && mejor !== peor
      ? `\n\nEl mejor valorado, **${mejor.jugador}** (${nota(mejor.nota)}); el que menos, **${peor.jugador}** (${nota(peor.nota)}).`
      : "";
  return `| Jugador | Min | Nota | G | A |\n|---|---|---|---|---|\n${filas.join("\n")}${frase}`;
}

export function seccionNumeros(f: FichaPartido): string {
  if (f.estadisticas.length === 0) return "";
  const fmt = (v: string | number) => String(v).replace(/^(\d+)\.(\d+)$/, "$1,$2");
  const filas = f.estadisticas.map((e) => `| ${e.dato} | ${fmt(e.local)} | ${fmt(e.visitante)} |`);
  return `| | ${f.local} | ${f.visitante} |\n|---|---|---|\n${filas.join("\n")}`;
}

export function seccionTabla(f: FichaPartido): string {
  const t = f.tabla;
  if (!t) return "";
  if (t.puesto === 1) {
    const ventaja = t.puntosSegundo != null ? t.puntos - t.puntosSegundo : null;
    const tras =
      ventaja != null && t.segundo
        ? `, con **${ventaja} ${ventaja === 1 ? "punto" : "puntos"}** sobre el **${t.segundo}**`
        : "";
    return `El Barça es **líder** de ${t.competicion} con **${t.puntos} puntos** en ${t.jugados} partidos${tras}.`;
  }
  const distancia = t.puntosLider - t.puntos;
  return `El Barça es **${t.puesto}º** de ${t.competicion} con **${t.puntos} puntos** en ${t.jugados} partidos, a **${distancia} ${distancia === 1 ? "punto" : "puntos"}** del líder, el **${t.lider}**.`;
}

export function componerCuerpo(f: FichaPartido, ia: PartesIA): string {
  const partes: string[] = [];
  partes.push(ia.arranque.trim(), "## Los goles", seccionGoles(f));
  if (f.expulsiones.length) {
    partes.push(
      f.expulsiones.map((e) => `- **Expulsión** · **${min(e.minuto)}** · **${e.jugador}** (${e.equipo})`).join("\n"),
    );
  }
  const notas = seccionNotas(f);
  if (notas) partes.push("## Las notas", notas);
  const numeros = seccionNumeros(f);
  if (numeros) partes.push("## Los números", numeros, ia.lecturaNumeros.trim());
  const tabla = seccionTabla(f);
  if (tabla) partes.push("## Cómo queda la tabla", tabla);
  partes.push("---", ia.cierre.trim());
  return partes.filter((p) => p.trim()).join("\n\n");
}
