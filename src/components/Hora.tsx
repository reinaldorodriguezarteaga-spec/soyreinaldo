"use client";

import { useSyncExternalStore } from "react";

/**
 * Horas en el huso de quien mira (18-dic: el dueño, de viaje en EE. UU.,
 * veía los saques en hora de España). El servidor no sabe dónde está el
 * aparato: pinta la hora de Madrid y, al hidratar, React vuelve a pintar con
 * el huso del aparato (useSyncExternalStore con instantánea de servidor
 * distinta: sin errores de hidratación). En España no cambia nada.
 *
 * Los DÍAS (Hoy, Mañana, la tira de fechas) siguen en hora de Madrid: así
 * están construidos el calendario y las cachés.
 */
export const ZONA_MADRID = "Europe/Madrid";

let zonaAparato: string | null = null;
function leerZona(): string {
  if (zonaAparato) return zonaAparato;
  try {
    zonaAparato = Intl.DateTimeFormat().resolvedOptions().timeZone || ZONA_MADRID;
  } catch {
    zonaAparato = ZONA_MADRID;
  }
  return zonaAparato;
}
const nada = () => () => {};

export function useZona(): string {
  return useSyncExternalStore(nada, leerZona, () => ZONA_MADRID);
}

export function formatearEn(
  zona: string,
  fecha: string | number | Date,
  opciones: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("es-ES", { ...opciones, timeZone: zona }).format(new Date(fecha));
}

/** yyyy-mm-dd de un instante en el huso dado. */
export function diaEn(zona: string, ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(ms);
}

/** Solo la hora del saque, «21:00». */
export const SOLO_HORA: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
/** «sáb, 19 dic, 21:00». */
export const DIA_Y_HORA: Intl.DateTimeFormatOptions = {
  weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
};

/** Para pintar una fecha u hora desde un componente de servidor. */
export default function Hora({
  fecha,
  opciones = SOLO_HORA,
  mayusculas = false,
  capital = false,
}: {
  fecha: string | number;
  opciones?: Intl.DateTimeFormatOptions;
  mayusculas?: boolean;
  /** «Sáb 19 dic 21:00»: primera en mayúscula, sin comas ni puntos. */
  capital?: boolean;
}) {
  const zona = useZona();
  let texto = formatearEn(zona, fecha, opciones);
  if (capital) texto = texto.replace(/[.,]/g, "").replace(/^./, (c) => c.toUpperCase());
  return <>{mayusculas ? texto.toUpperCase() : texto}</>;
}
