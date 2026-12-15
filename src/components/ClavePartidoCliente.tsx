"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { medir } from "@/lib/metricas";

export function TextoClave({ texto }: { texto: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [cortado, setCortado] = useState(false);
  useEffect(() => {
    const nodo = ref.current;
    if (!nodo) return;
    const medirCorte = () => setCortado(nodo.scrollHeight > nodo.clientHeight + 1);
    medirCorte();
    const ro = new ResizeObserver(medirCorte);
    ro.observe(nodo);
    if (!("IntersectionObserver" in window)) return () => ro.disconnect();
    const observer = new IntersectionObserver(([entrada]) => {
      if (entrada.intersectionRatio < 0.5) return;
      observer.disconnect();
      medir("clave_leida");
    }, { threshold: 0.5 });
    observer.observe(nodo);
    return () => { observer.disconnect(); ro.disconnect(); };
  }, []);
  return <>
    <p ref={ref} className={`clave__texto${abierto ? "" : " clave__texto--corto"}`}>{texto}</p>
    {(cortado || abierto) && (
      <button type="button" className="clave__mas" aria-expanded={abierto} onClick={() => setAbierto(a => !a)}>
        {abierto ? "Leer menos" : "Leer más"}
      </button>
    )}
  </>;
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
  return texto ? <details className="clave__editar"><summary>Editar</summary>{formulario}</details> : formulario;
}
