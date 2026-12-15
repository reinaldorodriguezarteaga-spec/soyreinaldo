"use client";
import { medir } from "@/lib/metricas";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { tipoAcierto } from "@/lib/quiniela-liga/scoring";
import { necesitaGuardar, trasGuardar } from "@/lib/quiniela-liga/autoguardado";
import { savePrediction } from "./actions";
import type { FormaEquipo } from "@/lib/quiniela-liga/forma";
import { ANFITRION_NOMBRE, type PronosticoAnfitrion } from "@/lib/quiniela-liga/anfitrion";
import { T } from "@/components/EnApp";

export type ClubTeam = {
  id: number;
  name: string;
  logo: string | null;
  /** Puesto, DG y racha (solo en partidos por jugar). */
  forma?: FormaEquipo | null;
};

/** El enfrentamiento terminado más reciente entre los dos equipos. */
export type CaraACara = {
  fecha: string;
  local: string;
  visitante: string;
  golesLocal: number;
  golesVisitante: number;
};

export type LqMatchCardData = {
  id: number;
  kickoffAt: string;
  /** Etiqueta de competición + jornada, p. ej. "LaLiga · J1". */
  compLabel: string;
  home: ClubTeam;
  away: ClubTeam;
  prediction: { home: number; away: number } | null;
  /** kickoff a <30 min → la RLS bloquea la escritura. */
  locked: boolean;
  /** Sin sesión: bloqueado por no haber entrado, no por la hora. Es la
   * ruta a la que volver tras iniciar sesión (antes salía «Cerrado · falta
   * <30min» en partidos a días vista y parecía que se había cerrado todo). */
  sinSesion?: string;
  live: {
    scoreHome: number | null;
    scoreAway: number | null;
    finished: boolean;
    status: string | null;
    minute: number | null;
  };
  /** Puntos de este usuario en este partido (null si no jugado / sin pronóstico). */
  points: number | null;
  tipo?: ReturnType<typeof tipoAcierto> | null;
  sinPuntos?: boolean;
  /** Pronóstico de Reinaldo ("¿Le ganas a Reinaldo?"); null para él mismo. */
  anfitrion?: PronosticoAnfitrion | null;
  aficion: React.ReactNode;
  /** Solo en partidos por jugar. */
  caraACara?: CaraACara | null;
};

const LIVE_STATES = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE"]);
const FINAL_STATES = new Set(["FT", "AET", "PEN"]);

const DAY_FMT = new Intl.DateTimeFormat("es-ES", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "Europe/Madrid",
});
const TIME_FMT = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});

function formatKickoff(iso: string) {
  const d = new Date(iso);
  const day = DAY_FMT.format(d)
    .replace(",", "")
    .replace(/^./, (c) => c.toUpperCase());
  return { day, time: TIME_FMT.format(d) };
}

