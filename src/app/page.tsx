import { Trophy } from "lucide-react";
import GoatsCard from "@/components/GoatsCard";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import DonationBlock from "@/components/DonationBlock";
import HomeScoreboard from "@/components/HomeScoreboard";
import TuJornada, { cargarJornada } from "@/components/TuJornada";
import BienvenidaPasos from "@/components/BienvenidaPasos";
import MiEquipoCard, { modoMiEquipo } from "@/components/MiEquipoCard";
import RetosPendientes from "@/components/RetosPendientes";
import HomeAnalysisCard from "@/components/HomeAnalysisCard";
import HomeReinaldo from "@/components/HomeReinaldo";
import HomeEncuestas from "@/components/HomeEncuestas";
import RetoDelDia from "@/components/juegos/RetoDelDia";
import NewsCard from "@/components/NewsCard";
import RailStandings from "@/components/RailStandings";
import { InstagramLogo, WhatsAppLogo } from "@/components/social-logos";
import { getSocialStats } from "@/lib/social-stats";
import { isAppRequest } from "@/lib/is-app";
import { getCompetitionStandings, type StandingRow } from "@/lib/sports/api-football";
import { COMPETITIONS } from "@/lib/sports/competitions";
import { getBaremoPublico } from "@/lib/quiniela-liga/baremo";
import { T } from "@/components/EnApp";
import { createClient } from "@/lib/supabase/server";
import { SkeletonCard, SkeletonLista } from "@/components/Skeleton";

/** La portada es la URL que más señales recibe (ápice, http, enlaces de
 * redes): sin canónica propia, Google las trataba como versiones sueltas. */
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const MARQUEE = [
  "Culé",
  "LaLiga",
  "Champions",
  "Premier League",
  "Serie A",
  "Europa League",
  "Comunidad",
  "Debate",
];

/** Las tablas se cargan sin retrasar la foto y el título de portada. */
async function HomeStandings({ slug }: { slug: string }) {
  const competition = COMPETITIONS.find((c) => c.slug === slug);
  if (!competition) return null;
  const standings = await getCompetitionStandings(competition).catch(() => null) as StandingRow[] | null;
  if (!standings?.length) return null;
  return (
    <div>
      <div className="subhead">
        <h3>{competition.name}</h3>
        <Link href={`/liga/${slug}?v=tabla`}>Tabla completa →</Link>
      </div>
      <RailStandings slug={slug} standings={standings} />
    </div>
  );
}

