import { resumenWeb, type CuentaDiaria, type Evento } from "@/lib/metricas";
import Icono from "@/components/Icono";
import { Swords, Vote, Star, Bell } from "lucide-react";
import { fechaDelReto, numeroDelDia } from "@/lib/juegos/diario";
import Link from "next/link";
import { exigirSeccion } from "@/lib/permisos";
import { clienteServicio } from "@/lib/quiniela-liga/jornada-datos";

export const metadata = { title: "Métricas | Admin | Soy Reinaldo" };
export const dynamic = "force-dynamic";

/**
 * Panel de métricas del dueño (17-oct): cuentas, actividad app/web,
 * jugadores por jornada, duelos, encuestas, favoritos y avisos. Una sola
 * llamada a `admin_metricas()` (migración 074) con la service role; el
 * layout de /admin ya ha comprobado que quien mira es admin.
 */

type Punto = { etiqueta: string; n: number };
type Metricas = {
  cuentas: number;
  confirmadas: number;
  altas: { dia: string; n: number }[];
  activos: { dia: string; app: number; web: number }[];
  activos_7d: { app: number; web: number };
  jugadores_jornada: { jornada: number; n: number }[];
  duelos: { total: number; aceptados: number; pendientes: number; rechazados: number };
  encuestas: { total: number; votos: number; votantes: number };
  favoritos: { con_favoritos: number; con_mi_equipo: number; eligieron: number };
  avisos: { web_push: number; iphone: number; aceptan_correos: number };
  boletin: { edicion: string; n: number }[];
};

const corto = (dia: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(dia));

