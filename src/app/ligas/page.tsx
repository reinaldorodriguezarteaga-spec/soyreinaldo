import type { Metadata } from "next";
import CompeticionesMenu from "@/components/CompeticionesMenu";

export const metadata: Metadata = {
  title: "Ligas y competiciones | Soy Reinaldo",
  description: "LaLiga, Premier, Champions, Serie A y el resto de competiciones: partidos, clasificación y estadísticas.",
  alternates: { canonical: "/ligas" },
};

/** Pestaña «Ligas» de la barra de abajo (18-dic, como FotMob). */
export default function LigasPage() {
  return (
    <main className="page">
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="wrap ios">
          <header className="ios__cab">
            <h1 className="ios__titulo">Ligas</h1>
            <p className="ios__sub">Partidos, clasificación y estadísticas de cada competición.</p>
          </header>
          <div className="panel ligas-lista">
            <CompeticionesMenu />
          </div>
        </div>
      </section>
    </main>
  );
}
