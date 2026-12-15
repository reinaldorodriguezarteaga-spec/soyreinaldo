"use client";
import { medir } from "@/lib/metricas";

import { useState } from "react";

export default function ParaHistorias({ url }: { url: string }) {
  const [ocupado, setOcupado] = useState(false);
  const imagen = new URL(url).pathname + "/historia";

  async function compartir() {
    setOcupado(true);
    try {
      if (navigator.canShare && navigator.share) {
        const respuesta = await fetch(imagen);
        if (!respuesta.ok || !respuesta.headers.get("content-type")?.startsWith("image/png")) {
          throw new Error("Imagen no disponible");
        }
        const files = [new File([await respuesta.blob()], "soyreinaldo.png", { type: "image/png" })];
        if (navigator.canShare({ files })) {
          await navigator.share({ files });
          medir("compartir_historia");
          return;
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    } finally {
      setOcupado(false);
    }
    medir("compartir_historia");
    window.location.assign(imagen);
  }

  return (
    <button type="button" className="btn" disabled={ocupado} onClick={compartir}>
      {ocupado ? "Preparando imagen…" : "Para historias"}
    </button>
  );
}
