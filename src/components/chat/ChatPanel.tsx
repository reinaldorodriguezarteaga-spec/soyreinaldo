"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

const MAX_CARACTERES = 400;

const SUGERENCIAS = [
  "¿Cómo va el Barça en LaLiga?",
  "¿Cuándo juega el próximo partido el Barça?",
  "¿Qué opinas de Fermín?",
  "¿Quién va primero en la quiniela de los conos?",
];

/** Mini-markdown seguro: **negrita**, [texto](/enlace-interno) y listas «- ».
 * Solo enlaces relativos de la propia web: nada de webs de fuera ni HTML. */
function enLinea(texto: string, clave: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((\/[^)\s]*)\)/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(texto))) {
    if (m.index > ultimo) out.push(texto.slice(ultimo, m.index));
    if (m[1]) out.push(<strong key={`${clave}-b${i++}`}>{m[1]}</strong>);
    else
      out.push(
        <Link key={`${clave}-a${i++}`} href={m[3]} className="chatr__enlace">
          {m[2]}
        </Link>,
      );
    ultimo = re.lastIndex;
  }
  if (ultimo < texto.length) out.push(texto.slice(ultimo));
  return out;
}

function Texto({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  let lista: string[] = [];
  const cerrarLista = (k: number) => {
    if (lista.length) {
      bloques.push(
        <ul key={`l${k}`}>
          {lista.map((l, j) => (
            <li key={j}>{enLinea(l, `l${k}-${j}`)}</li>
          ))}
        </ul>,
      );
      lista = [];
    }
  };
  texto.split("\n").forEach((linea, k) => {
    const item = linea.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    if (item) {
      lista.push(item[1]);
      return;
    }
    cerrarLista(k);
    if (linea.trim()) bloques.push(<p key={`p${k}`}>{enLinea(linea.replace(/^#+\s*/, ""), `p${k}`)}</p>);
  });
  cerrarLista(-1);
  return <>{bloques}</>;
}

const textoDe = (m: UIMessage) =>
  m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

const PENSANDO: Record<string, string> = {
  "tool-clasificacion": "Mirando la clasificación…",
  "tool-partidos": "Mirando el calendario…",
  "tool-plantilla": "Mirando la plantilla…",
  "tool-buscar_analisis": "Buscando en mis análisis…",
  "tool-leer_analisis": "Leyendo mi análisis…",
  "tool-quiniela": "Mirando la quiniela…",
};

function motivoDe(error: Error | undefined): string | null {
  if (!error) return null;
  try {
    return (JSON.parse(error.message) as { motivo?: string }).motivo ?? "error";
  } catch {
    return "error";
  }
}

export default function ChatPanel({
  conSesion,
  onCerrar,
  pagina = false,
}: {
  conSesion: boolean;
  onCerrar?: () => void;
  pagina?: boolean;
}) {
  const pathname = usePathname();
  const transporte = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, status, error, stop, setMessages, clearError } = useChat({
    id: "pregunta-a-reinaldo",
    transport: transporte,
  });
  const [entrada, setEntrada] = useState("");
  const lista = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const ocupado = status === "submitted" || status === "streaming";
  const motivo = motivoDe(error);

  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    if (!pagina) campo.current?.focus();
  }, [pagina]);

  function enviar(texto: string) {
    const t = texto.trim().slice(0, MAX_CARACTERES);
    if (!t || ocupado) return;
    if (error) {
      // La pregunta que falló (sin respuesta) no cuenta como conversación.
      if (messages.at(-1)?.role === "user") setMessages(messages.slice(0, -1));
      clearError();
    }
    void sendMessage({ text: t });
    setEntrada("");
  }

  const ultimo = messages.at(-1);
  const herramientaEnCurso =
    ocupado && ultimo?.role === "assistant"
      ? [...ultimo.parts].reverse().find((p) => p.type.startsWith("tool-"))?.type
      : undefined;
  const sinTextoAun = ocupado && (ultimo?.role !== "assistant" || !textoDe(ultimo).trim());

  return (
    <section className={pagina ? "chatr chatr--pagina" : "chatr"} aria-label="Pregúntale a Reinaldo">
      <header className="chatr__cab">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/branding/avatar.jpg" alt="" className="chatr__avatar" width={36} height={36} />
        <div className="chatr__titulo">
          <strong>Pregúntale a Reinaldo</strong>
          <span>Respuestas automáticas con IA · pueden fallar</span>
        </div>
        {onCerrar && (
          <button type="button" className="chatr__cerrar" onClick={onCerrar} aria-label="Cerrar el chat">
            ×
          </button>
        )}
      </header>

      <div className="chatr__lista" ref={lista} aria-live="polite">
        {messages.length === 0 && (
          <div className="chatr__hola">
            <p>
              ¡Hola! Pregúntame lo que quieras de fútbol: resultados, calendario, clasificaciones, mis análisis o la
              quiniela.
            </p>
            <div className="chatr__sugerencias">
              {SUGERENCIAS.map((s) => (
                <button key={s} type="button" onClick={() => enviar(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => {
          const t = textoDe(m);
          if (!t.trim()) {
            // Respuesta terminada sin texto: mejor decirlo que dejar el hueco.
            const acabada = m.role === "assistant" && (i < messages.length - 1 || !ocupado);
            if (!acabada) return null;
            return (
              <div key={m.id} className="chatr__msg">
                No me ha salido la respuesta. Prueba a preguntármelo de otra forma.
              </div>
            );
          }
          return (
            <div key={m.id} className={m.role === "user" ? "chatr__msg chatr__msg--yo" : "chatr__msg"}>
              {m.role === "user" ? t : <Texto texto={t} />}
            </div>
          );
        })}

        {sinTextoAun && (
          <div className="chatr__msg chatr__msg--pensando">
            {(herramientaEnCurso && PENSANDO[herramientaEnCurso]) || "Pensando…"}
          </div>
        )}

        {motivo === "registro" && (
          <div className="chatr__aviso">
            Ya has hecho tus 3 preguntas de hoy. Entra con tu cuenta (es gratis) y tendrás 30 al día.
            <Link href={`/login?redirect=${encodeURIComponent(pathname || "/pregunta")}`} className="btn btn--accent">
              Entrar o crear cuenta
            </Link>
          </div>
        )}
        {motivo === "limite" && <div className="chatr__aviso">Has llegado a las 30 preguntas de hoy. ¡Mañana más!</div>}
        {motivo === "tope" && (
          <div className="chatr__aviso">El chat ha tenido mucho lío hoy y está descansando. Vuelve mañana.</div>
        )}
        {motivo && !["registro", "limite", "tope"].includes(motivo) && (
          <div className="chatr__aviso">
            {motivo === "larga"
              ? `La pregunta es muy larga: como mucho ${MAX_CARACTERES} caracteres.`
              : "Algo ha fallado. Prueba otra vez en un momento."}
          </div>
        )}
        {!conSesion && messages.length === 0 && (
          <p className="chatr__nota">Sin cuenta, 3 preguntas al día. Con cuenta, 30.</p>
        )}
      </div>

      <form
        className="chatr__form"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(entrada);
        }}
      >
        <textarea
          ref={campo}
          value={entrada}
          onChange={(e) => setEntrada(e.target.value.slice(0, MAX_CARACTERES))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              enviar(entrada);
            }
          }}
          placeholder="Escribe tu pregunta…"
          rows={1}
          maxLength={MAX_CARACTERES}
          aria-label="Tu pregunta"
        />
        {ocupado ? (
          <button type="button" className="chatr__enviar" onClick={() => stop()} aria-label="Parar">
            ■
          </button>
        ) : (
          <button type="submit" className="chatr__enviar" disabled={!entrada.trim()} aria-label="Enviar">
            ➤
          </button>
        )}
      </form>
    </section>
  );
}
