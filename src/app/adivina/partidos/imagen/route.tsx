import { ImageResponse } from "next/og";
import { fuentesOG, tituloOG } from "@/lib/og/fuentes";
import { createClient } from "@/lib/supabase/server";
import { formatoImagen, relleno } from "@/lib/og-formato";
import { grafito as g } from "@/lib/quiniela-liga/historia";
import { balanceJornada, resultadoJornada } from "@/lib/quiniela-liga/marcadores";
import { ligaActiva, partidosPropios, TOTAL_JORNADAS } from "../datos";

const headers = { "Cache-Control": "private, no-store" };

function Equipo({ equipo, local }: { equipo: { name: string; logo: string | null }; local?: boolean }) {
  return (
    <div style={{ display: "flex", width: 300, alignItems: "center", flexDirection: local ? "row" : "row-reverse", justifyContent: "flex-end" }}>
      <span style={{ fontSize: 26, maxWidth: 236, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{equipo.name}</span>
      {equipo.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={equipo.logo} width={44} height={44} alt="" style={{ margin: "0 10px", objectFit: "contain" }} />
      )}
    </div>
  );
}

export async function GET(request: Request) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return new Response(null, { status: 401, headers });

  const q = new URL(request.url).searchParams;
  const j = Number(q.get("j"));
  if (!Number.isInteger(j) || j < 1 || j > TOTAL_JORNADAS ||
      !["post", "historia"].includes(q.get("formato") ?? "post")) {
    return new Response(null, { status: 400, headers });
  }

  // La liga solo elige el baremo entre las del usuario. La imagen no la identifica.
  const [{ baremo }, datos] = await Promise.all([
    ligaActiva(user.id, q.get("liga") ?? undefined),
    partidosPropios(db, user.id, j),
  ]);
  if (datos.errorPartidos || datos.errorPronosticos) return new Response(null, { status: 503, headers });
  const filas = datos.partidos.map(m => ({ ...m, ...resultadoJornada(m, baremo) }));
  if (!filas.some(m => m.prediction)) return new Response(null, { status: 404, headers });
  const { total } = balanceJornada(filas);
  const formato = formatoImagen(q);
  const columna = { display: "flex", justifyContent: "center", width: 120 };
  return new ImageResponse(
    <div style={{
      display: "flex", flexDirection: "column", width: "100%", height: "100%",
      padding: relleno(formato, 56, 48), color: g.texto, fontFamily: "Archivo",
      background: `linear-gradient(155deg, ${g.panel}, ${g.fondo})`,
    }}>
      <div style={{ display: "flex", fontSize: 36, color: g.acento, letterSpacing: 3 }}>Adivina el marcador</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 32 }}>
        <span style={{ fontSize: 80, ...tituloOG }}>Mi jornada {j}</span>
        {!baremo && <span style={{ fontSize: 32 }}>Puntos pendientes</span>}
        {total != null && <span style={{ fontSize: 44, color: g.acento, ...tituloOG }}>{total} pts</span>}
      </div>
      <div style={{ display: "flex", fontSize: 24, color: g.tenue, marginBottom: 10 }}>
        <span style={{ ...columna, width: 300 }}>Local</span>
        <span style={{ ...columna, width: 144, color: g.acento }}>Mi marcador</span>
        <span style={{ ...columna, width: 300 }}>Visitante</span>
        <span style={columna}>Final</span>
        <span style={columna}>Puntos</span>
      </div>
      {filas.map(m => (
        <div key={m.id} style={{
          display: "flex", alignItems: "center", height: Math.min(115, Math.floor(920 / filas.length)),
          background: g.panel, borderTop: `2px solid ${g.linea}`, fontSize: 32,
        }}>
          <Equipo equipo={m.home} local />
          <span style={{ ...columna, width: 144, fontSize: 42, ...tituloOG, color: g.acento }}>
            {m.prediction ? `${m.prediction.home}–${m.prediction.away}` : "—"}
          </span>
          <Equipo equipo={m.away} />
          <span style={{ ...columna, color: g.tenue }}>{m.oficial ? `${m.oficial.home}–${m.oficial.away}` : "—"}</span>
          <span style={columna}>{m.points == null ? "—" : m.points ? `+${m.points}` : "0"}</span>
        </div>
      ))}
      <div style={{ display: "flex", marginTop: "auto", justifyContent: "space-between", fontSize: 38 }}>
        <span>¿Le ganas?</span><span style={{ color: g.acento }}>soyreinaldo.com/adivina</span>
      </div>
    </div>,
    { fonts: await fuentesOG(), width: formato.width, height: formato.height, headers },
  );
}
