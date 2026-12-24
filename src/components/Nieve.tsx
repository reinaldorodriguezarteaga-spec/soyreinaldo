import type { CSSProperties } from "react";

/** Cuánto dura la nevada, en segundos. */
const DURACION = 180;

/** 36 copos repartidos con cuentas fijas (nada de azar: el servidor y el
 * navegador tienen que pintar lo mismo). */
const COPOS = Array.from({ length: 36 }, (_, i) => {
  const cae = 8 + ((i * 7) % 11) * 0.7; // segundos en caer: 8-15
  return {
    x: (i * 61.8 + 3) % 100, // % de ancho
    tam: 3 + ((i * 5) % 4), // px: 3-6
    cae,
    // Negativo: al abrir ya hay copos por toda la pantalla.
    retraso: -((i * 3.7) % cae),
    deriva: (i % 2 ? -1 : 1) * (16 + ((i * 3) % 16)), // px
    vueltas: Math.round(DURACION / cae),
  };
});

/**
 * Nevada al abrir la web: unos tres minutos y para (24-dic, el dueño: la
 * primera versión, de menos de medio minuto, «salieron dos copos y paró»). Va
 * en el layout, así que no vuelve a empezar al cambiar de página. Sin
 * JavaScript; solo se pinta con <html data-navidad>. En el móvil caen menos
 * (ver `.nieve i` en globals.css).
 */
export default function Nieve() {
  return (
    <div className="nieve" aria-hidden>
      {COPOS.map((c, i) => (
        <i
          key={i}
          style={{
            left: `${c.x.toFixed(1)}%`,
            width: c.tam,
            height: c.tam,
            animationDuration: `${c.cae.toFixed(1)}s`,
            animationDelay: `${c.retraso.toFixed(1)}s`,
            animationIterationCount: c.vueltas,
            "--deriva": `${c.deriva}px`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
