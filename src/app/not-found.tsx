import Link from "next/link";

/** 404 con el estilo de la web (15-dic): la de Next pintaba el fondo negro
 *  a pelo y con el tema claro la cabecera no se leía. */
export default function NoEncontrada() {
  return (
    <main className="page">
      <section className="wrap" style={{ padding: "64px 0", textAlign: "center" }}>
        <p className="eyebrow" style={{ color: "var(--accent)" }}>Error 404</p>
        <h1 className="display" style={{ fontSize: "clamp(2rem, 6vw, 3.5rem)", margin: "8px 0 12px" }}>
          Esta página no existe
        </h1>
        <p style={{ color: "var(--text-dim)", margin: "0 0 24px" }}>
          Puede que el enlace esté mal o que el partido ya no esté en el calendario.
        </p>
        <Link href="/" className="btn btn--accent">Ir a la portada</Link>
      </section>
    </main>
  );
}
