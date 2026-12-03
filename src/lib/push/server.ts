import "server-only";
import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { enviarApns, type DispositivoApns } from "./apns";
import { enviarFcm } from "./fcm";

/**
 * Envío de avisos de gol: a los navegadores (Web Push) y, desde la app 1.1,
 * a los iPhones (APNs, lib/push/apns.ts). Los dos canales van por separado:
 * si falta la clave de uno, el otro sigue saliendo.
 *
 * Las claves VAPID viven en el Vault de Supabase (migración 046), no en
 * variables de entorno: así la privada nunca pasa por un panel ni por el
 * portapapeles de nadie.
 */

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  /** Mismo tag = el aviso se sustituye en vez de apilarse. */
  tag?: string;
};

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

let configurado = false;
async function configurar(): Promise<boolean> {
  if (configurado) return true;
  const supabase = admin();
  if (!supabase) return false;
  const { data } = await supabase.rpc("push_vapid_keys");
  const claves = (data as { public_key: string; private_key: string }[] | null)?.[0];
  if (!claves?.public_key || !claves?.private_key) return false;
  webpush.setVapidDetails(
    "mailto:hola@soyreinaldo.com",
    claves.public_key,
    claves.private_key,
  );
  configurado = true;
  return true;
}

type Destino = { endpoint: string; p256dh: string; auth: string };

/** Envía a una lista de suscripciones; borra las muertas (404/410: el
 * navegador se desinstaló o el usuario revocó el permiso). */
async function enviar(
  supabase: NonNullable<ReturnType<typeof admin>>,
  destinos: Destino[],
  payload: PushPayload,
  ttl: number,
): Promise<number> {
  if (destinos.length === 0) return 0;
  const cuerpo = JSON.stringify(payload);
  let enviados = 0;
  const muertas: string[] = [];

  await Promise.all(
    destinos.map(async (d) => {
      try {
        await webpush.sendNotification(
          { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
          cuerpo,
          { TTL: ttl },
        );
        enviados++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) muertas.push(d.endpoint);
      }
    }),
  );

  if (muertas.length > 0) {
    await supabase.from("push_subscriptions").delete().in("endpoint", muertas);
  }
  return enviados;
}

/** Qué pasa en el partido. Cada favorito elige cuáles quiere (migración 110):
 * 'todo' recibe los tres; 'final', solo el resultado; 'nada', ninguno. */
export type EventoAviso = "gol" | "inicio" | "final";

/**
 * Avisa a quien tenga ese equipo en favoritos y quiera ese tipo de aviso.
 * Devuelve cuántos avisos salieron.
 */
export async function notificarEquipo(
  teamIds: number | number[],
  payload: PushPayload,
  evento: EventoAviso,
): Promise<number> {
  const supabase = admin();
  if (!supabase) return 0;
  const ids = Array.isArray(teamIds) ? teamIds : [teamIds];
  let total = 0;

  // Web Push. Varios equipos (los dos de un partido): cada dispositivo una
  // sola vez, aunque tenga a los dos en favoritos.
  if (await configurar()) {
    const porEndpoint = new Map<string, Destino>();
    for (const id of ids) {
      const { data } = await supabase.rpc("push_targets_for_team", {
        p_team_id: String(id),
        p_evento: evento,
      });
      for (const d of (data ?? []) as Destino[]) porEndpoint.set(d.endpoint, d);
    }
    // 15 min: un gol de hace media hora ya no es noticia.
    total += await enviar(supabase, [...porEndpoint.values()], payload, 900);
  }

  // iPhones (app 1.1).
  const porToken = new Map<string, DispositivoApns>();
  for (const id of ids) {
    const { data } = await supabase.rpc("apns_targets_for_team", { p_team_id: String(id), p_evento: evento });
    for (const d of (data ?? []) as DispositivoApns[]) porToken.set(d.token, d);
  }
  total += await enviarApns(supabase, [...porToken.values()], payload, 900);

  // Android (app Android 1.1, por FCM).
  const android = new Set<string>();
  for (const id of ids) {
    const { data } = await supabase.rpc("fcm_targets_for_team", { p_team_id: String(id), p_evento: evento });
    for (const d of (data ?? []) as { token: string }[]) android.add(d.token);
  }
  total += await enviarFcm(supabase, [...android], payload, 900);
  return total;
}

