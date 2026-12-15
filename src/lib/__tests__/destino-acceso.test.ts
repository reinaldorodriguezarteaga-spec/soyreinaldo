import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { updateSession } from "../supabase/middleware";
import { destinoAcceso, destinoConfirmacion } from "../destino-acceso";
import { GET as confirmar } from "@/app/auth/confirm/route";
import { GET as callback } from "@/app/auth/callback/route";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: null }) } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ auth: { verifyOtp: async () => ({}), exchangeCodeForSession: async () => ({}) } }),
}));

const origen = "https://example.org";
const destino = "/adivina/partidos?liga=segunda&j=16";
it.each(["//otro", "https://otro", "javascript:alert(1)", "/\\otro", "/%2fhost", "/%5chost", "/a/..//otro", "/%09/otro", "/a:b", ["//otro"]])(
  "rechaza destinos ambiguos %s", valor => expect(destinoAcceso(valor)).toBe("/quiniela"),
);
it("conserva solo los parámetros propios de cada vista", () => {
  expect(destinoAcceso(destino + "&code=secreto&vista=x&redirect=//otro")).toBe(destino);
  expect(destinoAcceso("/adivina/ranking?vista=jornada&j=16&liga=b")).toBe("/adivina/ranking?liga=b&j=16&vista=jornada");
  expect(destinoAcceso("/unirse/ABC?email=x")).toBe("/unirse/ABC");
});
it("vuelve a la segunda liga por OAuth y confirmación de alta sin cookie", async () => {
  const url = origen + "/auth/callback?redirect=" + encodeURIComponent(destino);
  expect(destinoConfirmacion(url, origen)).toBe(destino);
  expect((await callback(new Request(url + "&code=ok"))).headers.get("location")).toBe(origen + destino);
  const alta = origen + "/auth/confirm?token_hash=ok&type=signup&next=" + encodeURIComponent(url);
  expect((await confirmar(new Request(alta))).headers.get("location")).toBe(origen + destino);
});
it("el enlace de recuperación pasa por nueva contraseña y mantiene la vuelta", async () => {
  const nueva = "/nueva-contrasena?redirect=" + encodeURIComponent(destino);
  const url = origen + "/auth/confirm?token_hash=ok&type=recovery&next=" + encodeURIComponent(nueva);
  expect((await confirmar(new Request(url))).headers.get("location")).toBe(origen + nueva);
});

it("el middleware lleva liga y jornada dentro de un único redirect al caducar la sesión", async () => {
  const respuesta = await updateSession(new NextRequest(origen + destino + "&token=privado"));
  const vuelta = new URL(respuesta.headers.get("location")!);
  expect(vuelta.pathname).toBe("/login");
  expect([...vuelta.searchParams]).toEqual([["redirect", destino]]);
});
