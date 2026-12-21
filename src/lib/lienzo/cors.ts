import { NextResponse } from "next/server";

/** Lienzo es una app Capacitor: sus peticiones salen de capacitor://localhost
 * (iPhone) o https://localhost (Android). Solo esos orígenes (y localhost con
 * puerto, para probar en el ordenador) pueden llamar a /api/lienzo/*. */
const ORIGEN_RE = /^(?:capacitor|https?):\/\/localhost(?::\d+)?$/;

export function cabecerasCors(request: Request): Record<string, string> {
  const origen = request.headers.get("origin") ?? "";
  if (!ORIGEN_RE.test(origen)) return {};
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function respuesta(request: Request, cuerpo: unknown, status = 200) {
  return NextResponse.json(cuerpo, { status, headers: cabecerasCors(request) });
}

export function preflight(request: Request) {
  return new NextResponse(null, { status: 204, headers: cabecerasCors(request) });
}

/** Freno de abuso en memoria (por instancia, best-effort como el del
 * middleware): que nadie use el envío de códigos para bombardear un buzón. */
const golpes = new Map<string, number[]>();
export function demasiados(clave: string, max: number, ventanaMs: number) {
  const ahora = Date.now();
  const lista = (golpes.get(clave) ?? []).filter((t) => ahora - t < ventanaMs);
  if (lista.length >= max) {
    golpes.set(clave, lista);
    return true;
  }
  lista.push(ahora);
  golpes.set(clave, lista);
  if (golpes.size > 5000) golpes.clear();
  return false;
}
