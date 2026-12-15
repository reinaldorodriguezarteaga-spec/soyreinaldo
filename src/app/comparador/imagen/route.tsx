import { ImageResponse } from "next/og";
import { fuentesOG, tituloOG } from "@/lib/og/fuentes";
import { formatoImagen, relleno } from "@/lib/og-formato";
import { cargarLado, peticionDe } from "@/lib/comparador/cargar";
import { filas, formatear } from "@/lib/comparador/datos";

/** Imagen del comparador para redes (1080×1350), con los mismos datos que la
 * página (misma caché). Al vuelo, como las demás ImageResponse. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const formato = formatoImagen(q);
  const pa = peticionDe(q.get("a") ?? "154", q.get("ta") ?? undefined, q.get("ca") ?? undefined);
  const pb = peticionDe(q.get("b") ?? "874", q.get("tb") ?? undefined, q.get("cb") ?? undefined);
  const [a, b] = await Promise.all([pa ? cargarLado(pa) : null, pb ? cargarLado(pb) : null]);
  if (!a || !b) return new Response("No encontrado", { status: 404 });
  const fs = filas(a.totales, b.totales).slice(0, 12);

  const cabeza = (l: typeof a, color: string) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 400 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Satori solo entiende <img> */}
      <img src={l.foto} width={170} height={170} alt="" style={{ borderRadius: 85, border: `6px solid ${color}`, background: "#e2e8f0" }} />
      <div style={{ display: "flex", marginTop: 16, fontSize: 44, ...tituloOG, textAlign: "center" }}>{l.nombre}</div>
      <div style={{ display: "flex", marginTop: 6, fontSize: 24, color: "#ACB6C6", textAlign: "center" }}>{l.etiqueta}</div>
    </div>
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          background: "radial-gradient(circle at 50% 20%, #202630 0%, #0B0D12 70%)",
          color: "#F5F7FA",
          fontFamily: "Archivo",
          padding: relleno(formato, 56, 60),
          // En story sobra alto: la tabla, centrada en vez de pegada arriba.
          justifyContent: formato.arriba ? "center" : "flex-start",
        }}
      >
        <div style={{ display: "flex", fontSize: 28, letterSpacing: 8, color: "#ACB6C6" }}>COMPARADOR · SOY REINALDO</div>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "center", marginTop: 36 }}>
          {cabeza(a, "#85BAFF")}
          <div style={{ display: "flex", fontSize: 50, ...tituloOG, color: "#ff9d00", marginTop: 60, width: 80, justifyContent: "center" }}>VS</div>
          {cabeza(b, "#ff5b8a")}
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: "100%", marginTop: 36, gap: 10 }}>
          {fs.map((f) => {
            const va = f.a ?? 0;
            const vb = f.b ?? 0;
            const gana = f.a == null || f.b == null || va === vb ? null : (va > vb) !== !!f.menosEsMejor ? "a" : "b";
            return (
              <div key={f.etiqueta} style={{ display: "flex", alignItems: "center", fontSize: 32, borderBottom: "1px solid #303640", paddingBottom: 8 }}>
                <div style={{ display: "flex", width: 200, justifyContent: "flex-start", ...tituloOG, color: gana === "a" ? "#85BAFF" : "#F5F7FA" }}>
                  {formatear(f.a, f.formato)}
                </div>
                <div style={{ display: "flex", flex: 1, justifyContent: "center", color: "#ACB6C6", fontSize: 28 }}>{f.etiqueta}</div>
                <div style={{ display: "flex", width: 200, justifyContent: "flex-end", ...tituloOG, color: gana === "b" ? "#ff5b8a" : "#F5F7FA" }}>
                  {formatear(f.b, f.formato)}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", marginTop: formato.arriba ? 60 : "auto", fontSize: 34, ...tituloOG }}>soyreinaldo.com/comparador</div>
      </div>
    ),
    { fonts: await fuentesOG(), width: formato.width, height: formato.height, headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } },
  );
}
