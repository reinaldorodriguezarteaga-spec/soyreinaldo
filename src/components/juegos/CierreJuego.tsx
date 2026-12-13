"use client";
import { Flame } from "lucide-react";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { momentoBueno } from "@/lib/app-nativa";
import BotonCompartir from "@/components/BotonCompartir";
import CompartirImagen from "@/components/CompartirImagen";
import { contarPartidaSinCuenta, guardarResultado } from "@/app/juegos/acciones";
import type { Insignia } from "@/lib/juegos/insignias";
import { NIVELES, NOMBRE_JUEGO, type JuegoRanking, type Nivel } from "@/lib/juegos/niveles";
import { apuntarDia, rachaLocal } from "@/lib/juegos/racha";
import { rutaDelJuego } from "@/lib/juegos/reto-del-dia";

/**
 * Final de partida común a los juegos: puntos, apunte en el ranking (solo el
 * reto del día) y la imagen del resultado para compartir en redes.
 *
 * Racha (23-oct): cada reto del día terminado suma un día; con sesión manda la
 * de la base de datos, sin ella la de este navegador.
 */
export default function CierreJuego({
  juego,
  dia,
  nivel,
  puntos,
  resultado,
  extra,
  sinCompartirTexto = false,
}: {
  juego: JuegoRanking;
  /** Número del reto del día; null en práctica (no cuenta para el ranking). */
  dia: number | null;
  nivel: Nivel;
  puntos: number;
  /** Línea corta para la imagen: «🟥🟩 2/5», «7/9», «racha 12». */
  resultado: string;
  /** Datos del avance de la imagen (casillas del tiki-taka, once de leyenda). */
  extra?: Record<string, string>;
  /** El juego ya tiene su botón de compartir texto (AccionesFinal). */
  sinCompartirTexto?: boolean;
}) {
  const [estado, setEstado] = useState<"guardando" | "nuevo" | "ya" | "sesion" | "nada" | "error">(dia ? "guardando" : "nada");
  const [racha, setRacha] = useState(0);
  const [nuevas, setNuevas] = useState<Insignia[]>([]);
  const enviado = useRef(false);

  useEffect(() => {
    if (!dia || enviado.current) return;
    enviado.current = true;
    apuntarDia(dia);
    const local = rachaLocal(dia).racha;
    guardarResultado({ juego, dia, nivel, puntos })
      .then((r) => {
        setEstado(r.ok ? (r.nuevo ? "nuevo" : "ya") : r.error === "sesion" ? "sesion" : "error");
        setRacha(r.ok ? Math.max(r.racha, 1) : local);
        if (r.ok) setNuevas(r.insignias);
        if (!r.ok && r.error === "sesion") contarSinCuenta(juego, dia);
        // App 1.4: reto del día nuevo y con puntos = buen momento para pedir
        // la valoración de la tienda (lib/app-nativa.ts decide si toca).
        if (r.ok && r.nuevo && puntos > 0) momentoBueno();
      })
      .catch(() => {
        setEstado("error");
        setRacha(local);
      });
  }, [juego, dia, nivel, puntos]);

  const q = new URLSearchParams({ j: juego, n: nivel, p: String(puntos), r: resultado.slice(0, 40), ...(dia ? { d: String(dia) } : {}), ...(extra ?? {}) });
  // Para pegar en WhatsApp o en X, estilo Wordle (25-nov): el resultado con
  // sus cuadritos, la racha si ya hay y el enlace al juego (lo añade
  // CompartirImagen detrás).
  const url = `https://www.soyreinaldo.com${rutaDelJuego(juego)}`;
  const texto = [
    `${NOMBRE_JUEGO[juego]}${dia ? ` #${dia}` : ""}: ${resultado} · ${puntos} pts`,
    ...(racha > 1 ? [`🔥 ${racha} días de racha`] : []),
  ].join("\n");

  return (
    <div className="jc">
      <div className="jc__puntos">
        <b>{puntos}</b>
        <span>{puntos === 1 ? "punto" : "puntos"} · {NIVELES[nivel].nombre}</span>
      </div>
      {racha > 0 && (
        <p className="jc__racha">
          {racha === 1 ? (
            <><Flame className="ico-txt" aria-hidden /> Primer día de racha: vuelve mañana y súmale otro.</>
          ) : (
            <>
              <Flame className="ico-txt" aria-hidden /> <b>{racha}</b> días seguidos jugando el reto del día
            </>
          )}
        </p>
      )}
      {nuevas.map((i) => (
        <p key={i.clave} className="jc__insignia">
          🏅 ¡Insignia nueva: <b>{i.nombre}</b>! <Link href="/juegos#insignias">Ver tus insignias →</Link>
        </p>
      ))}
      <p className="jc__ranking">
        {estado === "guardando" && "Apuntando en el ranking…"}
        {estado === "nuevo" && (
          <>
            ✓ Sumados al <Link href="/juegos/ranking">ranking de la semana →</Link>
          </>
        )}
        {estado === "ya" && (
          <>
            Ya tenías este reto en el <Link href="/juegos/ranking">ranking</Link>: cuenta la primera partida.
          </>
        )}
        {estado === "sesion" && (
          <>
            <Link href="/login">Entra</Link> para que tus puntos cuenten en el ranking.
          </>
        )}
        {estado === "nada" && "En práctica no se suman puntos al ranking."}
        {estado === "error" && "No se pudo apuntar en el ranking."}
      </p>
      <div className="jc__compartir">
        {!sinCompartirTexto && <BotonCompartir url={url} texto={texto} etiqueta="Compartir resultado" />}
        <CompartirImagen
          soloBoton
          historia
          imagen={`/juegos/imagen?${q}`}
          nombreArchivo={`${juego}-soyreinaldo.png`}
          url={url}
          texto={texto}
        />
      </div>
    </div>
  );
}

/** Partidas sin cuenta (13-dic): una vez por reto y navegador, aunque se
 * recargue la página con la partida ya terminada. */
const CONTADAS = "jg-contadas-v1";
function contarSinCuenta(juego: JuegoRanking, dia: number) {
  try {
    const clave = `${juego}-${dia}`;
    const hechas = (JSON.parse(localStorage.getItem(CONTADAS) ?? "[]") as string[]).filter((c) => Number(c.split("-").at(-1)) >= dia - 7);
    if (hechas.includes(clave)) return;
    localStorage.setItem(CONTADAS, JSON.stringify([...hechas, clave]));
  } catch {
    return; // Sin almacenamiento no se puede evitar contar dos veces: mejor no contar.
  }
  contarPartidaSinCuenta({ juego, dia }).catch(() => {});
}
