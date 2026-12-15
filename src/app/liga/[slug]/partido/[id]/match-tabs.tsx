"use client";
import { Goal, RefreshCw, TriangleAlert, Ban } from "lucide-react";

/**
 * Pestañas del detalle de partido: "Estadísticas" (server, como children),
 * "Cronología", "Previa" (probabilidades / bajas / alineaciones / cuotas) y
 * "Cara a cara" (historial). Copiado/adaptado de
 * `mundial/partido/[id]/match-tabs.tsx` (que sigue intacto) — la única
 * diferencia real es que `H2HPanel` recibe `competitionSlug` para construir
 * los enlaces a `/liga/[slug]/partido/[id]` en vez de `/mundial/partido/[id]`
 * (los demás paneles ya eran genéricos: trabajan por fixture id, no por
 * competición). Previa y H2H se cargan bajo demanda al abrir su pestaña.
 */

import { IconoBalon, IconoBota, IconoPenaltiFallado } from "@/components/IconosPartido";
import Image from "next/image";
import FotoJugador from "@/components/FotoJugador";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { H2HData } from "@/app/api/sports/h2h/route";
import type { PreviewData } from "@/app/api/sports/preview/route";
import type { StandingsResponse } from "@/app/api/sports/standings/route";
import type {
  Injury,
  LineupTeam,
  MatchOdds,
  MatchPrediction,
  TimelineEvent,
} from "@/lib/sports/api-football";
import { enCambios } from "@/lib/sports/api-football";
import { COMPETITIONS_BY_SLUG } from "@/lib/sports/competitions";
import { StandingsTableView } from "@/components/competition/tab-views";
import { SkeletonCard } from "@/components/Skeleton";

const DATE_FMT = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

type Team = { id: number; name: string; logo: string };

