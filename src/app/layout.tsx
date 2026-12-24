import type { Metadata } from "next";
import Script from "next/script";
import { SCRIPT_TEMA } from "@/lib/tema";
import { SCRIPT_BARRA } from "@/lib/barra";
import { SCRIPT_NAVIDAD } from "@/lib/navidad";
import Nieve from "@/components/Nieve";
import localFont from "next/font/local";
import Header, { type FavoriteNavItem } from "@/components/Header";
import BarraInferior from "@/components/BarraInferior";
import Footer from "@/components/Footer";
import Gestures from "@/components/Gestures";
import CookieConsent from "@/components/CookieConsent";
import InstallBanner from "@/components/InstallBanner";
import PuenteAvisosApp from "@/components/PuenteAvisosApp";
import AnunciosApp from "@/components/AnunciosApp";
import PuenteWidget from "@/components/PuenteWidget";
import { Analytics } from "@vercel/analytics/next";
import { VelocidadReal } from "@/components/VelocidadReal";
import { createClient } from "@/lib/supabase/server";
import { isAppRequest } from "@/lib/is-app";
import { getCompetitionFixturesWindow, isLive } from "@/lib/sports/api-football";
import { COMPETITIONS, COMPETITIONS_BY_SLUG } from "@/lib/sports/competitions";
import "./globals.css";

/** El favorito no guarda si el equipo es selección, pero su ficha cuelga
 * de una competición: si es de selecciones (o el Mundial), lo es. */
function esSeleccion(linkPath: string): boolean {
  const slug = linkPath.split("/")[2] ?? "";
  return slug === "mundial" || COMPETITIONS_BY_SLUG[slug]?.region === "Selecciones";
}

/** Escudo, cara o logo de un favorito, de la CDN de API-Football. */
function imagenFavorito(kind: string, ref: string): string | null {
  const base = "https://media.api-sports.io/football";
  if (kind === "team") return `${base}/teams/${ref}.png`;
  if (kind === "player") return `${base}/players/${ref}.png`;
  const liga = COMPETITIONS_BY_SLUG[ref]?.leagueId;
  return liga ? `${base}/leagues/${liga}.png` : null;
}
import SelectorFavoritos from "@/components/SelectorFavoritos";
import { hayPartidoEnJuego } from "@/lib/sports/directo";
import DirectoReinaldo from "@/components/DirectoReinaldo";
import { EnAppProvider } from "@/components/EnApp";
import Actividad from "@/components/Actividad";
import ChatBurbuja from "@/components/chat/ChatBurbuja";

/**
 * Google AdSense (Auto Ads) — monetización del sitio. Todo queda apagado
 * (cero scripts de Google, cero banner de cookies) hasta que exista
 * NEXT_PUBLIC_ADSENSE_CLIENT_ID en el entorno (ver .env.local.example). En
 * cuanto se configure, Google inserta anuncios automáticamente por todo el
 * sitio — hace falta ADEMÁS activar "Auto ads" para este sitio en el panel
 * de AdSense (dashboard → Anuncios → Por sitio), esto solo carga el script.
 */
const ADSENSE_CLIENT_ID = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;

// Fuentes dentro del proyecto (13-dic): con next/font/google, Vercel las
// descargaba en cada compilación y dos despliegues a producción seguidos
// fallaron porque no llegó a bajarlas ("Can't resolve
// '@vercel/turbopack-next/internal/font/google/font'"). Son los mismos
// archivos de Google Fonts (subset latin, licencia OFL), ahora en
// src/app/fonts. Archivo es variable: un solo archivo para todos los pesos.
const saira = localFont({
  variable: "--font-saira",
  src: [
    { path: "./fonts/saira-condensed-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/saira-condensed-800.woff2", weight: "800", style: "normal" },
    { path: "./fonts/saira-condensed-900.woff2", weight: "900", style: "normal" },
  ],
  display: "swap",
  fallback: ["Arial Narrow", "sans-serif"],
});

