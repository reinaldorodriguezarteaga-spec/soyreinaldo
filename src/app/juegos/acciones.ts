"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { clienteServicio } from "@/lib/quiniela-liga/jornada-datos";
import { numeroDelDia } from "@/lib/juegos/diario";
import { MAX_PUNTOS, NIVELES, type JuegoRanking, type Nivel } from "@/lib/juegos/niveles";
import { insigniasJuegos, insigniasNuevas, type FilaJuego, type Insignia } from "@/lib/juegos/insignias";

const JUEGOS: JuegoRanking[] = ["equipo", "jugador", "tikitaka", "leyenda", "masomenos", "top10", "ahorcado", "misterioso", "escudo", "foto", "agrupa", "cronologia"];

/**
 * Apunta los puntos del reto del día en el ranking (migración 085). Solo con
 * sesión, solo el reto de hoy (o el de ayer, por si se acabó pasada la
 * medianoche) y con el tope de puntos de cada juego. Cuenta la primera
 * partida; en ¿Más o menos?, la mejor del día.
 */
export async function guardarResultado(datos: {
  juego: JuegoRanking;
  dia: number;
  nivel: Nivel;
  puntos: number;
}): Promise<
  { ok: true; nuevo: boolean; racha: number; insignias: Insignia[] } | { ok: false; error: "sesion" | "invalido" | "error" }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "sesion" };

  const hoy = numeroDelDia();
  const puntos = Math.round(datos.puntos);
  if (
    !JUEGOS.includes(datos.juego) ||
    !(datos.nivel in NIVELES) ||
    !(datos.dia === hoy || datos.dia === hoy - 1) ||
    !Number.isFinite(puntos) ||
    puntos < 0 ||
    puntos > MAX_PUNTOS[datos.juego]
  ) {
    return { ok: false, error: "invalido" };
  }

  const db = clienteServicio();
  if (!db) return { ok: false, error: "error" };
  const fila = { user_id: user.id, juego: datos.juego, dia: datos.dia, nivel: datos.nivel, puntos };
  const { data: suyas } = await db
    .from("juego_resultados")
    .select("juego, dia, nivel, puntos")
    .eq("user_id", user.id)
    .returns<(FilaJuego & { puntos: number })[]>();
  const previa = (suyas ?? []).find((f) => f.juego === datos.juego && f.dia === datos.dia);
  const racha = async () => ((await supabase.rpc("juegos_mi_racha", { p_hoy: hoy })).data as number | null) ?? 0;
  if (previa && (datos.juego !== "masomenos" || previa.puntos >= puntos)) {
    return { ok: true, nuevo: false, racha: await racha(), insignias: [] };
  }
  const { error } = await db.from("juego_resultados").upsert(fila, { onConflict: "user_id,juego,dia" });
  if (error) return { ok: false, error: "error" };
  revalidatePath("/juegos/ranking");
  // Insignias que da esta partida («el mejor del día» se decide al cerrar el día).
  const antes = suyas ?? [];
  const despues = [...antes.filter((f) => f !== previa), fila];
  return { ok: true, nuevo: true, racha: await racha(), insignias: insigniasNuevas(insigniasJuegos(antes), insigniasJuegos(despues)) };
}

/** Racha de quien tiene sesión (migración 090) y si ya jugó hoy; sin
 * sesión, null y la web usa la del navegador. */
export async function miRacha(): Promise<{ racha: number; hoy: boolean } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const hoy = numeroDelDia();
  const [{ data: racha }, { count }] = await Promise.all([
    supabase.rpc("juegos_mi_racha", { p_hoy: hoy }),
    supabase.from("juego_resultados").select("dia", { count: "exact", head: true }).eq("user_id", user.id).eq("dia", hoy),
  ]);
  return { racha: (racha as number | null) ?? 0, hoy: (count ?? 0) > 0 };
}

/** Insignias de los juegos de quien tiene sesión (todas, con su progreso);
 * sin sesión, null. */
export async function misInsignias(): Promise<Insignia[] | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const db = clienteServicio();
  if (!user || !db) return null;
  const [{ data: filas }, { data: ganados }] = await Promise.all([
    db.from("juego_resultados").select("juego, dia, nivel").eq("user_id", user.id).returns<FilaJuego[]>(),
    db.rpc("juegos_dias_ganados", { p_user: user.id, p_hoy: numeroDelDia() }),
  ]);
  return insigniasJuegos(filas ?? [], (ganados as number | null) ?? 0);
}

/**
 * Cuenta un reto del día terminado SIN cuenta (migración 125): solo el
 * número por día y juego, nada de la persona. El navegador lo manda una vez
 * por reto (ver `CierreJuego`).
 */
export async function contarPartidaSinCuenta(datos: { juego: JuegoRanking; dia: number }): Promise<void> {
  const hoy = numeroDelDia();
  if (!JUEGOS.includes(datos.juego) || !(datos.dia === hoy || datos.dia === hoy - 1)) return;
  const db = clienteServicio();
  if (!db) return;
  await db.rpc("juego_contar_anonima", { p_juego: datos.juego, p_dia: datos.dia });
}
