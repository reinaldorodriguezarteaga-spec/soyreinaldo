const parametros: Record<string, string[]> = {
  "/pizarra": ["local", "visitante", "p", "partido"],
  "/pizarra/comunidad": ["orden"],
  "/juegos/ligas": ["c"],
  "/admin/analisis": ["editar"],
  "/admin/reportes": ["ver"],
  "/adivina": ["todas"],
  "/adivina/partidos": ["liga", "j"],
  "/adivina/ranking": ["liga", "j", "vista"],
  "/adivina/chat": ["liga"],
  "/adivina/reglas": ["liga"],
  "/adivina/selecciones": ["liga"],
  "/adivina-champions": ["j", "vista"],
};

export function destinoAcceso(valor: unknown): string {
  const defecto = "/quiniela";
  if (typeof valor !== "string" || !valor.startsWith("/")) return defecto;
  try {
    const ruta = decodeURIComponent(valor.split(/[?#]/)[0]);
    if (ruta.includes("//") || /[\\:]/.test(ruta) || /\p{Cc}/u.test(ruta)) return defecto;
    const url = new URL(valor, "https://local.invalid");
    if (url.pathname.includes("//") || url.origin !== "https://local.invalid") return defecto;
    const vista = new URLSearchParams();
    const propias = /^\/reto\/[^/]+$/.test(url.pathname) ? ["liga"]
      : /^\/juegos\/ligas\/[^/]+$/.test(url.pathname) ? ["v"] : parametros[url.pathname];
    for (const clave of propias ?? []) {
      const dato = url.searchParams.get(clave);
      if (dato) vista.set(clave, dato);
    }
    return url.pathname + (vista.size ? "?" + vista : "");
  } catch {
    return defecto;
  }
}

// Supabase también entrega el callback absoluto en los correos de alta.
export function destinoConfirmacion(next: string | null, origin: string) {
  if (!next) return destinoAcceso(null);
  try {
    const url = new URL(next, origin);
    if (url.origin !== origin) return destinoAcceso(null);
    const destino = destinoAcceso(url.searchParams.get("redirect"));
    if (url.pathname === "/auth/callback") return destino;
    if (url.pathname === "/nueva-contrasena") return "/nueva-contrasena?redirect=" + encodeURIComponent(destino);
    return destinoAcceso(next);
  } catch {
    return destinoAcceso(null);
  }
}
