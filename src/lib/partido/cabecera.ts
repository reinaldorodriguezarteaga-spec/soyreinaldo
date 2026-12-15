import type { Fixture } from "@/lib/sports/api-football";

export function estadoCabecera(
  { short, elapsed }: Pick<Fixture["fixture"]["status"], "short" | "elapsed">,
  score: Fixture["score"],
  live: boolean,
  final: boolean,
) {
  const penaltis = short === "P" || short === "PEN";
  const p = score?.penalty;
  const tanda = penaltis && p?.home != null && p.away != null ? `(${p.home}-${p.away} p.)` : null;
  let texto = "Por jugarse";
  if (short === "HT") texto = "Descanso";
  else if (short === "P") texto = "Penaltis";
  else if (final) texto = "Finalizado";
  else if (live) texto = elapsed != null ? `${elapsed}'` : "En vivo";
  return { texto, tanda };
}