const archivo = localFont({
  variable: "--font-archivo",
  src: [{ path: "./fonts/archivo-latin.woff2", weight: "100 900", style: "normal" }],
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Soy Reinaldo — Fútbol con Reinaldo",
  description:
    "Fútbol en directo con Reinaldo Rodríguez (@SoyReinaldoR): marcadores, calendario y clasificaciones de LaLiga, Champions, Premier, Serie A y Ligue 1, más Adivina el marcador gratis y análisis propios.",
  // La web vive en www — el ápice redirige. Con el ápice aquí, cada canónica
  // y cada URL de OpenGraph apuntaba a una dirección que rebota.
  metadataBase: new URL("https://www.soyreinaldo.com"),
  // Canónica por defecto (27-nov-2026): la propia ruta, sin parámetros. Search
  // Console avisó de «Duplicada: el usuario no ha indicado ninguna versión
  // canónica»: perfiles, retos, /estadios, /terminos… no la llevaban, y las
  // variantes con ?parámetros contaban como duplicadas. «./» se resuelve con
  // la ruta de cada página; las que fijan la suya la sobrescriben.
  alternates: { canonical: "./" },
  applicationName: "Soy Reinaldo",
  appleWebApp: {
    capable: true,
    title: "SoyReinaldo",
    statusBarStyle: "black-translucent",
  },
  // Franja nativa de Safari en iPhone para abrir o descargar la app de iOS.
  // Safari la esconde solo donde la app no se vende.
  itunes: { appId: "6822903408" },
  formatDetection: {
    telephone: false,
  },
  // Verificación de propiedad de AdSense (método "Etiqueta meta") — señal
  // extra además del script y de /ads.txt, por si el rastreador tropieza
  // con la redirección apex→www al verificar.
  other: ADSENSE_CLIENT_ID
    ? { "google-adsense-account": ADSENSE_CLIENT_ID }
    : {},
};

export const viewport = {
  themeColor: "#0B0D12",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // El indicador del directo llega de forma independiente: si el cron falla,
  // sus consultas de respaldo no bloquean todas las páginas de la web.
  const hasLiveMatch = hayPartidoEnJuego().then((vivo) =>
    vivo != null
      ? vivo
      : Promise.all(COMPETITIONS.map((c) => getCompetitionFixturesWindow(c)))
          .then((windows) => windows.some((w) => w.some(isLive)))
          .catch(() => false),
  ).catch(() => false);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Dentro de la app nativa: sin anuncios (AdSense no se permite dentro de
  // una app y Apple exigiría el permiso de rastreo), y por tanto sin banner
  // de cookies; sin la franja de "instalar la web como app", que dentro de
  // la app no tiene sentido (App Store, 14-oct-2026).
  const inApp = await isAppRequest();
  const anuncios = !!ADSENSE_CLIENT_ID && !inApp;

  // Perfil y favoritos en paralelo; el indicador del directo se resuelve
  // aparte, dentro de las pastillas de la cabecera.
  const [perfilRes, favoritosRes] = await Promise.all([
    user
      ? supabase.from("profiles").select("is_admin, favoritos_elegidos_at, permisos, username").eq("id", user.id).single()
      : Promise.resolve({ data: null }),
    user
      ? supabase
          .from("user_favorites")
          .select("kind, ref_id, label, link_path")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: null }),
  ]);
  const profile = perfilRes.data as {
    is_admin: boolean | null;
    favoritos_elegidos_at: string | null;
    permisos: string[] | null;
    username: string | null;
  } | null;
  // Para el atajo "Admin" en el menú de usuario — evita que quien no sea
  // admin vea enlaces a páginas que igualmente le rechazaría /admin/layout.tsx.
  const isAdmin = !!profile?.is_admin;
  // Permisos por sección (migración 087): sus atajos en el menú de usuario.
  const permisos = isAdmin ? [] : (profile?.permisos ?? []);
  // ¿Le falta pasar por el selector de favoritos? (migración 067)
  const pedirFavoritos = !!profile && !profile.favoritos_elegidos_at;
  // Favoritos del usuario para el desplegable del header.
  // Hay favoritos repetidos de antes (misma liga dos veces): uno de cada.
  const vistos = new Set<string>();
  const favorites: FavoriteNavItem[] = (
    (favoritosRes.data ?? []) as { kind: string; ref_id: string; label: string; link_path: string }[]
  )
    .filter((row) => !vistos.has(row.link_path) && !!vistos.add(row.link_path))
    .map((row) => ({
      kind: row.kind as FavoriteNavItem["kind"],
      label: row.label,
      linkPath: row.link_path,
      imagen: imagenFavorito(row.kind, row.ref_id),
      seleccion: row.kind === "team" && esSeleccion(row.link_path),
    }));

  return (
    <html
      lang="es"
      className={`${saira.variable} ${archivo.variable} h-full antialiased`}
      // El script del tema pone data-tema antes de hidratar.
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        {/* Tema claro u oscuro antes de pintar (15-dic): sin parpadeo. */}
        <Script id="tema" strategy="beforeInteractive">{SCRIPT_TEMA}</Script>
        <Script id="barra" strategy="beforeInteractive">{SCRIPT_BARRA}</Script>
        <Script id="navidad" strategy="beforeInteractive">{SCRIPT_NAVIDAD}</Script>
        {anuncios && (
          <>
            {/* Consent Mode v2: todo denegado por defecto, ANTES de que
                cargue cualquier script de Google — RGPD/ePrivacy.
                CookieConsent.tsx actualiza esto ("consent","update",...)
                cuando el usuario elige. strategy="beforeInteractive": Next
                lo inyecta en el <head> del HTML inicial pase donde pase este
                componente en el árbol — tiene que ganarle la carrera al
                script de abajo. */}
            <Script id="consent-default" strategy="beforeInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){ dataLayer.push(arguments); }
                gtag('consent', 'default', {
                  ad_storage: 'denied',
                  ad_user_data: 'denied',
                  ad_personalization: 'denied',
                  analytics_storage: 'denied',
                  wait_for_update: 500
                });
              `}
            </Script>
            <Script
              id="adsbygoogle-init"
              async
              strategy="beforeInteractive"
              src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`}
              crossOrigin="anonymous"
            />
          </>
        )}
        <EnAppProvider enApp={inApp}>
        <Header
          initialUser={user}
          hasLiveMatch={hasLiveMatch}
          favorites={favorites}
          usuario={user ? profile?.username || user.id : null}
          isAdmin={isAdmin}
          permisos={permisos}
        />
        {/* En flujo normal, no fixed: aparece bajo el header sticky al
            cargar y se va con el scroll como cualquier otro contenido —
            nada compite con el banner de cookies, que sí es fixed abajo. */}
        {!inApp && <InstallBanner />}
        <DirectoReinaldo />
        {user && <Actividad />}
        {/* App 1.1: abrir el partido al tocar un aviso y refrescar el token. */}
        {inApp && <PuenteAvisosApp conSesion={!!user} />}
        {inApp && <PuenteWidget conSesion={!!user} />}
        {/* App 1.3: anuncios de AdMob (sin el plugin, no hace nada). */}
        {/* Sin anuncios para el admin (25-nov, pedido del dueño): además, tocar
            los propios anuncios va contra las normas de AdMob. */}
        {inApp && !isAdmin && <AnunciosApp />}
        {pedirFavoritos && (
          <SelectorFavoritos
            ligas={COMPETITIONS.map((c) => ({
              slug: c.slug,
              name: c.name,
              leagueId: c.leagueId,
              region: c.region,
            }))}
          />
        )}
        <Gestures />
        {children}
        <Footer enApp={inApp} />
        <BarraInferior />
        <Nieve />
        <ChatBurbuja conSesion={!!user} />
        </EnAppProvider>
        {anuncios && <CookieConsent />}
        {/* Vercel Web Analytics: visitas y páginas vistas sin cookies ni
            huella de usuario, así que no depende del banner de consentimiento.
            Hay que tenerlo activado además en el panel de Vercel. */}
        <Analytics />
        <VelocidadReal />
      </body>
    </html>
  );
}

