/**
 * Los avisos que cada usuario puede apagar (migración 121), con el texto que
 * ve en su perfil. Mismo orden que en la pantalla. Ni «quiniela» ni nada de
 * apuestas: esto se ve dentro de la app (App Store, norma 2.3.6).
 */
export const TIPOS_AVISO = [
  { tipo: "inicio", grupo: "Partidos de tus equipos", texto: "Empieza el partido" },
  { tipo: "gol", grupo: "Partidos de tus equipos", texto: "Goles" },
  { tipo: "final", grupo: "Partidos de tus equipos", texto: "Resultado final" },
  { tipo: "dia_partido", grupo: "Partidos de tus equipos", texto: "«Hoy juega tu equipo», por la mañana" },
  { tipo: "directo", grupo: "Reinaldo", texto: "Reinaldo empieza un directo en YouTube" },
  { tipo: "recordatorios", grupo: "Juegos", texto: "Recordatorio de Adivina el marcador" },
  { tipo: "resumen", grupo: "Juegos", texto: "Tus puntos al acabar la jornada" },
  { tipo: "racha", grupo: "Juegos", texto: "No pierdas la racha de los juegos" },
  { tipo: "menciones", grupo: "Juegos", texto: "Alguien te menciona en el chat" },
] as const;

export type TipoAvisoCarta = (typeof TIPOS_AVISO)[number]["tipo"];

export const ES_TIPO_AVISO = new Set<string>(TIPOS_AVISO.map((t) => t.tipo));
