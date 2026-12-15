import { destinoAcceso } from "@/lib/destino-acceso";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// "/adivina" (antes /quiniela-liga y /quiniela-champions, renombradas el
// 25-nov-2026) cubre también "/adivina-champions". "/quiniela" se queda por
// los enlaces viejos, que next.config redirige.
const PROTECTED_PREFIXES = ["/quiniela", "/adivina"];

// Excepciones bajo prefijos protegidos: páginas que NO requieren login (la
// gente debe poder leerlas antes de registrarse). El ranking de la quiniela
// de clubes es público de gancho; las reglas también — hay que poder leerlas
// antes de decidir si unirse, y sirven de referencia pública para cortar
// disputas — pronosticar sí exige login.
const PUBLIC_EXCEPTIONS = [
  "/quiniela/puntos",
  // El SELECTOR de quinielas es la puerta de entrada: la portada enlaza aquí
  // con "Jugar gratis" y hasta el 23-ago rebotaba al login, así que el
  // visitante nuevo se estrellaba contra un muro (y Google lo veía como una
  // redirección, sin indexarlo). La página ya trata al anónimo —le enseña la
  // liga pública y su propio botón de registro— y la BD también (migración
  // 048). Solo faltaba esta excepción: la entrada caía en el prefijo
  // protegido sin quererlo.
  "/adivina",
  "/adivina/ranking",
  "/adivina/reglas",
  // La de la Champions (21-oct) trata al anónimo ella sola: ve partidos y
  // clasificación, y pronosticar le pide entrar.
  "/adivina-champions",
];

const PENDING_INVITE_COOKIE = "pending_invite";
// El código solo puede sobrevivir 30 min — suficiente para completar email
// confirmation o un flow OAuth, pero no eternamente.
const PENDING_INVITE_MAX_AGE = 60 * 30;
const INVITE_CODE_RE = /^[A-Z0-9_-]{1,32}$/;

// Los códigos PKCE de GoTrue son UUIDs.
const AUTH_CODE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// La noche del 27–28-ago-2026 un incidente de Supabase ("Increased response
// times") dejó getUser() colgado y Vercel mata el middleware edge a los 25 s:
// 504 en toda la web para usuarios con sesión (los anónimos no llevan cookie,
// getUser no toca la red y no lo notaban). Cada llamada de red del middleware
// va acotada: sin veredicto a tiempo se degrada a anónimo, salvo /admin y los
// prefijos protegidos, que cierran a /login (fail-closed).
const SUPABASE_TIMEOUT_MS = 5_000;

// Sentinela para distinguir "venció el timeout" de un resultado real: en
// /admin el timeout manda a /login, pero un no-admin de verdad manda a la raíz.
const TIMED_OUT = Symbol("timed-out");

async function withTimeout<T>(
  promise: PromiseLike<T>,
): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), SUPABASE_TIMEOUT_MS);
      }),
    ]);
  } catch {
    // Un fallo de red tampoco da veredicto: mismo trato que el timeout.
    return TIMED_OUT;
  } finally {
    clearTimeout(timer);
  }
}

export async function updateSession(request: NextRequest) {
  // GoTrue valida el redirect_to contra su allow-list; si no pasa, cae al
  // Site URL (la raíz) y el usuario aterriza en /?code=... donde nadie canjea
  // el código → no se crea la sesión (Google "no funciona"). Reenviamos el
  // código a /auth/callback, que hace el exchange. Conservamos el resto de
  // query params por si GoTrue algún día respeta el ?redirect=.
  {
    const authCode = request.nextUrl.searchParams.get("code");
    if (
      authCode &&
      AUTH_CODE_RE.test(authCode) &&
      request.nextUrl.pathname !== "/auth/callback"
    ) {
      const url = request.nextUrl.clone();
      url.pathname = "/auth/callback";
      return NextResponse.redirect(url);
    }
    // Idem para errores de GoTrue (enlace caducado, etc.) que caen en la raíz.
    if (
      request.nextUrl.pathname === "/" &&
      request.nextUrl.searchParams.has("error") &&
      request.nextUrl.searchParams.has("error_description")
    ) {
      const url = request.nextUrl.clone();
      url.pathname = "/auth/callback";
      return NextResponse.redirect(url);
    }
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getClaims (17-oct): verifica el JWT en local con la clave pública del
  // proyecto (ES256) y solo va a Auth si hay que renovar la sesión. Antes,
  // getUser hacía un viaje a Auth en CADA petición con sesión (~150 ms).
  const authResult = await withTimeout(supabase.auth.getClaims());
  if (authResult === TIMED_OUT) {
    console.error(
      `[middleware] supabase.auth.getClaims() sin respuesta en ${SUPABASE_TIMEOUT_MS} ms (${request.nextUrl.pathname})`,
    );
  }
  const sub = authResult === TIMED_OUT ? null : authResult.data?.claims?.sub;
  const user = sub ? { id: sub } : null;

  const pathname = request.nextUrl.pathname;

  // Cuando alguien aterriza en /unirse/CODE guardamos el código en cookie
  // para que sobreviva al flow de signup/login (Supabase a veces se come el
  // ?redirect=... en la confirmación por email u OAuth).
  const inviteMatch = pathname.match(/^\/unirse\/([^/]+)/);
  if (inviteMatch) {
    const code = decodeURIComponent(inviteMatch[1]).toUpperCase();
    if (INVITE_CODE_RE.test(code)) {
      supabaseResponse.cookies.set(PENDING_INVITE_COOKIE, code, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: PENDING_INVITE_MAX_AGE,
        path: "/",
      });
    }
  }

  // Si llegan a /quiniela con una invitación pendiente, los mandamos a la
  // página de confirmación con el código ya cargado. El acceptInvite final
  // limpia la cookie.
  if (user && pathname === "/quiniela") {
    const pendingCode = request.cookies.get(PENDING_INVITE_COOKIE)?.value;
    if (pendingCode && INVITE_CODE_RE.test(pendingCode)) {
      const url = request.nextUrl.clone();
      url.pathname = `/unirse/${pendingCode}`;
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  // /admin se corta AQUÍ, no en el layout: Next renderiza layout y página en
  // paralelo, así que el redirect() del layout dispara cuando el HTML de la
  // página ya está saliendo por el stream (status 200 + meta refresh). Un
  // curl anónimo se llevaba el payload RSC entero de cualquier página admin;
  // la RLS limitaba el daño, pero el corte real tiene que ser previo al render.
  if (pathname.startsWith("/admin")) {
    if (!user) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("redirect", destinoAcceso(pathname + request.nextUrl.search));
      return NextResponse.redirect(url);
    }
    const profileResult = await withTimeout(
      supabase.from("profiles").select("is_admin").eq("id", user.id).single(),
    );
    if (profileResult === TIMED_OUT) {
      console.error(
        `[middleware] consulta a profiles sin respuesta en ${SUPABASE_TIMEOUT_MS} ms (${pathname})`,
      );
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("redirect", destinoAcceso(pathname + request.nextUrl.search));
      return NextResponse.redirect(url);
    }
    if (!profileResult.data?.is_admin) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  const isProtected =
    PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix)) &&
    !PUBLIC_EXCEPTIONS.includes(pathname);

  if (isProtected && !user) {
    if (pathname === "/adivina/partidos/imagen") {
      return new NextResponse(null, { status: 401, headers: { "Cache-Control": "private, no-store" } });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("redirect", destinoAcceso(pathname + request.nextUrl.search));
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
