/**
 * Encontrar un equipo por cómo lo escribe la gente («el Barça», «atleti»,
 * «la Real»). Lógica pura, probada en `__tests__/equipos.test.ts`.
 */

export const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Apodos → nombre tal como viene en la caché (ya normalizado). */
const APODOS: Record<string, string> = {
  barca: "barcelona",
  "fc barcelona": "barcelona",
  "el barca": "barcelona",
  culers: "barcelona",
  madrid: "real madrid",
  "el madrid": "real madrid",
  merengues: "real madrid",
  atleti: "atletico madrid",
  atletico: "atletico madrid",
  "atletico de madrid": "atletico madrid",
  betis: "real betis",
  "la real": "real sociedad",
  athletic: "athletic club",
  "athletic bilbao": "athletic club",
  bilbao: "athletic club",
  celta: "celta vigo",
  "celta de vigo": "celta vigo",
  depor: "deportivo la coruna",
  deportivo: "deportivo la coruna",
  rayo: "rayo vallecano",
  racing: "racing santander",
  psg: "paris saint germain",
  "paris saint-germain": "paris saint germain",
  united: "manchester united",
  "man united": "manchester united",
  "man utd": "manchester united",
  city: "manchester city",
  "man city": "manchester city",
  spurs: "tottenham",
  juve: "juventus",
  bayern: "bayern munchen",
  "bayern munich": "bayern munchen",
  "bayern de munich": "bayern munchen",
  inter: "inter",
  "inter de milan": "inter",
  milan: "ac milan",
};

export type EquipoConocido = { id: number; nombre: string };

/** Quita artículos y palabras de relleno del principio («el Barça»). */
function limpiar(q: string): string {
  return normalizar(q).replace(/^(el|la|los|las|del|de)\s+/, "");
}

/**
 * El equipo que mejor encaja con lo escrito, o null. Orden: nombre exacto,
 * apodo, el nombre empieza por lo escrito, lo contiene. Si hay empate en el
 * mismo nivel gana el nombre más corto («Barcelona» antes que «Barcelona
 * SC»).
 */
export function buscarEquipo(
  escrito: string,
  equipos: EquipoConocido[],
): EquipoConocido | null {
  const q = limpiar(escrito);
  if (!q) return null;
  const objetivo = APODOS[q] ?? APODOS[normalizar(escrito)] ?? q;
  const conNorma = equipos.map((e) => ({ e, n: normalizar(e.nombre) }));
  const porLongitud = (a: { n: string }, b: { n: string }) => a.n.length - b.n.length;

  const exacto = conNorma.find((x) => x.n === objetivo);
  if (exacto) return exacto.e;
  const empieza = conNorma.filter((x) => x.n.startsWith(objetivo)).sort(porLongitud);
  if (empieza[0]) return empieza[0].e;
  const contiene = conNorma
    .filter((x) => x.n.includes(objetivo) || (objetivo.length >= 5 && objetivo.includes(x.n)))
    .sort(porLongitud);
  return contiene[0]?.e ?? null;
}