export default function LqMatchCard({
  match,
  onGuardado,
  onCerrado,
  onGuardando,
}: {
  onCerrado?: () => void;
  onGuardando?: (valor: boolean) => void;
  onGuardado?: () => void;
  match: LqMatchCardData;
}) {
  const [home, setHome] = useState(String(match.prediction?.home ?? ""));
  const [away, setAway] = useState(String(match.prediction?.away ?? ""));
  const actual = useRef({ home, away });
  const guardado = useRef({ home, away });
  const guardando = useRef(false);
  const peticion = useRef(0);
  const [status, setStatus] = useState<
    "idle" | "saving" | "saved" | "error" | "locked"
  >(match.prediction ? "saved" : "idle");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => () => {
    peticion.current++;
  }, []);

  const liveStatus = match.live.status;
  const isLive = liveStatus != null && LIVE_STATES.has(liveStatus);
  const isFinal =
    match.live.finished || (liveStatus != null && FINAL_STATES.has(liveStatus));
  const hasScore =
    (isLive || isFinal) &&
    match.live.scoreHome != null &&
    match.live.scoreAway != null;
  const showScoreBlock = hasScore;
  const tipo = match.tipo ?? (match.points != null && match.prediction && hasScore
    ? tipoAcierto(match.prediction, { home: match.live.scoreHome!, away: match.live.scoreAway! })
    : null);
  const inputsDisabled = match.locked || status === "locked";

  async function tryAutoSave(nextHome: string, nextAway: string) {
    if (inputsDisabled) return;
    actual.current = { home: nextHome, away: nextAway };
    // Una sola escritura en curso para que tampoco se inviertan en el servidor.
    if (guardando.current) return;
    setErrMsg(null);
    if (!necesitaGuardar(actual.current, guardado.current)) {
      setStatus("idle");
      return;
    }

    guardando.current = true;
    onGuardando?.(true);
    setStatus("saving");
    while (true) {
      const id = ++peticion.current;
      const enviado = actual.current;
      const res = await savePrediction(match.id, Number(enviado.home), Number(enviado.away))
        .catch(() => ({ ok: false, reason: "error", message: "No se pudo guardar" } as const));
      if (id !== peticion.current) return;
      if (res.ok) {
        medir("pronostico_guardado");
        guardado.current = enviado;
        onGuardado?.();
      }
      const estado = trasGuardar(actual.current, enviado,
        res.ok ? "ok" : res.reason === "locked" ? "locked" : "error",
      );
      if (estado === "repetir") continue;
      setStatus(estado);
      if (estado === "error" && !res.ok) setErrMsg(res.message);
      if (estado === "locked") onCerrado?.();
      break;
    }
    guardando.current = false;
    onGuardando?.(false);
  }

  const { day, time } = formatKickoff(match.kickoffAt);

  return (
    <article
      id={`lqmatch-${match.id}`}
      className="gamecard scroll-mt-24"
    >
      <header className="gamecard__head">
        <div className="gamecard__when">
          <div>
            <b>{day}</b>
            <span className="t">{time}</span>
          </div>
          <p className="gamecard__venue">{match.compLabel}</p>
        </div>
        {isLive && (
          <span className="badge badge--danger">
            <span className="livepulse" />
            {liveStatus === "HT"
              ? "Descanso"
              : match.live.minute != null
                ? `${match.live.minute}'`
                : "EN VIVO"}
          </span>
        )}
        {isFinal && !isLive && <span className="badge">Resultado oficial</span>}
      </header>

      <div>
        <TeamRow team={match.home}>
          {showScoreBlock ? (
            <ScoreDisplay value={match.live.scoreHome ?? 0} live={isLive} />
          ) : (
            <ScoreInput
              value={home}
              onChange={(v) => {
                setHome(v);
                tryAutoSave(v, away);
              }}
              disabled={inputsDisabled}
              label={`Goles ${match.home.name}`}
            />
          )}
        </TeamRow>
        <TeamRow team={match.away}>
          {showScoreBlock ? (
            <ScoreDisplay value={match.live.scoreAway ?? 0} live={isLive} />
          ) : (
            <ScoreInput
              value={away}
              onChange={(v) => {
                setAway(v);
                tryAutoSave(home, v);
              }}
              disabled={inputsDisabled}
              label={`Goles ${match.away.name}`}
            />
          )}
        </TeamRow>
      </div>

      {showScoreBlock && match.prediction && (
        <div className="predbar">
          <span>
            <T>Tu marcador:</T>{" "}
            <b>
              {match.prediction.home}–{match.prediction.away}
            </b>
          </span>
          {match.sinPuntos && <span>Sin puntuación</span>}
          {isFinal && !match.sinPuntos && match.points == null && <span>Puntos pendientes</span>}
          {isFinal && match.points != null && (
            <span
              className={`badge ${match.points > 0 ? "badge--accent" : ""}`}
              style={tipo === "exacto" ? { color: "var(--premio)", borderColor: "currentColor", background: "var(--surface)" } : undefined}
            >
              {tipo === "exacto" ? "Exacto · " : tipo === "acierto" ? "Acierto · " : ""}
              {match.points > 0 ? `+${match.points}` : "0"} pts
            </span>
          )}
        </div>
      )}
      {showScoreBlock && !match.prediction && isFinal && (
        <p className="predbar" style={{ justifyContent: "center" }}>
          <T>No pusiste marcador a este partido.</T>
        </p>
      )}

      {(match.home.forma || match.away.forma || match.caraACara) && (
        <details className="mt-3 border-t border-line pt-2 text-sm">
          <summary className="cursor-pointer font-semibold text-accent">Datos</summary>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {[match.home, match.away].map(team => team.forma && (
              <div key={team.id}>{team.name}<LineaForma forma={team.forma} /></div>
            ))}
          </div>
          {match.caraACara && <LineaCaraACara c={match.caraACara} />}
        </details>
      )}
      {match.aficion}
      {match.anfitrion && <LineaAnfitrion p={match.anfitrion} />}

      <footer className="gamecard__foot flex h-8 items-center justify-end" role="status">
        {match.sinSesion && !showScoreBlock && (
          <Link href={`/login?redirect=${encodeURIComponent(match.sinSesion)}`} style={{ color: "var(--accent)" }}>
            Inicia sesión para jugar
          </Link>
        )}
        {!match.sinSesion && (inputsDisabled ? <span>Cerrado</span> : (
          <>
            {status === "saving" && <span>Guardando…</span>}
            {status === "saved" && <span className="text-ok">Guardado ✓</span>}
            {status === "error" && (
              <span className="text-mal" title={errMsg ?? undefined}>
                No se guardó · <button type="button" className="h-8 font-bold underline"
                  onClick={() => tryAutoSave(home, away)}>Reintentar</button>
              </span>
            )}
          </>
        ))}
      </footer>
    </article>
  );
}

