"use client";
import { Star } from "lucide-react";
import { useSoloFavoritos } from "@/lib/solo-favoritos";

/** «Solo mis favoritos» de la portada. Lo usan el feed de hoy y la lista de
 * cualquier otro día (15-dic: en los otros días el filtro seguía puesto pero
 * el interruptor no se veía, y no había forma de quitarlo desde ahí). */
export default function InterruptorFavoritos() {
  const [soloFav, setSoloFav] = useSoloFavoritos();
  return (
    <label className="solofav">
      <input type="checkbox" checked={soloFav} onChange={(e) => setSoloFav(e.target.checked)} />
      <span>
        <Star size={15} aria-hidden fill={soloFav ? "currentColor" : "none"} className="solofav__estrella" />
        Solo mis favoritos
      </span>
    </label>
  );
}
