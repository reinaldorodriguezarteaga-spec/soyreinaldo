export function estadoDia(cargado: boolean, error: boolean, gruposVisibles: number) {
  if (!cargado) return error ? "error" : "cargando";
  return gruposVisibles > 0 ? "datos" : "vacio";
}
