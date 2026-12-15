import { evolucion, type JornadaPuntos } from "@/lib/quiniela-liga/evolucion";

export default function Evolucion({ filas, mejor }: { filas: JornadaPuntos[]; mejor?: number }) {
  if (!filas.length) return null;
  const { base, barras } = evolucion(filas);
  const ancho = barras.length * 38;
  return (
    <figure className="my-4 min-w-0">
      <figcaption className="mb-2 font-semibold">Tu evolución · puntos por jornada</figcaption>
      {/* Ocupa el ancho disponible (viewBox). Solo con muchas jornadas en un
          móvil estrecho se desplaza de lado, y arranca por el final (rtl):
          lo primero que se ve son las jornadas más recientes. */}
      <div className="overflow-x-auto" style={{ direction: "rtl" }}>
        <svg viewBox={`0 0 ${ancho} 158`} width="100%" style={{ direction: "ltr", minWidth: barras.length * 26, maxHeight: 190 }}
          className="block" role="img"
          aria-label={barras.map(b => `Jornada ${b.jornada}, ${b.puntos} puntos${b.jornada === mejor ? ", mejor jornada" : ""}`).join(". ")}>
          <line x2={ancho} y1={base} y2={base} stroke="var(--line)" />
          {barras.map(({ jornada, puntos, y, alto }, i) => (
            <g key={jornada} transform={`translate(${19 + i * 38} 0)`} textAnchor="middle" fontSize="12"
              fill={jornada === mejor ? "var(--premio)" : "var(--accent)"}>
              <rect x={-11} y={Math.min(y, base)} width={22} height={alto} rx={3} />
              <text y={y + (puntos < 0 ? 14 : -7)} fontWeight="bold">{puntos}</text>
              <text y={148} fill={jornada === mejor ? "var(--premio)" : "var(--text-dim)"}>J{jornada}</text>
            </g>
          ))}
        </svg>
      </div>
    </figure>
  );
}