export default async function Home() {
  // Con sesión, la portada va directa a lo suyo (31-oct, estilo FotMob): la
  // presentación grande es para quien llega por primera vez.
  // Las cifras sociales (con caché) arrancan a la vez que la sesión: solo se
  // esperan si no hay usuario, y entonces ya están casi listas.
  const statsP = getSocialStats();
  const [inApp, { data: { user } }] = await Promise.all([
    isAppRequest(),
    createClient().then((supabase) => supabase.auth.getUser()),
  ]);
  const stats = user ? null : await statsP;
  const fecha = new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const hoy = fecha.charAt(0).toUpperCase() + fecha.slice(1);

  return (
    <main className="page portada">
      {user ? (
        <section className="section" style={{ paddingTop: 24, paddingBottom: 0 }}>
          <div className="wrap ios__cab">
            <h1 className="ios__titulo">Hoy</h1>
            <p className="ios__sub">{hoy}</p>
          </div>
        </section>
      ) : (
      <section className="hero">
        <div className="hero__bgphoto">
          <Image
            src="/branding/retrato.png"
            alt="Reinaldo con la camiseta del FC Barcelona"
            width={1509}
            height={2000}
            priority
            // El tamaño al que se PINTA (ver .hero__bgphoto): sin esto el
            // navegador asumía 1509 px y en pantallas retina bajaba la versión
            // de 3840 px. Era el elemento principal de la portada y tardaba
            // 4,8 s en móviles reales (Speed Insights, 13-oct).
            sizes="(max-width: 960px) 100vw, min(680px, 52vw)"
          />
        </div>
        <div className="hero__scrim" />
        <div className="hero__badge">@SoyReinaldoR</div>

        <div className="wrap">
          <div className="hero__content">
            <p className="eyebrow hero__eyebrow">
              LaLiga, Champions, Premier y más — en directo
            </p>
            <h1 className="hero__title">
              El fútbol,
              <br />
              en vivo<span className="dot">.</span>
            </h1>
            <p className="hero__lede">
              Marcadores minuto a minuto, estadísticas y clasificación de las
              grandes ligas y competiciones europeas — contado desde la pasión
              de <strong style={{ color: "var(--text)" }}>@SoyReinaldoR</strong>.
            </p>
            <div className="hero__actions">
              <Link href="/liga/laliga" className="btn btn--accent">
                Ver LaLiga <span className="arr">→</span>
              </Link>
              <Link href="/liga/champions" className="btn btn--ghost">
                Ver Champions <span className="arr">→</span>
              </Link>
            </div>
            {/* La quiniela, a mano desde arriba (16-oct, pedido del dueño): su
                bloque grande queda muy abajo en la portada. */}
            <Link href="/adivina" className="hero__quiniela">
              <span aria-hidden><Trophy className="ico-txt" aria-hidden /></span> <T>Juega a Adivina el marcador gratis</T>{" "}
              <span className="arr">→</span>
            </Link>

            <div className="stats">
              <div className="stat">
                <div className="stat__num">{stats?.total_followers}</div>
                <div className="stat__lbl">Seguidores</div>
              </div>
              <div className="stat">
                <div className="stat__num">
                  {stats?.ig_views_monthly.replace(/^\+/, "")}
                </div>
                <div className="stat__lbl">Visualizaciones/mes</div>
              </div>
              <div className="stat">
                <div className="stat__num">
                  5<span>+</span>
                </div>
                <div className="stat__lbl">Plataformas</div>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      <section className="section" style={{ paddingTop: user ? 20 : 44, paddingBottom: 10 }}>
        <div className="wrap">
          {/* Tu equipo, a todo el ancho (15-dic, pedido del dueño): así la
              columna de la derecha (tablas, noticias) arranca a la altura de
              los partidos de hoy. Los tres bloques son solo para quien tiene
              sesión. */}
          {user && (
            <div className="home-feed__top">
              <Suspense fallback={<SkeletonCard />}>
                <CabeceraPersonal id={user.id} />
              </Suspense>
              <Suspense fallback={null}>
                <BienvenidaPasos />
              </Suspense>
              <Suspense fallback={null}>
                <RetosPendientes />
              </Suspense>
            </div>
          )}
          <div className="home-feed">
            <div className="home-feed__main">
              <Suspense fallback={<SkeletonLista filas={6} etiqueta="Cargando partidos…" />}>
                <HomeScoreboard />
              </Suspense>
              {/* Su opinión, la de la afición y los análisis: lo propio de la
                  web, que no tiene cualquier marcador (auditoría de AdSense
                  del 21-nov: «la portada parece automática»). */}
              <Suspense fallback={<SkeletonCard />}>
                <HomeReinaldo />
              </Suspense>
              <Suspense fallback={null}>
                <HomeEncuestas />
              </Suspense>
              {/* El reto del día y tu racha (25-nov): la razón para volver
                  cada día. Se pinta en el navegador (día de Madrid). */}
              <RetoDelDia enPortada />
              <HomeAnalysisCard saltar={1} />
            </div>

            <aside className="home-feed__side">
              <Suspense fallback={<SkeletonLista filas={5} etiqueta="Cargando la clasificación…" />}>
                <HomeStandings slug="laliga" />
              </Suspense>
              <Suspense fallback={<SkeletonLista filas={5} etiqueta="Cargando la clasificación…" />}>
                <HomeStandings slug="premier" />
              </Suspense>
              {/* Adivina el marcador, encima de las noticias (15-dic, pedido del
                  dueño; antes iba abajo, junto al café). Los fichajes salieron
                  de aquí: fuera del mercado no llaman la atención. */}
              {/* Con sesión ya está «Tu jornada» arriba: aquí sobraría (15-dic). */}
              {!user && (
                <Suspense fallback={null}>
                  <HomePromoQuiniela compacta />
                </Suspense>
              )}
              <Suspense fallback={null}>
                <NewsCard />
              </Suspense>
            </aside>
          </div>
        </div>
      </section>

      {/* MESSI VS RONALDO a la izquierda; quiniela y café apilados a la
          derecha, a la misma altura (3-nov). En el móvil, una debajo de otra. */}
      <section className="section" style={{ paddingTop: 24, paddingBottom: 8 }}>
        <div className={`wrap home-duo${inApp ? " home-duo--solo" : ""}`}>
          <Suspense fallback={null}>
            <GoatsCard enlace />
          </Suspense>
          {/* En la app no se dona (las tiendas no lo dejan): fuera la tarjeta. */}
          {!inApp && (
            <div className="home-duo__col">
              <div className="panel home-cafe" id="cafe">
                <p className="eyebrow">Apoya el proyecto</p>
                <h2 className="feat__title" style={{ fontSize: "clamp(1.7rem, 3.4vw, 2.6rem)", marginTop: 4 }}>
                  Invítame a un café.
                </h2>
                <p className="home-cafe__p">
                  Tu donación ayuda a mantener viva la web, las ligas y el
                  contenido. Sin obligaciones — lo que tú quieras.
                </p>
                <DonationBlock />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* MARQUEE */}
      <div className="marquee" aria-hidden>
        <div className="marquee__track">
          {[...MARQUEE, ...MARQUEE].map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </div>
      </div>

      {/* Las tablas viven ahora en los rails del feed de 3 columnas de
          arriba (LaLiga izquierda, Premier derecha) — la antigua sección
          "La tabla, en corto" se retiró para no duplicarlas. */}

      {/* FEATURES */}
      <section className="section">
        <div className="wrap">
          <div className="feat__head">
            <div>
              <p className="eyebrow">Explora</p>
              <h2 className="feat__title">Qué hacemos.</h2>
            </div>
          </div>
          <div className="cards cards--2">
            <Link href="/redes" className="card">
              <div>
                <p className="card__tag">@SoyReinaldoR</p>
                <h3 className="card__h">Redes</h3>
                <p className="card__p">
                  YouTube, Instagram, TikTok, Facebook y Threads. Todo mi
                  contenido en un sitio.
                </p>
              </div>
              <span className="card__go">
                Sígueme <span className="arr">→</span>
              </span>
            </Link>

            <Link href="/camisetas" className="card">
              <div>
                <p className="card__tag">Tienda partner</p>
                <h3 className="card__h">Camisetas</h3>
                <p className="card__p">
                  Camisetas de fútbol con tu código{" "}
                  <strong style={{ color: "var(--accent)" }}>REY15</strong> de
                  descuento.
                </p>
              </div>
              <span className="card__go">
                Ver tienda <span className="arr">→</span>
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* COMUNIDAD */}
      <section className="comu">
        <div className="wrap section">
          <div className="feat__head">
            <div>
              <p className="eyebrow">Únete</p>
              <h2 className="feat__title">Los conos.</h2>
            </div>
          </div>
          <div className="comu__grid">
            <div className="join">
              <div className="join__top">
                <span className="join__icon">
                  <WhatsAppLogo className="h-6 w-6" />
                </span>
                <span className="join__count">Grupo · WhatsApp</span>
              </div>
              <div>
                <h3 className="join__h">Los conos de WhatsApp</h3>
                <p className="join__p">
                  Charla diaria sobre fútbol con el resto de culés. Avisos de
                  directos y debate en tiempo real.
                </p>
              </div>
              <a
                href="https://chat.whatsapp.com/Hgw7vhK85i13E8aLxGTlIQ?mode=gi_t"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--accent"
              >
                Unirme <span className="arr">→</span>
              </a>
            </div>

            <div className="join">
              <div className="join__top">
                <span className="join__icon">
                  <InstagramLogo className="h-6 w-6" />
                </span>
                <span className="join__count">+3.200 conos</span>
              </div>
              <div>
                <h3 className="join__h">Canal de Instagram</h3>
                <p className="join__p">
                  Avisos exclusivos, encuestas y contenido directo en tu
                  Instagram. Sin saturar el feed.
                </p>
              </div>
              <a
                href="https://www.instagram.com/channel/AbbBGATt0sCKBXEn/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--accent"
              >
                Unirme <span className="arr">→</span>
              </a>
            </div>
          </div>
        </div>
      </section>

    </main>
  );
}

async function HomePromoQuiniela({ compacta = false }: { compacta?: boolean }) {
  const baremo = await getBaremoPublico();
  return (
    <Link href="/adivina" className={`panel promopanel${compacta ? " promopanel--compacta" : ""}`}>
      <p className="eyebrow"><Trophy className="ico-txt" aria-hidden /> Nuevo · Gratis</p>
      <h2
        className="feat__title"
        style={{ fontSize: compacta ? "1.6rem" : "clamp(1.7rem, 3.4vw, 2.6rem)", marginTop: 4 }}
      >
        <T>Adivina el marcador de LaLiga.</T>
      </h2>
      <p
        style={{
          color: "var(--text-dim)",
          maxWidth: 560,
          marginTop: 10,
          lineHeight: 1.5,
        }}
      >
        <T>Adivina cada jornada, marcador exacto</T>{" "}
        <b style={{ color: "var(--text)" }}>{baremo.exacto} pts</b>, y
        compite en la clasificación pública. Sin código: entras de un
        toque y a jugar.
      </p>
      <span className="btn btn--accent" style={{ marginTop: 18 }}>
        Jugar gratis <span className="arr">→</span>
      </span>
    </Link>
  );
}

async function CabeceraPersonal({ id }: { id: string }) {
  // La consulta de la jornada corre en paralelo al calendario del equipo.
  void cargarJornada(id);
  const modoA = await modoMiEquipo() === "A";
  // En el ordenador (15-dic, pedido del dueño): tu equipo a la izquierda, al
  // ancho de los partidos, y «Tu jornada» a la derecha, sobre las tablas,
  // siempre completa. En el móvil, apilados: si juega tu equipo, primero él
  // y la jornada en una línea; si no, al revés.
  const equipo = (
    <div className="top-equipo">
      <Suspense fallback={null}><MiEquipoCard /></Suspense>
    </div>
  );
  const jornada = (
    <div className="top-jornada">
      {modoA && (
        <div className="solo-movil">
          <Suspense fallback={null}><TuJornada id={id} compacta /></Suspense>
        </div>
      )}
      <div className={modoA ? "solo-escritorio" : undefined}>
        <Suspense fallback={null}><TuJornada id={id} compacta={false} /></Suspense>
      </div>
    </div>
  );
  return modoA ? <>{equipo}{jornada}</> : <>{jornada}{equipo}</>;
}
