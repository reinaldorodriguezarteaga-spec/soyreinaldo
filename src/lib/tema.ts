export type Tema = "oscuro" | "claro" | "sistema";
export const CLAVE_TEMA = "sr-tema";
export const COLOR_BARRA = { oscuro: "#0B0D12", claro: "#F3F5F9" } as const;

/** El tema que se pinta: «sistema» se resuelve con la preferencia del aparato. */
export function temaEfectivo(tema: Tema, sistemaClaro: boolean): "oscuro" | "claro" {
  if (tema === "sistema") return sistemaClaro ? "claro" : "oscuro";
  return tema;
}

export function leerTema(valor: string | null | undefined): Tema {
  return valor === "claro" || valor === "sistema" ? valor : "oscuro";
}

/** Se ejecuta en el <head> antes de pintar: mismo criterio que temaEfectivo. */
export const SCRIPT_TEMA = `(function(){try{var t=localStorage.getItem("${CLAVE_TEMA}");var c=t==="claro"||(t==="sistema"&&matchMedia("(prefers-color-scheme: light)").matches);if(c){document.documentElement.dataset.tema="claro";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","${COLOR_BARRA.claro}")}}catch(e){}})();`;
