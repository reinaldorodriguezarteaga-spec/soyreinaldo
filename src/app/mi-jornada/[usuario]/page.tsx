import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LALIGA } from "@/lib/sports/competitions";
import { estadoJornadas, type PartidoJornada } from "@/lib/quiniela-liga/estado-jornadas";

type Props = { params: Promise<{ usuario: string }> };

/**
 * «Mi jornada» sin número (19-dic, atajo del menú «Más»): lleva a la última
 * jornada de LaLiga ya terminada, que es la que tiene tarjeta completa.
 */
export default async function MiUltimaJornada({ params }: Props) {
  const { usuario } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("lq_matches")
    .select("matchday, finished, status, kickoff_at")
    .eq("competition", LALIGA.slug)
    .eq("season", LALIGA.season)
    .eq("counts_for_scoring", true)
    .returns<PartidoJornada[]>();
  const { ultimaTerminada } = estadoJornadas(data ?? []);
  if (ultimaTerminada == null) redirect("/adivina/partidos");
  redirect(`/mi-jornada/${encodeURIComponent(decodeURIComponent(usuario))}/${ultimaTerminada}`);
}
