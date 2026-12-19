import Image from "next/image";
import type { PlayerSeason } from "@/lib/sports/api-football";
import type { Totales } from "@/lib/comparador/datos";
import { conTildes } from "@/lib/sports/nombres";

/**
 * Piezas de la ficha de jugador al estilo FotMob (19-dic-2026, pedido del
 * dueño: «se ven un poco desorganizados»). Tarjeta de datos personales en
 * rejilla, resumen de la temporada con números grandes y estadísticas
 * agrupadas por tema. Solo con lo que da la API: sin percentiles ni xG, que
 * no tenemos, y sin lesiones, que la fuente no tiene al día.
 */

export const POS_ES: Record<string, string> = {
  Goalkeeper: "Portero",
  Defender: "Defensa",
  Midfielder: "Centrocampista",
  Attacker: "Delantero",
};

/** Colores de nota como en FotMob: azul ≥ 9, verde ≥ 7, naranja ≥ 6, rojo. */
export function colorNota(n: number): string {
  if (n >= 9) return "#2f8cff";
  if (n >= 7) return "#3fbf6a";
  if (n >= 6) return "#f0a030";
  return "#e5484d";
}

export function Nota({ n, grande = false }: { n: number; grande?: boolean }) {
  return (
    <span className={`jf-nota${grande ? " jf-nota--grande" : ""}`} style={{ background: colorNota(n) }}>
      {n.toFixed(2)}
    </span>
  );
}

/** La API manda la altura y el peso unas veces con unidad («179 cm») y otras
 * sin ella («179»): se la ponemos si falta. */
const conUnidad = (v: string, u: string) => (/^\d+([.,]\d+)?$/.test(v.trim()) ? `${v.trim()} ${u}` : v);

const fechaCorta = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

/** Datos personales en rejilla de tres: valor grande, etiqueta debajo. */
export function DatosPerfil({ p }: { p: PlayerSeason }) {
  const items: { valor: string; etiqueta: string }[] = [];
  if (p.heightCm) items.push({ valor: conUnidad(p.heightCm, "cm"), etiqueta: "Altura" });
  if (p.age != null)
    items.push({ valor: `${p.age} años`, etiqueta: p.birthDate ? fechaCorta(p.birthDate) : "Edad" });
  if (p.nationality) items.push({ valor: conTildes(p.nationality), etiqueta: "País" });
  if (p.position) items.push({ valor: POS_ES[p.position] ?? p.position, etiqueta: "Posición" });
  if (p.weightKg) items.push({ valor: conUnidad(p.weightKg, "kg"), etiqueta: "Peso" });
  // Solo la ciudad: «Porto Alegre, Brazil» no cabe en la rejilla y el país ya está.
  const ciudad = p.birthPlace?.split(",")[0].trim();
  if (ciudad) items.push({ valor: ciudad, etiqueta: "Nació en" });
  if (items.length === 0) return null;
  return (
    <div className="panel jf-rejilla">
      {items.map((it) => (
        <div key={it.etiqueta + it.valor} className="jf-dato">
          <b>{it.valor}</b>
          <span>{it.etiqueta}</span>
        </div>
      ))}
    </div>
  );
}

/** Resumen de la temporada en la competición: seis números grandes. */
export function ResumenTemporada({
  titulo,
  logo,
  t,
}: {
  titulo: string;
  logo?: string | null;
  t: Pick<Totales, "partidos" | "titular" | "minutos" | "goles" | "asistencias" | "valoracion">;
}) {
  return (
    <div className="panel jf-resumen">
      <div className="jf-resumen__cab">
        {logo && <Image src={logo} alt="" width={22} height={22} unoptimized />}
        <h2>{titulo}</h2>
      </div>
      <div className="jf-rejilla jf-rejilla--plana">
        <div className="jf-dato">
          <b className="tabular-nums">{t.goles}</b>
          <span>Goles</span>
        </div>
        <div className="jf-dato">
          <b className="tabular-nums">{t.asistencias ?? 0}</b>
          <span>Asistencias</span>
        </div>
        <div className="jf-dato">
          <b>{t.valoracion != null ? <Nota n={t.valoracion} /> : "—"}</b>
          <span>Puntuación</span>
        </div>
        <div className="jf-dato">
          <b className="tabular-nums">{t.partidos}</b>
          <span>Partidos</span>
        </div>
        <div className="jf-dato">
          <b className="tabular-nums">{t.titular}</b>
          <span>Titular</span>
        </div>
        <div className="jf-dato">
          <b className="tabular-nums">{t.minutos}</b>
          <span>Minutos jugados</span>
        </div>
      </div>
    </div>
  );
}

