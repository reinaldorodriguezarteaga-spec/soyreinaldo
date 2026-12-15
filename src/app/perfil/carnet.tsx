import Link from "next/link";
import BotonCompartir from "@/components/BotonCompartir";
import IconoMedalla from "@/components/IconoMedalla";
import { temporadaDe, usuarioUrl } from "@/lib/quiniela-liga/logros";
import { datoCarnet } from "@/lib/quiniela-liga/resumen";
import { createClient } from "@/lib/supabase/server";

export default async function Carnet({ id, usuario, equipoId }: {
  id: string; usuario: string | null; equipoId: number | null;
}) {
  const db = await createClient();
  const clave = usuarioUrl({ id, username: usuario });
  const favoritos = db.from("user_favorites").select("label").eq("user_id", id).eq("kind", "team");
  const [t, { data: equipo }] = await Promise.all([
    temporadaDe(clave),
    (equipoId ? favoritos.eq("ref_id", String(equipoId)) : favoritos.order("created_at")).limit(1).maybeSingle(),
  ]);
  if (!t) {
    const { data } = await db.from("lq_predictions").select("match_id").eq("user_id", id).limit(1);
    return (
      <Link className="panel jornada-home" href="/adivina/partidos">
        {data?.length ? "Tu carnet aparecerá cuando puntúes en LaLiga. Ver partidos →" : "Juega a Adivina el marcador y estrena tu carnet →"}
      </Link>
    );
  }
  const ruta = `/mi-temporada/${encodeURIComponent(clave)}`;
  return (
    <section className="panel carnet">
      <header>
        <span aria-hidden>{(usuario || t.nombre).slice(0, 1).toUpperCase()}</span>
        <div>
          <h2>{usuario ? `@${usuario}` : "Mi temporada"}</h2>
          {equipo?.label && <p>{equipo.label}</p>}
        </div>
      </header>
      <p className="carnet__puesto">
        {t.puesto && <>{t.puesto}.º de {t.jugadores} en la pública · </>}{t.puntos} pts
      </p>
      <div className="carnet__datos">
        <span>{datoCarnet(t.exactos, t.jugados, "exactos")}</span>
        <span>{datoCarnet(t.aciertos, t.jugados, "aciertos")}</span>
        {t.mejor && <Link href={`/mi-jornada/${encodeURIComponent(clave)}/${t.mejor.jornada}`}>
          Mejor jornada · J{t.mejor.jornada} · {t.mejor.puntos} pts →
        </Link>}
      </div>
      {!!t.medallas.length && (
        <div className="medallas">
          {t.medallas.map(m => (
            <span className="medalla" key={m.clave} title={m.descripcion}>
              <IconoMedalla clave={m.clave} /> {m.nombre}{m.veces > 1 && ` ×${m.veces}`}
            </span>
          ))}
        </div>
      )}
      <footer>
        <Link className="btn btn--accent" href={ruta}>Ver mi temporada</Link>
        <BotonCompartir url={`https://www.soyreinaldo.com${ruta}`} texto={`Llevo ${t.puntos} puntos en Adivina el marcador. ¿Me superas?`} />
      </footer>
    </section>
  );
}
