import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import {
  cuotaAgotada,
  enModoAhorro,
  isFinal,
  leerCuotaReal,
  teamFixturesLastCacheKey,
  type Fixture,
} from "@/lib/sports/api-football";
import { COMPETITIONS } from "@/lib/sports/competitions";
import { readCache } from "@/lib/sports/sports-cache";
import { BARCA_ID, cargarFicha } from "@/lib/cronica-ia/datos";
import { redactarBorrador } from "@/lib/cronica-ia/redactar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Borrador automático tras cada partido del Barça (pg_cron
 * `borrador-cronica`, cada 30 min, migraciones 123-124). Decisión del dueño
 * (12-dic-2026): Nemotron redacta con su voz un borrador en /admin/analisis
 * y le avisa por correo. NUNCA publica.
 *
 * Busca en el calendario del Barça ya guardado (`sports_cache`, pequeño) los
 * partidos terminados hace entre 2 h 30 min (notas y estadísticas ya
 * cerradas) y 36 h. Uno por vuelta.
 *
 * ?simular=1 → dice qué partido haría, sin llamar a nada.
 * ?ensayo=<fixtureId> → redacta ese partido y devuelve el texto SIN guardar.
 */
const DESDE_INICIO_MIN_MS = 150 * 60_000;
const DESDE_INICIO_MAX_MS = 36 * 3_600_000;
const MAX_INTENTOS = 3;
const AVISAR_A = "reinaldo_r@live.com";

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Las notas para el dueño van aquí, en el correo, y no dentro del artículo. */
const lista = (titulo: string, lineas: string[]) =>
  lineas.length ? `<p><strong>${titulo}</strong></p><ul>${lineas.map((l) => `<li>${escapar(l)}</li>`).join("")}</ul>` : "";

const competicionDe = (f: Fixture) => COMPETITIONS.find((c) => c.leagueId === f.league.id) ?? null;