export default async function AdminMetricasPage() {
  await exigirSeccion("admin");
  const db = clienteServicio();
  const hoy = numeroDelDia();
  const desde = hoy - 29;
  const [{ data }, { data: anonimas }, { data: conCuenta }, { data: web }] = db
    ? await Promise.all([
        db.rpc("admin_metricas"),
        db.from("juego_partidas_anonimas").select("dia, partidas").gte("dia", desde),
        db.from("juego_resultados").select("dia").gte("dia", desde),
        db.from("metricas_semana").select("dia, evento, n"),
      ])
    : [{ data: null }, { data: null }, { data: null }, { data: null }];
  const m = data as Metricas | null;
  // Retos del día terminados (13-dic): con cuenta salen de juego_resultados;
  // sin cuenta, del contador anónimo (migración 125, cuenta desde ese día).
  const retos = Array.from({ length: hoy - desde + 1 }, (_, k) => {
    const dia = desde + k;
    return {
      etiqueta: corto(fechaDelReto(dia).toISOString()),
      sin: ((anonimas ?? []) as { dia: number; partidas: number }[]).filter((a) => a.dia === dia).reduce((t, a) => t + a.partidas, 0),
      con: ((conCuenta ?? []) as { dia: number }[]).filter((r) => r.dia === dia).length,
    };
  });
  const ultimos7 = retos.slice(-7);
  if (!m) {
    return <main className="page"><div className="wrap" style={{ padding: 40 }}>No se pudieron cargar las métricas.</div></main>;
  }
  const calSinConectar = process.env.NODE_ENV === "production" && !process.env.CAL_WEBHOOK_SECRET;
  const ultimaJornada = m.jugadores_jornada.at(-1);

  return (
    <main className="flex flex-1 flex-col px-6 py-12">
      <div className="mx-auto w-full max-w-4xl">
        <Link href="/admin/ligas" className="text-sm text-zinc-500 transition hover:text-white">
          ← Admin
        </Link>
        <header className="mt-6 mb-8">
          <p className="text-xs uppercase tracking-[0.3em] text-indigo-300">Admin · Métricas</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Cómo va la web</h1>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            El uso de la web incluye a visitantes con y sin cuenta.
            La actividad app/web se cuenta desde el 17 de octubre de 2026.
          </p>
          {calSinConectar && (
            <p className="mt-2 text-sm text-amber-300">Cal.com sin conectar: las reservas no se registran</p>
          )}
        </header>

        <div className="met-tiles">
          <Tile valor={m.cuentas} etiqueta="Cuentas" nota={`${m.confirmadas} confirmadas`} />
          <Tile valor={m.activos_7d.app} etiqueta="Usan la app" nota="últimos 7 días" />
          <Tile valor={m.activos_7d.web} etiqueta="Usan la web" nota="con sesión, 7 días" />
          <Tile
            valor={ultimaJornada?.n ?? 0}
            etiqueta="Juegan la jornada"
            nota={ultimaJornada ? `jornada ${ultimaJornada.jornada}` : "—"}
          />
        </div>

        <div className="met-tiles">
          <Tile valor={ultimos7.reduce((t, r) => t + r.sin, 0)} etiqueta="Retos sin cuenta" nota="juegos, últimos 7 días" />
          <Tile valor={ultimos7.reduce((t, r) => t + r.con, 0)} etiqueta="Retos con cuenta" nota="juegos, últimos 7 días" />
        </div>
        <UsoWeb datos={web} hoy={fechaDelReto(hoy).toISOString().slice(0, 10)} />
        <Barras
          titulo="Retos del día sin cuenta (se cuentan desde el 13-dic-2026)"
          puntos={retos.map((r) => ({ etiqueta: r.etiqueta, n: r.sin }))}
          unidad="retos"
        />
        <Barras
          titulo="Retos del día con cuenta"
          puntos={retos.map((r) => ({ etiqueta: r.etiqueta, n: r.con }))}
          unidad="retos"
        />
        <Barras
          titulo="Altas por día (30 días)"
          puntos={m.altas.map((a) => ({ etiqueta: corto(a.dia), n: a.n }))}
          unidad="altas"
        />
        <Barras
          titulo="Jugadores por jornada"
          puntos={m.jugadores_jornada.map((j) => ({ etiqueta: `J${j.jornada}`, n: j.n }))}
          unidad="jugadores"
        />
        <Barras
          titulo="Usuarios en la app por día"
          puntos={m.activos.map((a) => ({ etiqueta: corto(a.dia), n: a.app }))}
          unidad="en la app"
        />
        <Barras
          titulo="Usuarios con sesión en la web por día"
          puntos={m.activos.map((a) => ({ etiqueta: corto(a.dia), n: a.web }))}
          unidad="en la web"
        />

        <div className="met-grupos">
          <Grupo titulo={<><Icono icono={Swords} tono="azul" tam="sm" /> Duelos</>} filas={[
            ["Lanzados", m.duelos.total],
            ["Aceptados", m.duelos.aceptados],
            ["Pendientes", m.duelos.pendientes],
            ["Rechazados", m.duelos.rechazados],
          ]} />
          <Grupo titulo={<><Icono icono={Vote} tono="azul" tam="sm" /> Encuestas</>} filas={[
            ["Encuestas", m.encuestas.total],
            ["Votos", m.encuestas.votos],
            ["Personas que votan", m.encuestas.votantes],
          ]} />
          <Grupo titulo={<><Icono icono={Star} tono="azul" tam="sm" /> Favoritos</>} filas={[
            ["Pasaron por el selector", m.favoritos.eligieron],
            ["Con algún favorito", m.favoritos.con_favoritos],
            ["Con «Mi equipo»", m.favoritos.con_mi_equipo],
          ]} />
          <Grupo titulo={<><Icono icono={Bell} tono="azul" tam="sm" /> Avisos</>} filas={[
            ["Aceptan correos", m.avisos.aceptan_correos],
            ["Push en navegador", m.avisos.web_push],
            ["Push en iPhone", m.avisos.iphone],
            ...m.boletin.map((b) => [`Boletín ${b.edicion}`, b.n] as [string, number]),
          ]} />
        </div>
      </div>
    </main>
  );
}

function Tile({ valor, etiqueta, nota }: { valor: number; etiqueta: string; nota: string }) {
  return (
    <div className="panel met-tile">
      <span className="met-tile__valor">{valor.toLocaleString("es-ES")}</span>
      <span className="met-tile__etiqueta">{etiqueta}</span>
      <span className="mono met-tile__nota">{nota}</span>
    </div>
  );
}