function TeamRow({
  team,
  children,
}: {
  team: ClubTeam;
  children: React.ReactNode;
}) {
  return (
    <div className="gamerow">
      <div className="gamerow__team">
        <span className="gamerow__flag" style={{ display: "grid", placeItems: "center" }}>
          {team.logo ? (
            <Image src={team.logo} alt="" width={22} height={22} unoptimized />
          ) : (
            "⚽"
          )}
        </span>
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <span className="gamerow__name" title={team.name}>
            {team.name}
          </span>
        </span>
      </div>
      {children}
    </div>
  );
}

function LineaAnfitrion({ p }: { p: PronosticoAnfitrion }) {
  return (
    <p
      style={{
        margin: "8px 0 0",
        textAlign: "center",
        fontSize: "0.82rem",
        color: "var(--text-dim)",
      }}
    >
      ¿Le ganas a {ANFITRION_NOMBRE}?{" "}
      {p.home != null && p.away != null ? (
        <b className="text-text">{p.home}–{p.away}</b>
      ) : p.hecho ? "Oculto hasta el inicio" : "Sin pronóstico"}
    </p>
  );
}

const COLOR_RESULTADO = { V: "var(--ok)", E: "var(--text-dim)", D: "var(--mal)" } as const;
const TITULO_RESULTADO = { V: "Ganó", E: "Empató", D: "Perdió" } as const;

/** "3º · DG +12" y debajo la racha (V E D V V, la última a la derecha):
 * lo justo para decidir sin salir de la quiniela. */
function LineaForma({ forma }: { forma: FormaEquipo }) {
  const partes: React.ReactNode[] = [];
  if (forma.puesto != null) partes.push(<span key="p">{forma.puesto}º</span>);
  if (forma.dg != null) {
    partes.push(
      <span key="d" title="Diferencia de goles">
        DG {forma.dg > 0 ? `+${forma.dg}` : forma.dg}
      </span>,
    );
  }
  if (partes.length === 0 && forma.racha.length === 0) return null;
  return (
    <span
      className="mono"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 3,
        color: "var(--text-dim)",
        fontSize: "0.8125rem",
        marginTop: 2,
      }}
    >
      {partes.length > 0 && (
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {partes.flatMap((x, i) => (i === 0 ? [x] : [<span key={`s${i}`} aria-hidden>·</span>, x]))}
        </span>
      )}
      {forma.racha.length > 0 && (
        <span
          style={{ display: "flex", gap: 2 }}
          aria-label={`Últimos partidos: ${forma.racha.map((r) => TITULO_RESULTADO[r]).join(", ")}`}
        >
          {forma.racha.map((r, i) => (
            <span
              key={i}
              aria-hidden
              title={i === forma.racha.length - 1 ? `Último: ${TITULO_RESULTADO[r]}` : TITULO_RESULTADO[r]}
              style={{
                display: "inline-grid",
                placeItems: "center",
                width: 18,
                height: 18,
                borderRadius: 3,
                fontSize: "0.8125rem",
                fontWeight: 700,
                color: "var(--bg)",
                background: COLOR_RESULTADO[r],
                opacity: i === forma.racha.length - 1 ? 1 : 0.8,
              }}
            >
              {r}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

/** "Último cara a cara: Barça 2–1 Madrid · mar 2026". */
function LineaCaraACara({ c }: { c: CaraACara }) {
  const fecha = new Intl.DateTimeFormat("es-ES", { month: "short", year: "numeric" }).format(
    new Date(c.fecha),
  );
  return (
    <p
      style={{
        margin: "8px 0 0",
        textAlign: "center",
        fontSize: "0.8125rem",
        color: "var(--text-dim)",
      }}
    >
      Último cara a cara de la temporada:{" "}
      <span style={{ color: "var(--text)" }}>
        {c.local} <b>{c.golesLocal}–{c.golesVisitante}</b> {c.visitante}
      </span>{" "}
      · {fecha}
    </p>
  );
}

function ScoreDisplay({ value, live }: { value: number; live: boolean }) {
  return <span className={`scoreout${live ? " live" : ""}`}>{value}</span>;
}

function ScoreInput({
  value,
  onChange,
  disabled,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      pattern="[0-9]*"
      min={0}
      max={99}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 2))}
      disabled={disabled}
      aria-label={label}
      className={value ? "scorein has-value" : "scorein"}
    />
  );
}
