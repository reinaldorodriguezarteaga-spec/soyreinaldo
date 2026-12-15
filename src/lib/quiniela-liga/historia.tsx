import { ImageResponse } from "next/og";

// ImageResponse no hereda las variables de globals.css. Valores del tema grafito.
export const grafito = { fondo: "#0B0D12", panel: "#202630", linea: "#303640", texto: "#F5F7FA", tenue: "#ACB6C6", acento: "#85BAFF" };

type Historia = {
  titulo: string;
  nombre: string;
  puntos: number;
  filas: [string, string][];
};

export function historia({ titulo, nombre, puntos, filas }: Historia) {
  return new ImageResponse(
    <div style={{
      display: "flex", flexDirection: "column", justifyContent: "space-between",
      width: "100%", height: "100%", padding: "270px 80px",
      background: `linear-gradient(155deg, ${grafito.panel}, ${grafito.fondo})`,
      color: grafito.texto, fontFamily: "sans-serif",
    }}>
      <div style={{ display: "flex", color: grafito.acento, fontSize: 36, letterSpacing: 4 }}>{titulo}</div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 280, lineHeight: 1, fontWeight: 800 }}>{puntos}</div>
        <div style={{ display: "flex", color: grafito.tenue, fontSize: 54 }}>puntos</div>
      </div>
      <div style={{ display: "flex", fontSize: 66, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nombre}</div>
      <div style={{ display: "flex", flexDirection: "column", background: grafito.panel, padding: "8px 40px", borderRadius: 28 }}>
        {filas.map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 116, borderBottom: `2px solid ${grafito.linea}` }}>
            <span style={{ fontSize: 38, color: grafito.tenue }}>{k}</span>
            <span style={{ fontSize: 48, fontWeight: 700 }}>{v}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 46, fontWeight: 800 }}>SoyReinaldo</span>
        <span style={{ fontSize: 36, color: grafito.acento }}>soyreinaldo.com</span>
      </div>
    </div>,
    { width: 1080, height: 1920 },
  );
}
