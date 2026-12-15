import { Suspense } from "react";
import { lineaAficion, type ComunidadPartido } from "@/lib/quiniela-liga/resumen";

type Props = {
  lote: Promise<Map<number, ComunidadPartido>>;
  partido: { id: number; home: { name: string }; away: { name: string } };
};

async function Linea({ lote, partido }: Props) {
  const fila = (await lote).get(partido.id);
  const texto = lineaAficion(fila, partido.home.name, partido.away.name);
  return texto && <p className="mt-2 text-center text-xs text-text-dim">{texto}</p>;
}

export default function Aficion(props: Props) {
  return <Suspense fallback={null}><Linea {...props} /></Suspense>;
}
