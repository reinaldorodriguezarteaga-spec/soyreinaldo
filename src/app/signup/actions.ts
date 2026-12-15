"use server";

import { destinoAcceso } from "@/lib/destino-acceso";
import { createClient } from "@/lib/supabase/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export type SignupState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** El campo que falla, para marcarlo y llevar el cursor ahí. */
  field?: "email" | "display_name" | "username" | "phone_number" | "password" | "confirm";
};

async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const headerList = await headers();
  const proto = headerList.get("x-forwarded-proto") ?? "https";
  const host = headerList.get("host");
  return `${proto}://${host}`;
}

const USERNAME_RE = /^[a-z0-9._-]{3,15}$/;
const PHONE_RE = /^\+[1-9][0-9]{7,14}$/;

export async function signUp(
  _prev: SignupState,
  formData: FormData,
): Promise<SignupState> {
  const email = (formData.get("email") as string | null)?.trim().toLowerCase();
  const displayName = (formData.get("display_name") as string | null)?.trim();
  const usernameRaw = (formData.get("username") as string | null)?.trim() ?? "";
  const username = usernameRaw.toLowerCase();
  const phoneRaw =
    (formData.get("phone_number") as string | null)?.replace(/\s+/g, "") ?? "";
  const password = (formData.get("password") as string | null) ?? "";
  const confirm = (formData.get("confirm") as string | null) ?? "";
  const redirectTarget = destinoAcceso(formData.get("redirect"));

  if (!email || !email.includes("@")) {
    return { status: "error", field: "email", message: "Introduce un email válido." };
  }
  if (!displayName || displayName.length < 2) {
    return {
      status: "error",
      field: "display_name",
      message: "Tu nombre debe tener al menos 2 caracteres.",
    };
  }
  if (!username || !USERNAME_RE.test(username)) {
    return {
      status: "error",
      field: "username",
      message:
        "Username inválido. Usa 3-15 caracteres, solo letras, números, guión, punto o barra baja.",
    };
  }
  if (phoneRaw && !PHONE_RE.test(phoneRaw)) {
    return {
      status: "error",
      field: "phone_number",
      message: "Teléfono inválido. Usa el formato internacional, p. ej. +34666123456.",
    };
  }
  if (password.length < 6) {
    return {
      status: "error",
      field: "password",
      message: "La contraseña debe tener al menos 6 caracteres.",
    };
  }
  if (password !== confirm) {
    return { status: "error", field: "confirm", message: "Las contraseñas no coinciden." };
  }

  // Comprobar antes de llamar a signUp si el username ya existe
  const supabase = await createClient();
  const { data: takenRow } = await supabase
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();
  if (takenRow) {
    return {
      status: "error",
      field: "username",
      message: `El usuario "${username}" ya está cogido. Prueba otro.`,
    };
  }

  const origin = await siteOrigin();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?redirect=${encodeURIComponent(
        redirectTarget,
      )}`,
      data: {
        display_name: displayName,
        username,
        phone_number: phoneRaw || null,
      },
    },
  });

  if (error) {
    return { status: "error", message: error.message };
  }

  // Protección anti-enumeración de Supabase: si el email YA tiene cuenta,
  // signUp NO devuelve error ni envía email de confirmación — devuelve un
  // `user` con `identities` vacío. Sin esto le diríamos "te enviamos un email"
  // y el usuario espera un correo que nunca llega (caso típico: ya se registró
  // con Google). Lo detectamos y le mandamos a iniciar sesión.
  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return {
      status: "error",
      field: "email",
      message:
        "Ya existe una cuenta con este email. Inicia sesión más abajo — si te registraste con Google, entra con el botón de Google.",
    };
  }

  // If Supabase has email confirmations on, the session is null; user must
  // click the link in the email. Otherwise we can already have a session.
  if (data.session) {
    revalidatePath("/", "layout");
    redirect(redirectTarget);
  }

  return {
    status: "success",
    message: `Te hemos enviado un email a ${email} para confirmar la cuenta. Pulsa el enlace y ya estarás dentro.`,
  };
}
