/**
 * Cómo se ve la barra de abajo en el móvil (el dueño, 18-dic): «flotante»
 * (la cápsula de cristal, como FotMob o Instagram; la de siempre hasta la
 * auditoría del 15-dic) o «fija» (pegada al borde). La elige cada persona y
 * se guarda en su aparato. Por defecto, flotante: el CSS la pinta así salvo
 * que <html> lleve data-barra="fija".
 */
export type Barra = "flotante" | "fija";
export const CLAVE_BARRA = "sr-barra";

export function leerBarra(valor: string | null | undefined): Barra {
  return valor === "fija" ? "fija" : "flotante";
}

/** En el <head>, antes de pintar, para que la barra no salte al cargar. */
export const SCRIPT_BARRA = `(function(){try{if(localStorage.getItem("${CLAVE_BARRA}")==="fija")document.documentElement.dataset.barra="fija"}catch(e){}})();`;
