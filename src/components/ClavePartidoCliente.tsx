"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { medir } from "@/lib/metricas";

export function TextoClave({ texto }: { texto: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const nodo = ref.current;
    if (!nodo || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entrada]) => {
      if (entrada.intersectionRatio < 0.5) return;
      observer.disconnect();
      medir("clave_leida");
    }, { threshold: 0.5 });
    observer.observe(nodo);
    return () => observer.disconnect();
  }, []);
  return <p ref={ref} className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{texto}</p>;
}

export function EditorClave({ texto, guardar }: {
  texto?: string;
  guardar: (estado: string, datos: FormData) => Promise<string>;
}) {
  const [error, accion, pendiente] = useActionState(guardar, "");
  const [borrador, setBorrador] = useState(texto ?? "");
  const formulario = (
    <form action={accion} className="mt-2 grid gap-2">
      <textarea className="field w-full" name="texto" aria-label="La clave de Reinaldo"
        required rows={4} value={borrador} onChange={e => setBorrador(e.target.value)}
        readOnly={pendiente}
        placeholder="Escribe entre 20 y 600 caracteres" />
      <small className="text-text-dim">{Array.from(borrador.trim()).length} de 600 caracteres · mínimo 20</small>
      {error && <p role="alert">{error}</p>}
      <button className="btn btn--accent justify-self-start" disabled={pendiente}>
        {pendiente ? "Guardando…" : texto ? "Guardar cambios" : "Publicar clave"}
      </button>
    </form>
  );
  return texto ? <details className="mt-2"><summary className="cursor-pointer">Editar</summary>{formulario}</details> : formulario;
}
