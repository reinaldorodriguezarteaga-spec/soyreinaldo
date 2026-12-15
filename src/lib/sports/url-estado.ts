/**
 * Estado de una vista guardado en la URL sin crear entradas de historial
 * (15-dic, pedido del dueño): al volver desde un partido, la ficha del equipo
 * se abre en la misma pestaña y con lo mismo cargado, y el navegador puede
 * devolver el scroll a donde estaba.
 */
export function urlConParametro(href: string, clave: string, valor: string | null): string {
  const url = new URL(href);
  if (valor == null) url.searchParams.delete(clave);
  else url.searchParams.set(clave, valor);
  return url.pathname + url.search + url.hash;
}

export function guardarEnUrl(clave: string, valor: string | null) {
  if (typeof window === "undefined") return;
  const nueva = urlConParametro(window.location.href, clave, valor);
  // replaceState (no push): cambiar de pestaña no añade pasos al «atrás».
  window.history.replaceState(window.history.state, "", nueva);
}

/** Cuántos finalizados enseñar: múltiplo de 10 entre 10 y el total. */
export function cuantosMostrar(param: string | null, total: number, paso = 10): number {
  const n = Number(param);
  if (!Number.isFinite(n) || n < paso) return Math.min(paso, total);
  return Math.min(Math.ceil(n / paso) * paso, Math.max(total, paso));
}
