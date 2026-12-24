import type { CSSProperties } from "react";

/** [posición %, tamaño px, segundos en caer, retraso, deriva px] */
const COPOS = [
  [3, 5, 9, 0, 24], [10, 3, 12, 2.5, -18], [17, 6, 8, 4, 30], [24, 4, 11, 1, -26],
  [31, 3, 13, 3.5, 20], [38, 5, 9, 5.5, -22], [45, 4, 12, 0.5, 28], [52, 6, 8.5, 3, -30],
  [59, 3, 13, 1.5, 18], [66, 5, 10, 4.5, -20], [73, 4, 11, 2, 26], [80, 6, 8, 6, -24],
  [87, 3, 12, 0.8, 22], [94, 5, 9.5, 3.8, -28],
];

/**
 * Nevada corta al abrir la web (dos pasadas y para: no cansa al leer ni gasta
 * batería). Va en el layout, así que no vuelve a empezar al cambiar de página.
 * Sin JavaScript; solo se pinta con <html data-navidad>.
 */
export default function Nieve() {
  return (
    <div className="nieve" aria-hidden>
      {COPOS.map(([x, t, s, r, d]) => (
        <i
          key={x}
          style={{ left: `${x}%`, width: t, height: t, animationDuration: `${s}s`, animationDelay: `${r}s`, "--deriva": `${d}px` } as CSSProperties}
        />
      ))}
    </div>
  );
}