export default function MatchTabs({
  fixtureId,
  home,
  away,
  competitionSlug,
  initialTab = "stats",
  ficha,
  children,
}: {
  fixtureId: number;
  home: Team;
  away: Team;
  /** Slug de la competición (p. ej. "laliga"), para los enlaces del panel H2H. */
  competitionSlug: string;
  /** Pestaña inicial: "preview" para partidos por jugarse (Estadísticas vacía). */
  initialTab?: "stats" | "preview";
  /** Ficha visual (server): tarjeta con alineaciones + estadísticas para capturar. */
  ficha?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [tab, setTab] = useState<
    "stats" | "ficha" | "timeline" | "preview" | "h2h" | "standings"
  >(initialTab);
  const [previewOpened, setPreviewOpened] = useState(initialTab === "preview");
  const [h2hOpened, setH2hOpened] = useState(false);
  const [timelineOpened, setTimelineOpened] = useState(false);
  const [standingsOpened, setStandingsOpened] = useState(false);
  // La cronología solo tiene sentido en partidos jugados/en vivo (los que abren
  // en "Estadísticas"); en los próximos aún no hay eventos.
  const showTimeline = initialTab === "stats";
  // Copa del Rey y demás torneos de puro KO no tienen tabla — sin pestaña.
  const hasStandings = COMPETITIONS_BY_SLUG[competitionSlug]?.standingsMode === "table";

  return (
    <>
      <div className="tabs tabs--scroll pestanas-partido" style={{ marginBottom: 24, maxWidth: 640 }}>
        <button
          type="button"
          className={tab === "stats" ? "on" : ""}
          onClick={() => setTab("stats")}
        >
          Estadísticas
        </button>
        {ficha && (
          <button
            type="button"
            className={tab === "ficha" ? "on" : ""}
            onClick={() => setTab("ficha")}
          >
            Ficha
          </button>
        )}
        {showTimeline && (
          <button
            type="button"
            className={tab === "timeline" ? "on" : ""}
            onClick={() => {
              setTab("timeline");
              setTimelineOpened(true);
            }}
          >
            Cronología
          </button>
        )}
        <button
          type="button"
          className={tab === "preview" ? "on" : ""}
          onClick={() => {
            setTab("preview");
            setPreviewOpened(true);
          }}
        >
          Previa
        </button>
        <button
          type="button"
          className={tab === "h2h" ? "on" : ""}
          onClick={() => {
            setTab("h2h");
            setH2hOpened(true);
          }}
        >
          Cara a cara
        </button>
        {hasStandings && (
          <button
            type="button"
            className={tab === "standings" ? "on" : ""}
            onClick={() => {
              setTab("standings");
              setStandingsOpened(true);
            }}
          >
            Clasificación
          </button>
        )}
      </div>

      <div hidden={tab !== "stats"}>{children}</div>

      {ficha && <div hidden={tab !== "ficha"}>{ficha}</div>}

      {timelineOpened && (
        <div hidden={tab !== "timeline"}>
          <TimelinePanel fixtureId={fixtureId} home={home} />
        </div>
      )}

      {previewOpened && (
        <div hidden={tab !== "preview"}>
          <PreviewPanel fixtureId={fixtureId} home={home} away={away} />
        </div>
      )}

      {h2hOpened && (
        <div hidden={tab !== "h2h"}>
          <H2HPanel
            competitionSlug={competitionSlug}
            homeId={home.id}
            awayId={away.id}
            homeName={home.name}
            awayName={away.name}
          />
        </div>
      )}

      {standingsOpened && (
        <div hidden={tab !== "standings"}>
          <StandingsPanel competitionSlug={competitionSlug} homeId={home.id} awayId={away.id} />
        </div>
      )}
    </>
  );
}

/* ---------- Cronología ---------- */

function TimelinePanel({
  fixtureId,
  home,
}: {
  fixtureId: number;
  /** Solo hace falta el local: la cronología alinea cada evento a un lado
   * comparando con su id. */
  home: Team;
}) {
  const [events, setEvents] = useState<TimelineEvent[] | null | "loading">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sports/timeline?fixture=${fixtureId}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d: TimelineEvent[]) => {
        if (!cancelled) setEvents(Array.isArray(d) ? d : []);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [fixtureId]);

  if (events === "loading") {
    return (
      <div className="space-y-2" aria-busy>
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (!events || events.length === 0) {
    return (
      <div
        className="panel"
        style={{ padding: 28, textAlign: "center", borderStyle: "dashed", color: "var(--text-dim)" }}
      >
        Sin eventos que mostrar en este partido.
      </div>
    );
  }

  // Añadido de cada tiempo, derivado de eventos justo en el 45' / 90'.
  const addedIn = (min: number) =>
    events
      .filter((e) => e.minute === min && e.extra != null)
      .reduce((mx, e) => Math.max(mx, e.extra ?? 0), 0) || null;
  const added1 = addedIn(45);
  const added2 = addedIn(90);
  const hasExtraTime = events.some((e) => (e.minute ?? 0) > 90);

  // Interleaved: Inicio → 1ª parte → Descanso → 2ª parte → Final.
  type Node = { divider: string } | { ev: TimelineEvent };
  const nodes: Node[] = [{ divider: "Inicio del partido" }];
  let halfDone = false;
  for (const ev of events) {
    if (!halfDone && (ev.minute ?? 0) > 45) {
      nodes.push({ divider: added1 ? `Descanso · 45+${added1}'` : "Descanso" });
      halfDone = true;
    }
    nodes.push({ ev });
  }
  if (!halfDone) nodes.push({ divider: added1 ? `Descanso · 45+${added1}'` : "Descanso" });
  nodes.push({
    divider: added2 && !hasExtraTime ? `Final · 90+${added2}'` : "Final",
  });

  return (
    <div className="panel" style={{ padding: "18px 14px", maxWidth: 620 }}>
      <div style={{ position: "relative" }}>
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: 2,
            background: "var(--line)",
            transform: "translateX(-50%)",
          }}
        />
        {nodes.map((n, i) =>
          "divider" in n ? (
            <TimelineDivider key={i} label={n.divider} />
          ) : (
            <TimelineRow key={i} ev={n.ev} homeId={home.id} />
          ),
        )}
      </div>
    </div>
  );
}

