"use client";

import { Camera } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { guardarEnGaleria } from "@/lib/app-galeria";

/**
 * Botón «Compartir foto» para un panel de la web (13-dic, pedido del dueño:
 * el «Perfil de la temporada» no se podía compartir). Hace una imagen del
 * panel TAL COMO SE VE (la pestaña de competición elegida), con una cabecera
 * que dice de quién y de qué es, y el pie de la web. Lo que lleve
 * `data-no-foto` (las pestañas, el propio botón) se queda fuera.
 *
 * Mismo camino que «Crear foto» de la ficha de partido: en la app, a la
 * galería; en el móvil, la hoja de compartir; en el escritorio, descarga.
 */
export default function CompartirFoto({
  children,
  titulo,
  subtitulo,
  logo,
  redondo = false,
  texto,
}: {
  children: React.ReactNode;
  titulo: string;
  subtitulo: string;
  logo?: string | null;
  /** Foto de jugador: en círculo, como en su ficha (los escudos, tal cual). */
  redondo?: boolean;
  /** Texto que acompaña a la foto en la hoja de compartir. */
  texto: string;
}) {
  const nombreArchivo = `${aNombreDeArchivo(`${titulo} ${subtitulo}`)}.png`;
  const ref = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<"off" | "preparando">("off");

  async function compartir() {
    if (estado !== "off") return;
    setEstado("preparando");
    try {
      // Que la cabecera de la foto se pinte antes de capturar.
      await new Promise((r) => setTimeout(r, 120));
      const nodo = ref.current;
      if (!nodo) throw new Error("sin nodo");
      await Promise.all([...nodo.querySelectorAll("img")].map((img) => incrustar(img)));
      const { toBlob } = await import("html-to-image");
      const fondo = getComputedStyle(document.body).backgroundColor || "#0a1030";
      const opciones = {
        pixelRatio: 2,
        backgroundColor: fondo,
        cacheBust: true,
        filter: (n: HTMLElement) => !(n instanceof HTMLElement && n.dataset?.noFoto != null),
      };
      // Safari pinta las imágenes del SVG intermedio tarde: la primera pasada
      // sale sin ellas (fallo conocido de html-to-image). Una de calentamiento.
      if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) await toBlob(nodo, opciones).catch(() => null);
      const blob = await toBlob(nodo, opciones);
      if (!blob) throw new Error("sin imagen");
      if (await guardarEnGaleria(blob, nombreArchivo)) {
        alert("Foto guardada en tu galería ✓");
        return;
      }
      const archivo = new File([blob], nombreArchivo, { type: "image/png" });
      if (navigator.canShare?.({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], text: texto });
        } catch {
          // Hoja cerrada: no es un error.
        }
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = nombreArchivo;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
    } catch {
      alert("No se pudo crear la foto. Prueba con una captura de pantalla.");
    } finally {
      setEstado("off");
    }
  }

  const capturando = estado === "preparando";
  return (
    <div>
      {/* El margen va en el propio contenedor mientras se hace la foto: con
          la opción `style` de html-to-image el lienzo no crecía y la foto
          salía cortada por la derecha y por abajo. */}
      <div ref={ref} style={capturando ? { padding: 20 } : undefined}>
        {capturando && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            {logo && (
              <Image
                src={logo}
                alt=""
                width={40}
                height={40}
                unoptimized
                style={redondo ? { borderRadius: "50%", background: "var(--surface-2)" } : undefined}
              />
            )}
            <div>
              <div style={{ fontFamily: "var(--font-display-stack)", fontWeight: 900, fontSize: "1.4rem", lineHeight: 1.1 }}>
                {titulo}
              </div>
              <div className="mono" style={{ fontSize: "0.7rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-dim)" }}>
                {subtitulo}
              </div>
            </div>
          </div>
        )}
        {children}
        {capturando && (
          <div className="mono" style={{ marginTop: 12, textAlign: "right", fontSize: "0.72rem", letterSpacing: "0.08em", color: "var(--accent)" }}>
            soyreinaldo.com
          </div>
        )}
      </div>
      <div data-no-foto style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
        <button type="button" className="btn" onClick={compartir} disabled={capturando}>
          <Camera className="ico-txt" aria-hidden /> {capturando ? "Creando foto…" : "Compartir foto"}
        </button>
      </div>
    </div>
  );
}

/** «Lamine Yamal · Champions League» → "lamine-yamal-champions-league". */
export function aNombreDeArchivo(texto: string): string {
  return (
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "foto"
  );
}

/** La imagen como datos (data:) para que la captura no tenga que pedirla.
 * Copiado de la ficha de partido: en el iPhone, html-to-image recibía la
 * copia de caché sin CORS y la descartaba (salían sin escudos). Espera a que
 * se pinte (4 s como mucho). */
async function incrustar(img: HTMLImageElement): Promise<void> {
  img.loading = "eager";
  const src = img.currentSrc || img.src;
  if (src && !src.startsWith("data:")) {
    try {
      const r = await fetch(src, { mode: "cors", cache: "no-store" });
      if (r.ok) {
        const blob = await r.blob();
        const datos = await new Promise<string>((ok, mal) => {
          const lector = new FileReader();
          lector.onload = () => ok(String(lector.result));
          lector.onerror = mal;
          lector.readAsDataURL(blob);
        });
        img.removeAttribute("srcset");
        img.src = datos;
      }
    } catch {
      // sin red o sin CORS: html-to-image lo intentará igual
    }
  }
  if (img.complete && img.naturalWidth > 0) return;
  await new Promise<void>((listo) => {
    const fin = setTimeout(listo, 4000);
    img.addEventListener("load", () => (clearTimeout(fin), listo()), { once: true });
    img.addEventListener("error", () => (clearTimeout(fin), listo()), { once: true });
  });
}
