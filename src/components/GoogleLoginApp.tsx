"use client";

import { useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { appNativaAndroid } from "@/lib/app-nativa";

/**
 * «Continuar con Google» dentro de la app de Android (1.4, 3-dic-2026). Google
 * no deja iniciar sesión dentro de un webview, así que lo hace la app con el
 * selector de cuentas nativo (AppNativa.entrarConGoogle, Credential Manager) y
 * aquí Supabase abre la sesión con el idToken (`signInWithIdToken`). En el
 * navegador, en el iPhone (ahí está Apple) y en apps de Android anteriores a
 * la 1.4 no aparece.
 */
const sinSuscripcion = () => () => {};

async function sha256(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function GoogleLoginApp({ redirect }: { redirect: string }) {
  const disponible = useSyncExternalStore(
    sinSuscripcion,
    () => typeof appNativaAndroid()?.entrarConGoogle === "function",
    () => false,
  );
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!disponible) return null;

  const entrar = async () => {
    const plugin = appNativaAndroid();
    if (!plugin?.entrarConGoogle) return;
    setCargando(true);
    setError(null);
    try {
      // Google firma el nonce hasheado; Supabase recibe el original y lo comprueba.
      const nonce = crypto.randomUUID();
      const r = await plugin.entrarConGoogle({ nonce: await sha256(nonce) });
      if (r.cancelado || !r.idToken) {
        setCargando(false);
        return;
      }
      const { error: e } = await createClient().auth.signInWithIdToken({
        provider: "google",
        token: r.idToken,
        nonce,
      });
      if (e) throw e;
      window.location.assign(redirect);
    } catch {
      setError("No se pudo entrar con Google. Inténtalo otra vez.");
      setCargando(false);
    }
  };

  return (
    <>
      <div className="oauth">
        <button type="button" className="btn-google-app" onClick={entrar} disabled={cargando}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            <path fill="#EA4335" d="M12 10.2v3.92h5.45c-.24 1.41-1.7 4.14-5.45 4.14-3.28 0-5.96-2.72-5.96-6.07S8.72 6.12 12 6.12c1.87 0 3.12.8 3.84 1.48l2.62-2.52C16.84 3.59 14.66 2.7 12 2.7 6.94 2.7 2.86 6.78 2.86 11.84S6.94 21 12 21c5.84 0 9.7-4.1 9.7-9.88 0-.66-.07-1.16-.16-1.66H12z" />
            <path fill="#4285F4" d="M21.7 12.23c0-.66-.07-1.16-.16-1.66H12v3.92h5.45c-.22 1.27-1.42 3.72-5.45 3.72v.01l3.55 2.75c2.27-2.1 3.6-5.18 3.6-8.74z" />
            <path fill="#FBBC05" d="M5.1 14.27a5.92 5.92 0 010-3.78L1.88 8.13A8.95 8.95 0 001 12c0 1.45.35 2.81.96 4.02l3.14-1.75z" />
            <path fill="#34A853" d="M12 21c2.43 0 4.47-.8 5.96-2.18l-3.55-2.75c-.97.66-2.27 1.13-2.41 1.13-3.16 0-5.85-2.13-6.9-5.06l-3.22 2.5C3.43 18.18 7.39 21 12 21z" />
          </svg>
          {cargando ? "Entrando…" : "Continuar con Google"}
        </button>
        {error && (
          <p role="alert" style={{ color: "var(--mal)", fontSize: "0.85rem", margin: 0 }}>
            {error}
          </p>
        )}
      </div>
      <div className="divider">o con tu email</div>
    </>
  );
}
