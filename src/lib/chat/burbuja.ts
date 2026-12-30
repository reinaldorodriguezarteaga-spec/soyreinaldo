export function ocultarCapasFijas(pathname: string) {
  return /^\/(login|signup|recuperar|nueva-contrasena|auth\/reenviar|asesorias|contacto)(\/|$)/.test(pathname);
}

const SIN_BURBUJA = /^\/(adivina|pregunta|admin|pizarra|pizarras|lienzo|mosaico)(\/|$)/;

export function ocultarBurbuja(pathname: string) {
  return ocultarCapasFijas(pathname) || SIN_BURBUJA.test(pathname);
}