/** Barras de una sola serie, con el dato al pasar el ratón y la tabla debajo. */
function Barras({ titulo, puntos, unidad }: { titulo: string; puntos: Punto[]; unidad: string }) {
  const max = Math.max(1, ...puntos.map((p) => p.n));
  return (
    <section className="panel met-chart">
      <h2>{titulo}</h2>
      {puntos.length === 0 ? (
        <p className="met-vacio">Aún sin datos.</p>
      ) : (
        <>
          <div className="met-barras" role="img" aria-label={`${titulo}: ${puntos.map((p) => `${p.etiqueta} ${p.n}`).join(", ")}`}>
            {puntos.map((p) => (
              <div key={p.etiqueta} className="met-barra" title={`${p.etiqueta}: ${p.n} ${unidad}`}>
                <span className="met-barra__fill" style={{ height: `${(p.n / max) * 100}%` }} />
                <span className="met-barra__tip mono">{p.n}</span>
              </div>
            ))}
          </div>
          <div className="met-ejes mono">
            <span>{puntos[0].etiqueta}</span>
            <span>máx. {max}</span>
            <span>{puntos.at(-1)!.etiqueta}</span>
          </div>
          <details className="met-tabla">
            <summary className="mono">Ver tabla</summary>
            <table>
              <tbody>
                {puntos.map((p) => (
                  <tr key={p.etiqueta}><td>{p.etiqueta}</td><td>{p.n}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

function Grupo({ titulo, filas }: { titulo: React.ReactNode; filas: [string, number][] }) {
  return (
    <section className="panel met-grupo">
      <h2>{titulo}</h2>
      <dl>
        {filas.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v.toLocaleString("es-ES")}</dd></div>
        ))}
      </dl>
    </section>
  );
}

const nombres: Record<Evento, string> = {
  pronostico_guardado: "Pronósticos guardados",
  continuar_clic: "Clics en «Continuar»",
  completar_clic: "Clics en «Completar»",
  compartir_jornada: "Jornadas compartidas",
  compartir_historia: "Historias compartidas",
  compartir_partido: "Partidos compartidos",
  invitar_liga: "Invitaciones a ligas",
  clave_leida: "Claves leídas",
  lcp_bueno: "LCP bueno", lcp_mejorable: "LCP mejorable", lcp_malo: "LCP malo",
  inp_bueno: "INP bueno", inp_mejorable: "INP mejorable", inp_malo: "INP malo",
  cls_bueno: "CLS bueno", cls_mejorable: "CLS mejorable", cls_malo: "CLS malo",
};

const porcentajeEs = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";

function UsoWeb({ datos, hoy }: { datos: CuentaDiaria[] | null; hoy: string }) {
  const { dias, filas, velocidad } = resumenWeb(datos ?? [], hoy);
  if (!datos) return <section className="panel met-chart"><h2>Uso de la web</h2>No se pudieron cargar los eventos.</section>;
  return (
    <>
      <section className="panel met-chart">
        <h2>Velocidad real</h2>
        <p className="text-sm text-zinc-400">Últimos 7 días</p>
        <p className="text-sm text-zinc-400">Porcentaje de visitas rápidas (muestra del 20 %), no es el percentil 75</p>
        <dl className="mt-3 grid grid-cols-3 gap-3">
          {velocidad.map(({ vital, porcentaje, total }) => (
            <div key={vital}>
              <dt className="mono">{vital.toUpperCase()}</dt>
              <dd>{porcentaje === null ? "Aún sin datos" : (
                <><strong className="text-xl">{porcentajeEs(porcentaje)}</strong>
                  <span className="block text-xs text-zinc-400">{total} {total === 1 ? "medición" : "mediciones"}</span></>
              )}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="panel met-chart">
        <h2>Uso de la web</h2>
        {!filas.length ? <p className="met-vacio">Aún sin datos</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm tabular-nums">
              <thead className="text-zinc-400">
                <tr><th className="text-left">Evento</th><th>Últimos 7 días</th><th>7 anteriores</th><th>Variación</th><th>28 días</th></tr>
              </thead>
              <tbody>
                {filas.map(({ evento, actual, anterior, cambio, serie }) => {
                  const max = Math.max(...serie);
                  return (
                    <tr key={evento} className="border-t border-white/10">
                      <th scope="row" className="py-2 pr-3 text-left font-normal">{nombres[evento]}</th>
                      <td>{actual.toLocaleString("es-ES")}</td>
                      <td>{anterior.toLocaleString("es-ES")}</td>
                      <td className="whitespace-nowrap pl-3">
                        {cambio === null ? "Sin base" : cambio === 0 ? "0 %" :
                          <span className={cambio > 0 ? "text-emerald-400" : "text-rose-400"}>
                            {cambio > 0 ? "▲" : "▼"} {porcentajeEs(Math.abs(cambio))}
                          </span>}
                      </td>
                      <td className="pl-4">
                        <svg width="112" height="24" className="ml-auto text-indigo-300" role="img"
                          aria-label={serie.map((n, i) => `${corto(dias[i])}: ${n}`).join(", ")}>
                          {serie.map((n, i) => {
                            const alto = n ? Math.max(1, n * 24 / max) : 0;
                            return <rect key={dias[i]} x={4 * i} y={24 - alto} width="3" height={alto} fill="currentColor">
                              <title>{corto(dias[i])} · {n}</title>
                            </rect>;
                          })}
                        </svg>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
