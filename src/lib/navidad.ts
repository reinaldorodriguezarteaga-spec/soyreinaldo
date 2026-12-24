/**
 * Adornos de Navidad (24-dic-2026, pedido del dueño): gorro en el logo,
 * guirnalda bajo la cabecera y una nevada de unos tres minutos al abrir. Se encienden solos
 * del 1 de diciembre al 6 de enero (Reyes), con la fecha del aparato, y cada
 * persona puede quitarlos (se guarda en su aparato).
 *
 * En <html>: `data-fiestas` = estamos en fechas (enseña el ajuste);
 * `data-navidad` = adornos puestos. Todo lo demás es CSS.
 */
export const CLAVE_NAVIDAD = "sr-navidad";

export function esNavidad(d: Date): boolean {
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
}

/** En el <head>, antes de pintar: mismo criterio que esNavidad. */
export const SCRIPT_NAVIDAD = `(function(){try{var d=new Date(),m=d.getMonth();if(m!==11&&!(m===0&&d.getDate()<=6))return;var h=document.documentElement;h.dataset.fiestas="";var v=null;try{v=localStorage.getItem("${CLAVE_NAVIDAD}")}catch(e){}if(v!=="no")h.dataset.navidad=""}catch(e){}})();`;
