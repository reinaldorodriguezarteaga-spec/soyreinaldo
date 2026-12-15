import { EDICION_LALIGA } from "@/lib/quiniela-liga/temporada";
import { historia } from "@/lib/quiniela-liga/historia";
import { temporadaDe } from "@/lib/quiniela-liga/logros";

export const revalidate = 600;

export async function GET(_: Request, { params }: { params: Promise<{ usuario: string }> }) {
  const { usuario } = await params;
  const t = await temporadaDe(decodeURIComponent(usuario));
  if (!t) return new Response(null, { status: 404 });
  return historia({
    titulo: `MI TEMPORADA · ${EDICION_LALIGA}`,
    nombre: t.nombre,
    puntos: t.puntos,
    filas: [
      ["Clasificación", t.puesto ? `${t.puesto}.º de ${t.jugadores}` : "—"],
      ["Exactos", String(t.exactos)],
      ["Mejor jornada", t.mejor ? `${t.mejor.puntos} pts` : "—"],
      ["Duelos ganados", String(t.duelos.ganados)],
    ],
  });
}
