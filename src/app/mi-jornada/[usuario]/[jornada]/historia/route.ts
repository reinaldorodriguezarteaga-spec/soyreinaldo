import { historia } from "@/lib/quiniela-liga/historia";
import { tarjetaJornada } from "@/lib/quiniela-liga/jornada-datos";

export const revalidate = 600;

export async function GET(_: Request, { params }: { params: Promise<{ usuario: string; jornada: string }> }) {
  const { usuario, jornada } = await params;
  const n = Number(jornada);
  if (!Number.isInteger(n) || n < 1 || n > 60) return new Response(null, { status: 404 });
  const t = await tarjetaJornada(decodeURIComponent(usuario), n);
  if (!t) return new Response(null, { status: 404 });
  return historia({
    titulo: `MI JORNADA · J${t.jornada}`,
    nombre: t.nombre,
    puntos: t.puntos,
    filas: [
      ["Clasificación", t.puestoAhora ? `${t.puestoAhora}.º de ${t.totalJugadores}` : "—"],
      ["Exactos", String(t.exactos)],
      ["Aciertos", String(t.aciertos)],
      ["Marcadores", String(t.jugados)],
    ],
  });
}
