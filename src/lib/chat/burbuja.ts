const SIN_BURBUJA = /^\/(adivina|pregunta|admin|pizarra|pizarras|lienzo|login|signup|recuperar|nueva-contrasena)(\/|$)/;

export function ocultarBurbuja(pathname: string) {
  return SIN_BURBUJA.test(pathname);
}