/** Hito del partido (inicio, descanso, final) sobre la línea central. */
function TimelineDivider({ label }: { label: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: "10px 0", position: "relative", zIndex: 1 }}>
      <span
        className="mono"
        style={{
          background: "var(--surface-2)",
          border: "0.5px solid var(--line-strong)",
          borderRadius: 999,
          padding: "3px 12px",
          fontSize: "0.8125rem",
          textTransform: "uppercase",
          letterSpacing: "0.1em",
          color: "var(--text-dim)",
        }}
      >
        {label}
      </span>
    </div>
  );
}

function EventIcon({ kind }: { kind: TimelineEvent["kind"] }) {
  if (kind === "yellow" || kind === "red") {
    return (
      <span
        style={{
          width: 13,
          height: 17,
          borderRadius: 3,
          flexShrink: 0,
          background: kind === "red" ? "#ff5b5b" : "#ffd23f",
        }}
      />
    );
  }
  // Mismos iconos que el campo y la cabecera (IconosPartido).
  if (kind === "goal" || kind === "penalty_goal") {
    return <span style={{ flexShrink: 0, display: "inline-flex" }}><IconoBalon size={17} /></span>;
  }
  if (kind === "missed_penalty") {
    return <span style={{ flexShrink: 0, display: "inline-flex" }}><IconoPenaltiFallado size={18} /></span>;
  }
  const map: Record<string, import("lucide-react").LucideIcon> = {
    own_goal: Goal,
    var_disallowed: Ban,
    sub: RefreshCw,
  };
  const I = map[kind];
  return I ? <I className="ico-txt" aria-hidden /> : null;
}

function eventLabel(ev: TimelineEvent): { title: string; sub: string | null } {
  switch (ev.kind) {
    case "goal":
      return { title: ev.player ?? "Gol", sub: ev.detail ? ev.detail : "Gol" };
    case "penalty_goal":
      return { title: ev.player ?? "Gol", sub: "Gol de penalti" };
    case "own_goal":
      return { title: ev.player ?? "Gol", sub: "En propia puerta" };
    case "missed_penalty":
      return { title: ev.player ?? "—", sub: "Penalti fallado" };
    case "var_disallowed":
      return { title: ev.player ?? "—", sub: "Gol anulado (VAR)" };
    case "yellow":
      return { title: ev.player ?? "—", sub: "Amarilla" };
    case "red":
      return { title: ev.player ?? "—", sub: ev.detail ?? "Roja" };
    case "sub":
      return { title: ev.player ?? "—", sub: ev.detail ? `por ${ev.detail}` : "Cambio" };
    default:
      return { title: ev.player ?? "—", sub: null };
  }
}

function TimelineRow({ ev, homeId }: { ev: TimelineEvent; homeId: number }) {
  const isHome = ev.teamId === homeId;
  const { title, sub } = eventLabel(ev);
  const min = ev.minute != null ? `${ev.minute}${ev.extra ? `+${ev.extra}` : ""}'` : "";
  const card = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexDirection: isHome ? "row-reverse" : "row",
        textAlign: isHome ? "right" : "left",
        minWidth: 0,
      }}
    >
      {ev.playerId && ev.kind !== "var_disallowed" && ev.kind !== "missed_penalty" ? (
        <span className="relative flex shrink-0">
          <FotoJugador id={ev.playerId} nombre={title} size={28} />
          <span className={`absolute -bottom-1 flex scale-75 ${isHome ? "-right-1" : "-left-1"}`}>
            <EventIcon kind={ev.kind} />
          </span>
        </span>
      ) : (
        <EventIcon kind={ev.kind} />
      )}
      <span style={{ minWidth: 0 }}>
        <b style={{ fontSize: "0.9rem", display: "block" }} className="truncate">
          {title}
        </b>
        {sub && (
          <span
            style={{
              fontSize: "0.8125rem",
              color: "var(--text-dim)",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              overflowWrap: "anywhere",
              maxWidth: "100%",
            }}
          >
            {/* La asistencia, con su bota. */}
            {ev.kind === "goal" && ev.detail && <IconoBota size={12} />}
            {sub}
          </span>
        )}
      </span>
    </div>
  );
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) max-content minmax(0, 1fr)",
        alignItems: "center",
        gap: 6,
        padding: "9px 0",
      }}
    >
      <div style={{ gridColumn: 1 }}>{isHome ? card : null}</div>
      <div
        className="mono"
        style={{
          gridColumn: 2,
          justifySelf: "center",
          zIndex: 1,
          minWidth: 34,
          height: 22,
          borderRadius: 11,
          background: "var(--surface-2)",
          border: "0.5px solid var(--line-strong)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "0.8125rem",
          color: "var(--text-dim)",
          padding: "0 4px",
        }}
      >
        {min}
      </div>
      <div style={{ gridColumn: 3 }}>{!isHome ? card : null}</div>
    </div>
  );
}

