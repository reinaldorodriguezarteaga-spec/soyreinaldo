import Link from "next/link";

/**
 * Selector de competición del "Perfil de la temporada": una pestaña por
 * competición y "Total" al final. Son enlaces (`?comp=`), no estado de
 * cliente: cada opción la pinta el servidor con sus propios números.
 *
 * `prefetch={false}` a propósito: con prefetch, abrir la ficha pediría a la
 * API las estadísticas de TODAS las competiciones aunque nadie las mire.
 */
export default function PerfilSelector({
  opciones,
  activa,
  porDefecto,
  ruta,
}: {
  opciones: { valor: string; nombre: string }[];
  activa: string;
  /** La competición de la página: su enlace va sin `?comp=`. */
  porDefecto: string;
  /** Ruta de la ficha, sin query. */
  ruta: string;
}) {
  const todas = [...opciones, { valor: "total", nombre: "Total" }];
  return (
    <nav className="tabs tabs--scroll" aria-label="Competición" data-no-foto style={{ marginBottom: 16 }}>
      {todas.map((o) => (
        <Link
          key={o.valor}
          href={o.valor === porDefecto ? ruta : `${ruta}?comp=${o.valor}`}
          className={o.valor === activa ? "on" : ""}
          aria-current={o.valor === activa ? "true" : undefined}
          prefetch={false}
          scroll={false}
          rel="nofollow"
        >
          {o.nombre}
        </Link>
      ))}
    </nav>
  );
}