type Fila = { label: string; value: string | number | null };
type Grupo = { titulo: string; filas: Fila[] };

/** Los totales repartidos por tema, como el «Rendimiento de temporada». */
export function gruposDeTotales(t: Totales): Grupo[] {
  const pens = t.penMarcados != null ? t.penMarcados + (t.penFallados ?? 0) : 0;
  const grupos: Grupo[] = [
    {
      titulo: "Tiros",
      filas: [
        { label: "Goles", value: t.goles },
        { label: "Tiros", value: t.tiros },
        { label: "Tiros a puerta", value: t.tirosPuerta },
        { label: "Penaltis marcados", value: pens > 0 ? `${t.penMarcados}/${pens}` : null },
      ],
    },
    {
      titulo: "Pases",
      filas: [
        { label: "Asistencias", value: t.asistencias },
        { label: "Pases clave", value: t.pasesClave },
      ],
    },
    {
      titulo: "Posesión",
      filas: [
        { label: "Regates completados", value: t.regates },
        { label: "Duelos ganados", value: t.duelosGanados },
        { label: "Faltas recibidas", value: t.faltasRecibidas },
      ],
    },
    {
      titulo: "Defensa",
      filas: [
        { label: "Entradas", value: t.entradas },
        { label: "Intercepciones", value: t.intercepciones },
      ],
    },
    {
      titulo: "Portería",
      filas: [
        { label: "Paradas", value: t.paradas || null },
        { label: "Goles encajados", value: t.paradas ? t.encajados : null },
      ],
    },
    {
      titulo: "Disciplina",
      filas: [
        { label: "Tarjetas amarillas", value: t.amarillas },
        { label: "Tarjetas rojas", value: t.rojas },
      ],
    },
  ];
  return grupos
    .map((g) => ({ ...g, filas: g.filas.filter((f) => f.value != null && f.value !== "") }))
    .filter((g) => g.filas.length > 0);
}

/** Los números de una temporada de liga, en la forma de los totales. */
export function totalesDeTemporada(p: PlayerSeason): Totales {
  return {
    partidos: p.appearances ?? 0,
    titular: p.lineups ?? 0,
    minutos: p.minutes ?? 0,
    goles: p.goals,
    asistencias: p.assists,
    penMarcados: p.penaltyScored,
    penFallados: p.penaltyMissed,
    tiros: p.shotsTotal,
    tirosPuerta: p.shotsOn,
    pasesClave: p.passesKey,
    regates: p.dribblesSuccess,
    duelosGanados: p.duelsWon,
    entradas: p.tackles,
    intercepciones: p.interceptions,
    faltasRecibidas: p.foulsDrawn,
    amarillas: p.yellow,
    rojas: p.red,
    paradas: null,
    encajados: null,
    valoracion: p.rating,
  };
}

/** Panel «Rendimiento de temporada»: grupos con su título y filas. */
export function Rendimiento({
  t,
  sub,
  children,
}: {
  t: Totales;
  sub?: string;
  /** Lo que va al pie del panel (la eficacia). */
  children?: React.ReactNode;
}) {
  const grupos = gruposDeTotales(t);
  return (
    <div className="panel jf-rend">
      <div className="jf-rend__cab">
        <div>
          <h2>Rendimiento de temporada</h2>
          {sub && <p>{sub}</p>}
        </div>
        {t.valoracion != null && <Nota n={t.valoracion} grande />}
      </div>
      {grupos.map((g) => (
        <section key={g.titulo} className="jf-grupo">
          <h3>{g.titulo}</h3>
          {g.filas.map((f) => (
            <div key={f.label} className="jf-fila">
              <span>{f.label}</span>
              <b className="tabular-nums">{f.value}</b>
            </div>
          ))}
        </section>
      ))}
      {children}
    </div>
  );
}