function H2HPanel({
  competitionSlug,
  homeId,
  awayId,
  homeName,
  awayName,
}: {
  competitionSlug: string;
  homeId: number;
  awayId: number;
  homeName: string;
  awayName: string;
}) {
  const [data, setData] = useState<H2HData | null | "loading">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sports/h2h?a=${homeId}&b=${awayId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: H2HData | null) => {
        if (!cancelled) setData(d ?? null);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [homeId, awayId]);

  if (data === "loading") {
    return (
      <div className="space-y-2" aria-busy>
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (!data || data.matches.length === 0) {
    return (
      <div
        className="panel"
        style={{
          padding: 28,
          textAlign: "center",
          borderStyle: "dashed",
          color: "var(--text-dim)",
        }}
      >
        No hay enfrentamientos previos registrados entre estos equipos.
      </div>
    );
  }

  const { summary, matches } = data;

  return (
    <div className="space-y-6">
      {summary.played > 0 && (
        <div className="panel" style={{ padding: "18px 20px" }}>
          <p
            className="mono"
            style={{
              textAlign: "center",
              color: "var(--text-dim)",
              fontSize: "0.8125rem",
              marginBottom: 12,
            }}
          >
            {summary.played} enfrentamiento{summary.played === 1 ? "" : "s"}
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center",
              textAlign: "center",
              gap: 12,
            }}
          >
            <Tally value={summary.aWins} label={homeName} />
            <Tally value={summary.draws} label="Empates" muted />
            <Tally value={summary.bWins} label={awayName} />
          </div>
        </div>
      )}

      <div className="space-y-2">
        {matches.map((m) => {
          const played = m.finished && m.home.goals != null && m.away.goals != null;
          const homeWon = played && m.home.goals! > m.away.goals!;
          const awayWon = played && m.away.goals! > m.home.goals!;
          return (
            <Link
              key={m.id}
              href={`/liga/${competitionSlug}/partido/${m.id}`}
              className="panel"
              style={{
                display: "block",
                padding: "12px 14px",
                textDecoration: "none",
                color: "inherit",
              }}
            >
              <p
                className="mono"
                style={{
                  color: "var(--text-dim)",
                  fontSize: "0.8125rem",
                  marginBottom: 8,
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span className="truncate">{m.league}</span>
                <span>{DATE_FMT.format(new Date(m.date))}</span>
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr auto 1fr",
                  alignItems: "center",
                  gap: 10,
                  fontSize: "0.9rem",
                }}
              >
                <span
                  className="flex items-center gap-2"
                  style={{ minWidth: 0, opacity: played && !homeWon ? 0.6 : 1 }}
                >
                  <Image src={m.home.logo} alt="" width={20} height={20} unoptimized />
                  <span className="truncate" style={{ fontWeight: homeWon ? 700 : 500 }}>
                    {m.home.name}
                  </span>
                </span>
                <span
                  className="tabular-nums"
                  style={{ fontWeight: 800, whiteSpace: "nowrap" }}
                >
                  {played ? `${m.home.goals} – ${m.away.goals}` : "vs"}
                </span>
                <span
                  className="flex items-center gap-2"
                  style={{
                    minWidth: 0,
                    justifyContent: "flex-end",
                    opacity: played && !awayWon ? 0.6 : 1,
                  }}
                >
                  <span className="truncate" style={{ fontWeight: awayWon ? 700 : 500 }}>
                    {m.away.name}
                  </span>
                  <Image src={m.away.logo} alt="" width={20} height={20} unoptimized />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Clasificación ---------- */

/**
 * Tabla de la competición con los dos equipos del partido resaltados —
 * pedida bajo demanda al abrir la pestaña, igual que Previa/Cara a cara.
 * Reutiliza `StandingsTableView` (la misma tabla de `/liga/[slug]?v=tabla`).
 */
function StandingsPanel({
  competitionSlug,
  homeId,
  awayId,
}: {
  competitionSlug: string;
  homeId: number;
  awayId: number;
}) {
  const [data, setData] = useState<StandingsResponse | "loading">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sports/standings?competition=${competitionSlug}`)
      .then((r) => (r.ok ? r.json() : { standings: [], live: [] }))
      .then((d: StandingsResponse) => {
        if (!cancelled) setData(d);
      })
      .catch(() => {
        if (!cancelled) setData({ standings: [], live: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [competitionSlug]);

  const competition = COMPETITIONS_BY_SLUG[competitionSlug];

  if (data === "loading") {
    return (
      <div className="space-y-2" aria-busy>
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (!competition) return null;

  return (
    <StandingsTableView
      competition={competition}
      standings={data.standings}
      highlightTeamIds={[homeId, awayId]}
      liveFixtures={data.live}
    />
  );
}

function Tally({
  value,
  label,
  muted,
}: {
  value: number;
  label: string;
  muted?: boolean;
}) {
  return (
    <div>
      <div
        className="display"
        style={{ fontSize: "1.8rem", color: muted ? "var(--text-dim)" : "var(--accent)" }}
      >
        {value}
      </div>
      <div
        style={{
          fontSize: "0.8125rem",
          color: "var(--text-dim)",
          marginTop: 4,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </div>
    </div>
  );
}

/* ------------------------------ Previa ------------------------------ */

function PreviewPanel({
  fixtureId,
  home,
  away,
}: {
  fixtureId: number;
  home: Team;
  away: Team;
}) {
  const [data, setData] = useState<PreviewData | null | "loading">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sports/preview?fixture=${fixtureId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PreviewData | null) => {
        if (!cancelled) setData(d ?? null);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fixtureId]);

  if (data === "loading") {
    return (
      <div className="space-y-6" aria-busy>
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  const pred = data?.prediction ?? null;
  const injuries = data?.injuries ?? [];
  const lineups = data?.lineups ?? [];
  const odds = data?.odds ?? null;
  const homeLineup = lineups.find((l) => l.teamId === home.id) ?? null;
  const awayLineup = lineups.find((l) => l.teamId === away.id) ?? null;
  const cameIn = new Set(data?.subs?.inKeys ?? []);
  const wentOut = new Set(data?.subs?.outKeys ?? []);
  const hasLineups =
    (homeLineup?.startXI.length ?? 0) + (awayLineup?.startXI.length ?? 0) > 0;

  if (!pred && injuries.length === 0 && !hasLineups && !odds) {
    return (
      <div
        className="panel"
        style={{
          padding: 28,
          textAlign: "center",
          borderStyle: "dashed",
          color: "var(--text-dim)",
        }}
      >
        La previa (probabilidades, bajas y alineaciones) aparece cuando el
        proveedor la publica, normalmente en los días u horas previas al partido.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {pred && <PredictionCard pred={pred} home={home} away={away} />}
      {hasLineups && (
        <LineupCard
          home={home}
          away={away}
          homeLineup={homeLineup}
          awayLineup={awayLineup}
          inKeys={cameIn}
          outKeys={wentOut}
        />
      )}
      {injuries.length > 0 && (
        <InjuriesCard
          home={home}
          away={away}
          homeInj={injuries.filter((i) => i.teamId === home.id)}
          awayInj={injuries.filter((i) => i.teamId === away.id)}
        />
      )}
      {odds && <OddsCard odds={odds} home={home} away={away} />}
    </div>
  );
}

function PredictionCard({
  pred,
  home,
  away,
}: {
  pred: MatchPrediction;
  home: Team;
  away: Team;
}) {
  const { home: h, draw: d, away: a } = pred.percent;
  const total = h + d + a || 1;
  const seg = (v: number) => `${(v / total) * 100}%`;
  return (
    <div className="panel" style={{ padding: "18px 20px" }}>
      <div className="shead" style={{ marginBottom: 14 }}>
        <h2>Probabilidades</h2>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 8,
          fontSize: "0.8rem",
          marginBottom: 4,
        }}
      >
        <span className="truncate" style={{ fontWeight: 700, maxWidth: "40%" }}>
          {home.name}
        </span>
        <span className="mono" style={{ color: "var(--text-dim)" }}>
          Empate
        </span>
        <span
          className="truncate"
          style={{ fontWeight: 700, maxWidth: "40%", textAlign: "right" }}
        >
          {away.name}
        </span>
      </div>
      <div
        className="tabular-nums"
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "1.15rem",
          fontWeight: 800,
          marginBottom: 8,
        }}
      >
        <span style={{ color: "var(--accent)" }}>{h}%</span>
        <span style={{ color: "var(--text-dim)" }}>{d}%</span>
        <span style={{ color: "#ff5b8a" }}>{a}%</span>
      </div>
      <div
        style={{
          display: "flex",
          height: 8,
          borderRadius: 4,
          overflow: "hidden",
          background: "var(--surface-2)",
        }}
      >
        <span style={{ width: seg(h), background: "var(--accent)" }} />
        <span style={{ width: seg(d), background: "var(--line-strong)" }} />
        <span style={{ width: seg(a), background: "#ff5b8a" }} />
      </div>
      {pred.form && (
        <p
          className="mono"
          style={{
            color: "var(--text-dim)",
            fontSize: "0.8125rem",
            marginTop: 12,
            textAlign: "center",
          }}
        >
          Forma reciente · {home.name} {pred.form.home}% — {pred.form.away}%{" "}
          {away.name}
        </p>
      )}
      {pred.advice && (
        <p style={{ marginTop: 12, fontSize: "0.85rem", lineHeight: 1.5 }}>
          <span
            className="mono"
            style={{
              display: "block",
              color: "var(--text-dim)",
              fontSize: "0.8125rem",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              marginBottom: 3,
            }}
          >
            Consejo del análisis
          </span>
          {pred.advice}
        </p>
      )}
      <p
        className="mono"
        style={{ color: "var(--text-dim)", fontSize: "0.8125rem", marginTop: 12 }}
      >
        Estimación estadística de API-Football, no una certeza.
      </p>
    </div>
  );
}

function LineupCard({
  home,
  away,
  homeLineup,
  awayLineup,
  inKeys,
  outKeys,
}: {
  home: Team;
  away: Team;
  homeLineup: LineupTeam | null;
  awayLineup: LineupTeam | null;
  inKeys: Set<string>;
  outKeys: Set<string>;
}) {
  return (
    <div className="panel" style={{ padding: "18px 20px" }}>
      <div className="shead" style={{ marginBottom: 14 }}>
        <h2>Alineaciones</h2>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <TeamLineup team={home} lineup={homeLineup} inKeys={inKeys} outKeys={outKeys} />
        <TeamLineup team={away} lineup={awayLineup} inKeys={inKeys} outKeys={outKeys} />
      </div>
    </div>
  );
}

/** Flecha ▲ verde (entró) o ▼ roja (salió). */
function SubArrow({ dir }: { dir: "in" | "out" }) {
  return (
    <span
      title={dir === "in" ? "Entró" : "Salió"}
      style={{
        color: dir === "in" ? "#4ade80" : "#ff5b6a",
        fontSize: "0.8125rem",
        flex: "none",
      }}
    >
      {dir === "in" ? "▲" : "▼"}
    </span>
  );
}

function TeamLineup({
  team,
  lineup,
  inKeys,
  outKeys,
}: {
  team: Team;
  lineup: LineupTeam | null;
  inKeys: Set<string>;
  outKeys: Set<string>;
}) {
  return (
    <div>
      <div className="flex items-center gap-2" style={{ marginBottom: 10 }}>
        <Image src={team.logo} alt="" width={22} height={22} unoptimized />
        <b className="truncate" style={{ fontSize: "0.9rem" }}>
          {team.name}
        </b>
        {lineup?.formation && (
          <span
            className="mono"
            style={{ marginLeft: "auto", color: "var(--text-dim)", fontSize: "0.8125rem" }}
          >
            {lineup.formation}
          </span>
        )}
      </div>
      {lineup && lineup.startXI.length > 0 ? (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {lineup.startXI.map((p) => (
            <li
              key={p.id}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "baseline",
                padding: "4px 0",
                fontSize: "0.84rem",
                borderBottom: "1px solid rgba(255,255,255,0.05)",
              }}
            >
              {enCambios(outKeys, p) && <SubArrow dir="out" />}
              <span
                className="mono tabular-nums"
                style={{ color: "var(--text-dim)", width: 20, textAlign: "right" }}
              >
                {p.number ?? "–"}
              </span>
              <span className="truncate">{p.name}</span>
              {p.pos && (
                <span
                  className="mono"
                  style={{ marginLeft: "auto", color: "var(--text-dim)", fontSize: "0.8125rem" }}
                >
                  {p.pos}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint" style={{ margin: 0 }}>
          Aún sin confirmar.
        </p>
      )}

      {lineup && lineup.substitutes.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <p
            className="mono"
            style={{
              color: "var(--text-dim)",
              fontSize: "0.8125rem",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              marginBottom: 6,
            }}
          >
            Suplentes
          </p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {lineup.substitutes.map((p) => (
              <li
                key={p.id}
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "baseline",
                  padding: "3px 0",
                  fontSize: "0.8rem",
                  color: "var(--text-dim)",
                }}
              >
                <span
                  className="mono tabular-nums"
                  style={{ width: 20, textAlign: "right" }}
                >
                  {p.number ?? "–"}
                </span>
                <span className="truncate" style={{ color: "var(--text)" }}>
                  {p.name}
                </span>
                {enCambios(inKeys, p) && <SubArrow dir="in" />}
                {p.pos && (
                  <span
                    className="mono"
                    style={{ marginLeft: "auto", fontSize: "0.8125rem" }}
                  >
                    {p.pos}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function InjuriesCard({
  home,
  away,
  homeInj,
  awayInj,
}: {
  home: Team;
  away: Team;
  homeInj: Injury[];
  awayInj: Injury[];
}) {
  return (
    <div className="panel" style={{ padding: "18px 20px" }}>
      <div className="shead" style={{ marginBottom: 14 }}>
        <h2>Bajas y dudas</h2>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <TeamInjuries team={home} list={homeInj} />
        <TeamInjuries team={away} list={awayInj} />
      </div>
    </div>
  );
}

function TeamInjuries({ team, list }: { team: Team; list: Injury[] }) {
  return (
    <div>
      <div className="flex items-center gap-2" style={{ marginBottom: 10 }}>
        <Image src={team.logo} alt="" width={22} height={22} unoptimized />
        <b className="truncate" style={{ fontSize: "0.9rem" }}>
          {team.name}
        </b>
      </div>
      {list.length > 0 ? (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {list.map((i) => (
            <li
              key={i.playerId}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "baseline",
                padding: "5px 0",
                fontSize: "0.84rem",
                borderBottom: "1px solid rgba(255,255,255,0.05)",
              }}
              title={i.type === "Questionable" ? "Duda" : "Baja"}
            >
              <span>{i.type === "Questionable" ? <><TriangleAlert className="ico-txt" aria-hidden /></> : <><Ban className="ico-txt" aria-hidden /></>}</span>
              <span className="truncate">{i.player}</span>
              <span
                className="mono"
                style={{ marginLeft: "auto", color: "var(--text-dim)", fontSize: "0.8125rem" }}
              >
                {reasonEs(i.reason)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint" style={{ margin: 0 }}>
          Sin bajas confirmadas.
        </p>
      )}
    </div>
  );
}

function reasonEs(r: string | null): string {
  if (!r) return "";
  const map: Record<string, string> = {
    Injury: "Lesión",
    Suspended: "Sanción",
    "Red card": "Expulsión",
    "Yellow cards": "Sanción",
    "Coach's decision": "Decisión técnica",
    "National selection": "Otra selección",
  };
  return map[r] ?? r;
}

function OddsCell({ label, val }: { label: string; val: number | null }) {
  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        textAlign: "center",
        background: "var(--surface-2)",
        borderRadius: "var(--radius)",
        padding: "9px 8px",
      }}
    >
      <div
        className="mono truncate"
        style={{
          color: "var(--text-dim)",
          fontSize: "0.8125rem",
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          marginBottom: 5,
        }}
      >
        {label}
      </div>
      <div className="display tabular-nums" style={{ fontSize: "1.25rem", lineHeight: 1 }}>
        {val != null ? val.toFixed(2) : "—"}
      </div>
    </div>
  );
}

function OddsCard({
  odds,
  home,
  away,
}: {
  odds: MatchOdds;
  home: Team;
  away: Team;
}) {
  const dc = odds.doubleChance;
  const hasDc =
    !!dc && (dc.homeOrDraw != null || dc.homeOrAway != null || dc.drawOrAway != null);
  return (
    <div className="panel" style={{ padding: "18px 20px" }}>
      <div className="shead" style={{ marginBottom: 14 }}>
        <h2>Cuotas</h2>
      </div>

      <OddsRow label="Ganador (1X2)">
        <OddsCell label={home.name} val={odds.home} />
        <OddsCell label="Empate" val={odds.draw} />
        <OddsCell label={away.name} val={odds.away} />
      </OddsRow>

      {odds.overUnder && (
        <OddsRow label="Goles (2.5)">
          <OddsCell label="Más de 2.5" val={odds.overUnder.over} />
          <OddsCell label="Menos de 2.5" val={odds.overUnder.under} />
        </OddsRow>
      )}

      {odds.btts && (
        <OddsRow label="Ambos marcan">
          <OddsCell label="Sí" val={odds.btts.yes} />
          <OddsCell label="No" val={odds.btts.no} />
        </OddsRow>
      )}

      {hasDc && (
        <OddsRow label="Doble oportunidad">
          <OddsCell label={`${home.name} o empate`} val={dc!.homeOrDraw} />
          <OddsCell label="Sin empate" val={dc!.homeOrAway} />
          <OddsCell label={`${away.name} o empate`} val={dc!.drawOrAway} />
        </OddsRow>
      )}

      <p
        className="mono"
        style={{
          color: "var(--text-dim)",
          fontSize: "0.8125rem",
          marginTop: 14,
          textAlign: "center",
        }}
      >
        Cuotas de {odds.bookmaker} · solo informativo (18+).
      </p>
    </div>
  );
}

/** Una fila de mercado de cuotas: etiqueta + celdas de opciones. */
function OddsRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div
        className="mono"
        style={{
          color: "var(--text-dim)",
          fontSize: "0.8125rem",
          textTransform: "uppercase",
          letterSpacing: "0.1em",
          marginBottom: 8,
        }}
      >
        {label}
      </div>
      <div style={{ display: "flex", gap: 8 }}>{children}</div>
    </div>
  );
}
