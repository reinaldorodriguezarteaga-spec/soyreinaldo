import { ImageResponse } from "next/og";
import { fuentesOG, tituloOG } from "@/lib/og/fuentes";
import { tarjetaJornada } from "@/lib/quiniela-liga/jornada-datos";

export const alt = "Mi jornada en Adivina el marcador de soyreinaldo.com";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 600;

/** Imagen que enseñan WhatsApp, Instagram o X al compartir la tarjeta. */
export default async function Image({
  params,
}: {
  params: Promise<{ usuario: string; jornada: string }>;
}) {
  const { usuario, jornada } = await params;
  const t = await tarjetaJornada(decodeURIComponent(usuario), Number(jornada));
  const mov = t && t.puestoAhora != null && t.puestoAntes != null ? t.puestoAntes - t.puestoAhora : 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #0B0D12 0%, #202630 100%)",
          color: "#F5F7FA",
          fontFamily: "Archivo",
        }}
      >
        <div style={{ display: "flex", fontSize: 30, color: "#ACB6C6", letterSpacing: 2, ...tituloOG }}>
          {t ? `${t.liga.toUpperCase()} · JORNADA ${t.jornada}` : "ADIVINA EL MARCADOR DE SOYREINALDO.COM"}
        </div>
        {t ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 54, ...tituloOG }}>{t.nombre}</div>
            <div style={{ display: "flex", alignItems: "baseline", marginTop: 8 }}>
              <span style={{ fontSize: 150, ...tituloOG, lineHeight: 1 }}>{t.puntos}</span>
              <span style={{ fontSize: 48, marginLeft: 18, color: "#ACB6C6" }}>puntos</span>
            </div>
            <div style={{ display: "flex", fontSize: 32, color: "#ACB6C6", marginTop: 12 }}>
              {`${t.exactos} exactos · ${t.aciertos} aciertos · ${t.jugados} marcadores`}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 64, ...tituloOG }}>Adivina LaLiga y compite</div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 34 }}>
          <span style={{ display: "flex" }}>
            {t?.puestoAhora
              ? `${t.puestoAhora}º de ${t.totalJugadores}${mov > 0 ? `  ·  sube ${mov}` : mov < 0 ? `  ·  baja ${-mov}` : ""}`
              : ""}
          </span>
          <span style={{ display: "flex", color: "#85BAFF", fontWeight: 700 }}>soyreinaldo.com</span>
        </div>
      </div>
    ),
    { ...size, fonts: await fuentesOG() },
  );
}
