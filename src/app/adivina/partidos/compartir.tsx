"use client";
import { medir } from "@/lib/metricas";

import { Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export default function CompartirJornada({ jornada, ligaId, disabled }: {
  jornada: number;
  ligaId?: string;
  disabled: boolean;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [formato, setFormato] = useState<"historia" | "post">("historia");
  const [abierto, setAbierto] = useState(false);
  const [imagen, setImagen] = useState<{ archivo: File; url: string; nativo: boolean }>();
  const [error, setError] = useState("");
  const texto = `Mis marcadores de la J${jornada} 👉 ¿le ganas a Reinaldo? soyreinaldo.com/adivina`;

  useEffect(() => {
    if (!abierto) return;
    const controller = new AbortController();
    const q = new URLSearchParams({ j: String(jornada), formato });
    if (ligaId) q.set("liga", ligaId);
    let url: string | undefined;
    async function preparar() {
      const res = await fetch(`/adivina/partidos/imagen?${q}`, { cache: "no-store", signal: controller.signal });
      if (!res.ok || !res.headers.get("content-type")?.startsWith("image/png")) {
        throw new Error(res.status === 401 ? "Vuelve a iniciar sesión." : "No se pudo preparar la imagen.");
      }
      const blob = await res.blob();
      if (controller.signal.aborted) return;
      const archivo = new File([blob], `mi-jornada-${jornada}-${formato}.png`, { type: "image/png" });
      url = URL.createObjectURL(blob);
      setImagen({ archivo, url, nativo: !!navigator.canShare?.({ files: [archivo], text: texto }) });
    }
    preparar().catch(e => {
      if (!controller.signal.aborted) setError(e instanceof TypeError ? "Revisa tu conexión." : e.message);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [abierto, formato, jornada, ligaId, texto]);

  return (
    <>
      <button type="button" className="btn btn--accent disabled:opacity-50" disabled={disabled}
        onClick={() => { setAbierto(true); dialogo.current?.showModal(); }}>
        <Share2 size={17} aria-hidden /> Compartir mi jornada
      </button>
      <dialog ref={dialogo} aria-label="Compartir mi jornada"
        className="m-auto w-96 rounded-lg bg-surface p-5 text-text backdrop:bg-bg/80"
        onClose={() => { setAbierto(false); setImagen(undefined); setError(""); }}>
        <div className="flex items-center gap-2">
          {(["historia", "post"] as const).map(f => (
            <button type="button" key={f} aria-pressed={f === formato}
              className={`chip-pill${f === formato ? " on" : ""}`}
              onClick={() => {
                if (f === formato) return;
                setImagen(undefined);
                setError("");
                setFormato(f);
              }}>{f === "historia" ? "Historia" : "Post"}</button>
          ))}
          <button type="button" className="ml-auto text-sm" onClick={() => dialogo.current?.close()}>Cerrar</button>
        </div>
        <div className="my-4 grid h-[48dvh] place-items-center">
          {imagen ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="max-h-[48dvh] max-w-full" src={imagen.url} alt={`Mis marcadores guardados de la jornada ${jornada}`} />
          ) : <p role="status">{error || "Preparando tus marcadores guardados…"}</p>}
        </div>
        <p className="mb-3 text-sm text-text-dim select-all">{texto}</p>
        {imagen && (
          <div className="flex justify-center gap-2">
            {imagen.nativo && (
              <button type="button" className="btn btn--accent" onClick={async () => {
                try {
                  await navigator.share({ files: [imagen.archivo], text: texto });
                  medir("compartir_jornada");
                } catch (e) {
                  if (!(e instanceof Error && e.name === "AbortError")) setError("Descarga la imagen para compartirla.");
                }
              }}>Compartir</button>
            )}
            <a className="btn btn--ghost" onClick={() => medir("compartir_jornada")} download={imagen.archivo.name} href={imagen.url}>Descargar</a>
          </div>
        )}
        {imagen && error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
