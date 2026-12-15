import { ImageResponse } from "next/og";
import { fuentesOG, tituloOG } from "@/lib/og/fuentes";

/** Imagen 1200×630 de una tarjeta de logro (la que enseña WhatsApp/X). */
export async function imagenLogro(o: { emoji: string; titulo: string; nombre: string; detalle: string }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "48px 72px",
          background: "linear-gradient(135deg, #0B0D12 0%, #202630 100%)",
          color: "#F5F7FA",
          fontFamily: "Archivo",
          textAlign: "center",
        }}
      >
        <div style={{ display: "flex", fontSize: 140, lineHeight: 1 }}>{o.emoji}</div>
        <div style={{ display: "flex", marginTop: 24, fontSize: 30, letterSpacing: 4, color: "#f5c542", ...tituloOG }}>
          {o.titulo.toUpperCase()}
        </div>
        <div style={{ display: "flex", marginTop: 12, fontSize: 72, ...tituloOG }}>{o.nombre}</div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 32, color: "#ACB6C6" }}>{o.detalle}</div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 30, color: "#85BAFF", fontWeight: 700 }}>soyreinaldo.com</div>
      </div>
    ),
    { fonts: await fuentesOG(), width: 1200, height: 630 },
  );
}