/**
 * Tipos de aviso que cada usuario puede apagar (migración 121, «avisos a la
 * carta»). Los textos de la pantalla viven en lib/push/tipos.ts.
 */
export type TipoAviso =
  | EventoAviso
  | "dia_partido"
  | "recordatorios"
  | "resumen"
  | "racha"
  | "menciones"
  | "directo";

type OpcionesAviso = { ttl?: number; tipo?: TipoAviso };

/**
 * Avisa a TODOS los dispositivos de un usuario (recordatorios, menciones…).
 * Con `tipo`, solo si no lo ha apagado en sus avisos a la carta. El tercer
 * argumento admite aún un número (el TTL), como antes.
 */
export async function notificarUsuario(
  userId: string,
  payload: PushPayload,
  opciones: number | OpcionesAviso = {},
): Promise<number> {
  const { ttl = 6 * 3600, tipo } = typeof opciones === "number" ? { ttl: opciones } : opciones;
  const supabase = admin();
  if (!supabase) return 0;
  if (tipo) {
    const { data: quiere } = await supabase.rpc("usuario_quiere_aviso", { p_user: userId, p_tipo: tipo });
    if (quiere === false) return 0;
  }
  let total = 0;
  if (await configurar()) {
    const { data } = await supabase
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", userId);
    total += await enviar(supabase, (data ?? []) as Destino[], payload, ttl);
  }
  const { data: moviles } = await supabase
    .from("push_dispositivos")
    .select("token, entorno, plataforma")
    .eq("user_id", userId)
    .returns<(DispositivoApns & { plataforma: "ios" | "android" })[]>();
  const lista = moviles ?? [];
  total += await enviarApns(supabase, lista.filter((m) => m.plataforma === "ios"), payload, ttl);
  total += await enviarFcm(
    supabase,
    lista.filter((m) => m.plataforma === "android").map((m) => m.token),
    payload,
    ttl,
  );
  return total;
}

/**
 * Avisa a TODOS los que tienen avisos activados (web, iPhone y Android) y no
 * han apagado este tipo. Hoy solo para el directo de Reinaldo: uno por directo.
 */
export async function notificarATodos(payload: PushPayload, tipo: TipoAviso, ttl = 3600): Promise<number> {
  const supabase = admin();
  if (!supabase) return 0;
  const { data: prefs } = await supabase
    .from("avisos_preferencias")
    .select("user_id")
    .contains("apagados", [tipo]);
  const fuera = new Set((prefs ?? []).map((p) => p.user_id as string));
  let total = 0;
  if (await configurar()) {
    const { data } = await supabase.from("push_subscriptions").select("endpoint, p256dh, auth, user_id");
    const destinos = ((data ?? []) as (Destino & { user_id: string | null })[]).filter(
      (d) => !d.user_id || !fuera.has(d.user_id),
    );
    total += await enviar(supabase, destinos, payload, ttl);
  }
  const { data: moviles } = await supabase
    .from("push_dispositivos")
    .select("token, entorno, plataforma, user_id")
    .returns<(DispositivoApns & { plataforma: "ios" | "android"; user_id: string })[]>();
  const lista = (moviles ?? []).filter((m) => !fuera.has(m.user_id));
  total += await enviarApns(supabase, lista.filter((m) => m.plataforma === "ios"), payload, ttl);
  total += await enviarFcm(
    supabase,
    lista.filter((m) => m.plataforma === "android").map((m) => m.token),
    payload,
    ttl,
  );
  return total;
}