export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Missing env vars" }, { status: 500 });
  const db = createClient(url, key, { auth: { persistSession: false } });
  const params = new URL(request.url).searchParams;
  const ensayo = Number(params.get("ensayo")) || null;

  const partidos = (await readCache<Fixture[]>(teamFixturesLastCacheKey(BARCA_ID, 20), 7 * 86_400)) ?? [];

  let fx: Fixture | undefined;
  if (ensayo) {
    fx = partidos.find((f) => f.fixture.id === ensayo);
    if (!fx) return NextResponse.json({ error: "Ese partido no está en los últimos del Barça" }, { status: 404 });
  } else {
    const ahora = Date.now();
    const candidatos = partidos.filter((f) => {
      const desde = ahora - Date.parse(f.fixture.date);
      return isFinal(f) && competicionDe(f) && desde >= DESDE_INICIO_MIN_MS && desde <= DESDE_INICIO_MAX_MS;
    });
    if (candidatos.length === 0) return NextResponse.json({ ok: true, pendiente: null });

    const { data: hechos } = await db
      .from("cronicas_ia")
      .select("fixture_id, article_id, intentos")
      .in("fixture_id", candidatos.map((f) => f.fixture.id));
    const estado = new Map((hechos ?? []).map((h) => [Number(h.fixture_id), h]));
    fx = candidatos.find((f) => {
      const h = estado.get(f.fixture.id);
      return !h || (!h.article_id && h.intentos < MAX_INTENTOS);
    });
    if (!fx) return NextResponse.json({ ok: true, pendiente: null });
    if (params.get("simular") === "1") {
      return NextResponse.json({ simulacion: true, pendiente: `${fx.teams.home.name}-${fx.teams.away.name} ${fx.fixture.date}` });
    }
  }

  const competicion = competicionDe(fx);
  if (!competicion) return NextResponse.json({ error: "Competición desconocida" }, { status: 422 });

  // Unas 3 llamadas a API-Football si la ficha no se ha visitado: con la
  // cuota justa, se deja para la siguiente vuelta.
  await leerCuotaReal();
  if (cuotaAgotada() || enModoAhorro()) {
    return NextResponse.json({ ok: true, pospuesto: "cuota justa" });
  }

  const id = fx.fixture.id;
  try {
    const ficha = await cargarFicha(fx, competicion);
    if (ficha.notasBarca.length === 0 && !ensayo) {
      // Las notas aún no han llegado: no cuenta como intento.
      return NextResponse.json({ ok: true, pospuesto: "sin notas todavía" });
    }

    // Ejemplos de SU voz: fuera los que redactó la IA (se imitaría a sí misma).
    const { data: deIA } = await db.from("cronicas_ia").select("article_id").not("article_id", "is", null);
    let consulta = db.from("articles").select("title, excerpt, body").not("published_at", "is", null);
    if (deIA?.length) consulta = consulta.not("id", "in", `(${deIA.map((a) => a.article_id).join(",")})`);
    const { data: ejemplos } = await consulta
      .order("published_at", { ascending: false })
      .limit(2);
    const borrador = await redactarBorrador(
      ficha,
      (ejemplos ?? []).map((e) => ({ titulo: e.title, extracto: e.excerpt, cuerpo: e.body })),
    );

    if (ensayo) return NextResponse.json({ ensayo: true, ficha, borrador });

    const { data: autor } = await db
      .from("articles")
      .select("author_id")
      .not("author_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const base = borrador.titulo
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 62);
    const { data: articulo, error } = await db
      .from("articles")
      .insert({
        // El id del partido al final: único sin tener que consultar.
        slug: `${base}-${id}`,
        title: borrador.titulo,
        excerpt: borrador.extracto,
        body: borrador.cuerpo,
        competition_slug: competicion.slug,
        fixture_id: id,
        team_id: BARCA_ID,
        author_id: autor?.author_id ?? null,
        published_at: null,
      })
      .select("id")
      .single();
    if (error) throw new Error(`guardar: ${error.message}`);

    await db.from("cronicas_ia").upsert({
      fixture_id: id,
      article_id: articulo.id,
      intentos: 1,
      dolares: borrador.dolares,
      error: null,
    });

    const enlace = `https://www.soyreinaldo.com/admin/analisis?editar=${articulo.id}`;
    if (process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails.send({
        from: "Soy Reinaldo <hola@soyreinaldo.com>",
        to: [AVISAR_A],
        subject: `Borrador listo: ${ficha.local} ${ficha.marcador} ${ficha.visitante}`,
        html: `
          <p>Ya tienes el borrador del análisis del <strong>${ficha.local} ${ficha.marcador} ${ficha.visitante}</strong>:</p>
          <p><strong>${borrador.titulo}</strong><br>${borrador.extracto}</p>
          <p><a href="${enlace}">Abrirlo en el panel</a></p>
          ${lista("Comprueba estas frases (no salen de los datos del partido):", borrador.avisos)}
          ${lista("Ideas por si quieres añadir tu opinión:", borrador.angulos)}
          <p style="color:#666;font-size:13px">Lo ha escrito Nemotron con los datos del partido. El texto va limpio: no hay nada que borrar. No se publica hasta que tú lo publiques.</p>`,
      });
    }
    return NextResponse.json({ ok: true, partido: id, articulo: articulo.id, dolares: borrador.dolares });
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : String(e);
    console.error("[borrador-cronica]", id, mensaje);
    if (!ensayo) {
      const { data: previo } = await db.from("cronicas_ia").select("intentos").eq("fixture_id", id).maybeSingle();
      await db.from("cronicas_ia").upsert({
        fixture_id: id,
        intentos: (previo?.intentos ?? 0) + 1,
        error: mensaje.slice(0, 500),
      });
    }
    return NextResponse.json({ ok: false, partido: id, error: mensaje }, { status: 500 });
  }
}
