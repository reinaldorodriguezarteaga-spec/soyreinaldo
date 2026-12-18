/**
 * Abreviaturas y apodos de equipos para el buscador (el dueño, 17-dic: «al
 * poner psg sería bueno que buscara al Paris Saint-Germain»). La API solo
 * encuentra por el nombre oficial, así que lo tecleado se traduce antes de
 * preguntarle. El valor es lo que se le busca a la API, comprobado con los
 * nombres que trae (clasificaciones en `sports_cache`).
 *
 * Clave: en minúsculas, sin tildes, sin puntos ni guiones y con un solo
 * espacio. Mínimo tres letras: el buscador no pregunta con menos.
 */
const ALIAS: Record<string, string> = {
  psg: "Paris Saint Germain",
  "paris sg": "Paris Saint Germain",
  "paris saint germain": "Paris Saint Germain",
  barca: "Barcelona",
  fcb: "Barcelona",
  atleti: "Atletico Madrid",
  atletico: "Atletico Madrid",
  "atletico de madrid": "Atletico Madrid",
  atm: "Atletico Madrid",
  rma: "Real Madrid",
  united: "Manchester United",
  "man utd": "Manchester United",
  "man united": "Manchester United",
  manutd: "Manchester United",
  mufc: "Manchester United",
  city: "Manchester City",
  "man city": "Manchester City",
  mancity: "Manchester City",
  mcfc: "Manchester City",
  spurs: "Tottenham",
  bvb: "Borussia Dortmund",
  dortmund: "Borussia Dortmund",
  // El dueño, 18-dic: «el BVB puede ser también el Borussia o el Dortmund».
  borussia: "Borussia Dortmund",
  borusia: "Borussia Dortmund",
  "borussia dortmund": "Borussia Dortmund",
  "borusia dortmund": "Borussia Dortmund",
  juve: "Juventus",
  bilbao: "Athletic Club",
  "athletic bilbao": "Athletic Club",
  "la real": "Real Sociedad",
  forest: "Nottingham Forest",
  villa: "Aston Villa",
  lfc: "Liverpool",
  "inter de milan": "Inter",
  "inter milan": "Inter",
  "ac milan": "AC Milan",
};

export function claveBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[.\-']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lo que hay que buscar en la API para lo que ha tecleado la persona. */
export function busquedaDeEquipo(texto: string): string {
  return ALIAS[claveBusqueda(texto)] ?? texto;
}
