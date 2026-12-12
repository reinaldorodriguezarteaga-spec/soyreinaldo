import { createHash } from "node:crypto";
import { after } from "next/server";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { createClient as crearClienteServicio } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  LIMITE_CON_SESION,
  LIMITE_SIN_SESION,
  MAX_CARACTERES,
  MAX_HISTORIAL,
  MAX_PASOS,
  MAX_TOKENS_SALIDA,
  MODELO_CHAT,
  TOPE_DIARIO_DOLARES,
  costeDolares,
} from "@/lib/chat/config";
import { crearHerramientas } from "@/lib/chat/herramientas";
import { instruccionesChat } from "@/lib/chat/sistema";
import { limpiarHistorial } from "@/lib/chat/historial";

/**
 * POST /api/chat — «Pregúntale a Reinaldo» (Nemotron 3 Ultra por Vercel AI
 * Gateway). Cada pregunta: filtro de robots → límite por persona y tope de
 * gasto del día (en Postgres, atómico) → respuesta en streaming → apuntar
 * coste y pregunta (anónima).
 */
export const maxDuration = 60;

/** Librerías HTTP y robots: nada de eso pregunta de verdad. */
const NO_NAVEGADOR =
  /bot|crawl|spider|scrap|python|aiohttp|httpx|requests|curl|wget|libwww|okhttp|go-http|node-fetch|axios|headless|phantom|puppeteer|playwright|selenium/i;

function servicio() {
  return crearClienteServicio(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

const hostDe = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
};

const respuesta = (status: number, motivo: string) =>
  Response.json({ motivo }, { status });

export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  const origen = req.headers.get("origin");
  // Solo desde la propia web (la app nativa la carga tal cual, mismo
  // origen). Otro origen sería otra web usando nuestro chat a nuestra costa.
  const host = req.headers.get("host");
  const otroOrigen = origen != null && (!host || hostDe(origen) !== host);
  if (!ua || NO_NAVEGADOR.test(ua) || otroOrigen) {
    return respuesta(403, "prohibido");
  }

  let mensajes: UIMessage[];
  try {
    const cuerpo = (await req.json()) as { messages?: UIMessage[] };
    mensajes = limpiarHistorial(cuerpo.messages ?? [], MAX_HISTORIAL);
  } catch {
    return respuesta(400, "invalido");
  }
  const ultimo = mensajes.at(-1);
  const pregunta = ultimo?.role === "user"
    ? ultimo.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim()
    : "";
  if (!pregunta) return respuesta(400, "invalido");
  if (pregunta.length > MAX_CARACTERES) return respuesta(400, "larga");

  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconocida";
  const quien = user
    ? `u:${user.id}`
    : `ip:${createHash("sha256").update(`${process.env.CHAT_SAL ?? "soyreinaldo-chat"}:${ip}`).digest("hex").slice(0, 32)}`;

  const sb = servicio();
  const { data: reserva, error } = await sb.rpc("chat_reservar", {
    p_quien: quien,
    p_limite: user ? LIMITE_CON_SESION : LIMITE_SIN_SESION,
    p_tope: TOPE_DIARIO_DOLARES,
  });
  if (error) {
    console.error("[chat] reservar:", error.message);
    return respuesta(503, "caido");
  }
  if (reserva === "tope") return respuesta(429, "tope");
  if (reserva === "limite") return respuesta(429, user ? "limite" : "registro");

  const usadas: string[] = [];
  let apuntado: (dolares: number) => void = () => {};
  const coste = new Promise<number>((r) => (apuntado = r));
  // Se apunta cuando ya se ha enviado la respuesta, sin hacer esperar a nadie.
  after(async () => {
    const dolares = await Promise.race([
      coste,
      new Promise<number>((r) => setTimeout(() => r(0.01), 45_000)),
    ]);
    const { error: e } = await sb.rpc("chat_apuntar", {
      p_texto: pregunta,
      p_con_sesion: !!user,
      p_herramientas: usadas,
      p_dolares: dolares,
    });
    if (e) console.error("[chat] apuntar:", e.message);
  });

  const resultado = streamText({
    model: MODELO_CHAT,
    system: instruccionesChat(),
    messages: await convertToModelMessages(mensajes),
    tools: crearHerramientas((n) => usadas.push(n)),
    stopWhen: isStepCount(MAX_PASOS),
    // El último paso es para responder: sin herramientas. Si no, el modelo
    // podía gastar los 5 pasos buscando y leyendo y el usuario no veía nada
    // (pasó el 12-dic con «¿qué opinas de la defensa del Barça?»).
    prepareStep: ({ stepNumber }) =>
      stepNumber >= MAX_PASOS - 1 ? { toolChoice: "none", activeTools: [] } : {},
    maxOutputTokens: MAX_TOKENS_SALIDA,
    temperature: 0.4,
    abortSignal: req.signal,
    onEnd({ usage }) {
      apuntado(costeDolares(usage.inputTokens ?? 0, usage.outputTokens ?? 0));
    },
    onAbort({ steps }) {
      // Cerró la burbuja a mitad: se cobra lo que ya se generó (y algo más
      // por el paso que quedó cortado).
      const ent = steps.reduce((s, p) => s + (p.usage.inputTokens ?? 0), 0);
      const sal = steps.reduce((s, p) => s + (p.usage.outputTokens ?? 0), 0);
      apuntado(costeDolares(ent, sal) + 0.002);
    },
    onError({ error: e }) {
      console.error("[chat] modelo:", e instanceof Error ? e.message : e);
      // Si falla a medias también se cobró algo: estimación por lo alto.
      apuntado(0.005);
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: resultado.stream }),
  });
}
