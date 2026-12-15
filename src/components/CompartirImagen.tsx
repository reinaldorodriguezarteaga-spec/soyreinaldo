"use client";
import { medir } from "@/lib/metricas";
import { Camera, Smartphone } from "lucide-react";

import { useState } from "react";
import BotonCompartir from "@/components/BotonCompartir";
import { guardarEnGaleria } from "@/lib/app-galeria";

/**
 * Compartir una IMAGEN, no solo el enlace (18-oct, pedido del dueño: que la
 * gente suba la foto de Messi vs Cristiano a sus redes). En el móvil abre la
 * hoja del sistema con la foto adjunta (Instagram, WhatsApp, X...). Donde no
 * se puede compartir un archivo (casi todo el escritorio), la descarga, y al
 * lado queda el botón de siempre para el enlace.
 *
 * 3-dic-2026 (app 1.4): con `historia`, un segundo botón saca la misma imagen
 * en vertical para stories (la ruta de la imagen acepta `?formato=historia`).
 */
export default function CompartirImagen({
  evento,
  imagen,
  nombreArchivo,
  url,
  texto,
  soloBoton = false,
  historia = false,
}: {
  /** Ruta de la imagen en esta web. */
  imagen: string;
  evento?: "compartir_partido";
  nombreArchivo: string;
  /** URL absoluta de la página. */
  url: string;
  texto: string;
  /** Solo el botón de la imagen, con el estilo pequeño de las fichas (el
   * de compartir enlace ya está al lado). */
  soloBoton?: boolean;
  /** La ruta de la imagen admite `?formato=historia` (lib/og-formato.ts). */
  historia?: boolean;
}) {
  const [cargando, setCargando] = useState<"post" | "historia" | null>(null);
  const imagenHistoria = `${imagen}${imagen.includes("?") ? "&" : "?"}formato=historia`;
  const nombreHistoria = nombreArchivo.replace(/(\.png)?$/i, "-story.png");

  const compartir = async (cual: "post" | "historia") => {
    const registrar = () => {
      if (cual === "historia") medir("compartir_historia");
      else if (evento) medir(evento);
    };
    const ruta = cual === "historia" ? imagenHistoria : imagen;
    const nombre = cual === "historia" ? nombreHistoria : nombreArchivo;
    setCargando(cual);
    try {
      const blob = await fetch(ruta).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.blob();
      });
      if (await guardarEnGaleria(blob, nombre)) {
        registrar();
        alert(cual === "historia" ? "Imagen guardada en tu galería ✓ Ya puedes subirla a tu story." : "Imagen guardada en tu galería ✓");
        return;
      }
      const archivo = new File([blob], nombre, { type: blob.type || "image/png" });
      if (navigator.canShare?.({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], text: `${texto} ${url}` });
          registrar();
        } catch {
          // Hoja cerrada: no es un error.
        }
        return;
      }
      const enlace = document.createElement("a");
      enlace.href = URL.createObjectURL(blob);
      enlace.download = nombre;
      enlace.click();
      registrar();
      setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000);
    } catch {
      // Sin red: abre la imagen y que la guarde a mano.
      window.open(ruta, "_blank", "noopener");
    } finally {
      setCargando(null);
    }
  };

  const botonHistoria = historia ? (
    <button
      type="button"
      className={soloBoton ? "compartir__btn" : "btn btn--ghost"}
      onClick={() => compartir("historia")}
      disabled={cargando != null}
    >
      <span aria-hidden><Smartphone className="ico-txt" aria-hidden /></span>{" "}
      {cargando === "historia" ? "Preparando…" : "Para stories"}
    </button>
  ) : null;

  if (soloBoton) {
    return (
      <>
        <button type="button" className="compartir__btn" onClick={() => compartir("post")} disabled={cargando != null}>
          <span aria-hidden><Camera className="ico-txt" aria-hidden /></span> {cargando === "post" ? "Preparando…" : "Imagen para redes"}
        </button>
        {botonHistoria}
      </>
    );
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <button type="button" className="btn btn--accent" onClick={() => compartir("post")} disabled={cargando != null}>
        <Camera className="ico-txt" aria-hidden /> {cargando === "post" ? "Preparando la imagen…" : "Compartir imagen"}
      </button>
      {botonHistoria}
      <BotonCompartir url={url} texto={texto} etiqueta="Compartir enlace" />
    </div>
  );
}
