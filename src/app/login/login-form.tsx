"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { enviarSinBorrar } from "@/lib/enviar-sin-borrar";
import OAuthButton from "@/components/OAuthButton";
import AppleLogin from "@/components/AppleLogin";
import GoogleLoginApp from "@/components/GoogleLoginApp";
import CodeLogin from "./code-login";
import ContextWarning from "./context-warning";
import {
  signInWithMagicLink,
  signInWithPassword,
  type AuthState,
} from "./actions";

const initialState: AuthState = { status: "idle" };

type Tab = "password" | "magic";

export default function LoginForm({
  redirect,
  inApp = false,
  conFacebook = false,
}: {
  redirect: string;
  inApp?: boolean;
  conFacebook?: boolean;
}) {
  const [tab, setTab] = useState<Tab>("password");
  const [pwState, pwAction, pwPending] = useActionState(
    signInWithPassword,
    initialState,
  );
  const [mlState, mlAction, mlPending] = useActionState(
    signInWithMagicLink,
    initialState,
  );

  useEffect(() => {
    if (pwState.status === "error") document.getElementById("login-identifier")?.focus();
  }, [pwState]);
  useEffect(() => {
    if (mlState.status === "error") document.getElementById("login-email")?.focus();
  }, [mlState]);

  const signupHref =
    redirect === "/quiniela"
      ? "/signup"
      : `/signup?redirect=${encodeURIComponent(redirect)}`;

  return (
    <div>
      {!inApp && (
        <>
          <ContextWarning />
          <div className="oauth">
            <OAuthButton provider="google" redirect={redirect} />
            <OAuthButton provider="apple" redirect={redirect} />
            {conFacebook && <OAuthButton provider="facebook" redirect={redirect} />}
          </div>
          <div className="divider">o con tu email</div>
        </>
      )}
      {inApp && <AppleLogin redirect={redirect} />}
      {inApp && <GoogleLoginApp redirect={redirect} />}

      {inApp && tab === "password" && (
        <p className="notice notice--info" style={{ marginBottom: 14, textAlign: "left" }}>
          ¿Te registraste con Google? Dentro de la app entra con{" "}
          <button
            type="button"
            onClick={() => setTab("magic")}
            style={{ color: "var(--accent)", fontWeight: 600, textDecoration: "underline" }}
          >
            Código por email
          </button>{" "}
          usando tu Gmail: te llega un código y listo.
        </p>
      )}

      <div className="tabs" style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={tab === "password" ? "on" : ""}
          onClick={() => setTab("password")}
        >
          Email y contraseña
        </button>
        <button
          type="button"
          className={tab === "magic" ? "on" : ""}
          onClick={() => setTab("magic")}
        >
          {inApp ? "Código por email" : "Enlace mágico"}
        </button>
      </div>

      {tab === "password" ? (
        <form onSubmit={enviarSinBorrar(pwAction)}>
          <input type="hidden" name="redirect" value={redirect} />
          <label className="label" htmlFor="login-identifier">Email o usuario</label>
          <input
            className="field"
            type="text"
            id="login-identifier"
            name="identifier"
            aria-invalid={pwState.status === "error" || undefined}
            aria-describedby={pwState.status === "error" ? "login-error" : undefined}
            required
            autoComplete="username"
            placeholder="tu@email.com  o  reinaldor"
            disabled={pwPending}
          />
          <label className="label" htmlFor="login-password">Contraseña</label>
          <input
            className="field"
            type="password"
            id="login-password"
            name="password"
            aria-invalid={pwState.status === "error" || undefined}
            aria-describedby={pwState.status === "error" ? "login-help login-error" : "login-help"}
            required
            autoComplete="current-password"
            minLength={6}
            disabled={pwPending}
          />
          <p id="login-help" className="auth__olvido">
            Mínimo 6 caracteres.{" "}
            <Link href={`/recuperar${redirect === "/quiniela" ? "" : `?redirect=${encodeURIComponent(redirect)}`}`}>
              ¿Olvidaste tu contraseña?
            </Link>
          </p>
          <button
            type="submit"
            disabled={pwPending}
            className="btn btn--accent w-full justify-center"
          >
            {pwPending ? "Entrando…" : "Iniciar sesión"}
          </button>
          {pwState.status === "error" && pwState.message && (
            <ErrorBox message={pwState.message} />
          )}
        </form>
      ) : inApp ? (
        <CodeLogin redirect={redirect} />
      ) : (
        <form onSubmit={enviarSinBorrar(mlAction)}>
          <input type="hidden" name="redirect" value={redirect} />
          <label className="label" htmlFor="login-email">Email</label>
          <input
            className="field"
            type="email"
            id="login-email"
            name="email"
            aria-invalid={mlState.status === "error" || undefined}
            aria-describedby={mlState.status === "error" ? "login-error" : undefined}
            required
            autoComplete="email"
            placeholder="tu@email.com"
            disabled={mlPending || mlState.status === "success"}
          />
          <button
            type="submit"
            disabled={mlPending || mlState.status === "success"}
            className="btn btn--accent w-full justify-center"
          >
            {mlPending
              ? "Enviando…"
              : mlState.status === "success"
                ? "Email enviado"
                : "Recibir enlace de acceso"}
          </button>
          {mlState.status === "error" && mlState.message && (
            <ErrorBox message={mlState.message} />
          )}
          {mlState.status === "success" && mlState.message && (
            <SuccessBox message={mlState.message} />
          )}
        </form>
      )}

      <p className="auth__foot">
        ¿Aún no tienes cuenta?{" "}
        <Link href={signupHref}>Regístrate gratis</Link>
      </p>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <p
      id="login-error"
      role="alert"
      className="mono"
      style={{
        marginTop: 12,
        padding: "12px 14px",
        borderRadius: "var(--radius)",
        border: "1px solid rgba(255,77,77,0.4)",
        background: "rgba(255,77,77,0.12)",
        color: "#ffb4b4",
        letterSpacing: "0.04em",
        textTransform: "none",
        fontSize: "0.82rem",
      }}
    >
      {message}
    </p>
  );
}

function SuccessBox({ message }: { message: string }) {
  return (
    <p
      style={{
        marginTop: 12,
        padding: "12px 14px",
        borderRadius: "var(--radius)",
        border: "1px solid color-mix(in oklch, var(--accent) 40%, transparent)",
        background: "color-mix(in oklch, var(--accent) 12%, transparent)",
        color: "var(--text)",
        fontSize: "0.88rem",
        lineHeight: 1.5,
      }}
    >
      {message}
      <br />
      <span style={{ color: "var(--text-dim)", fontSize: "0.78rem" }}>
        Si no lo ves, revisa la carpeta de spam.
      </span>
    </p>
  );
}
