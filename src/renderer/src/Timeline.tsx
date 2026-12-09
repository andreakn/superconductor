// The timeline: every feature at the year of the song it is named after,
// coloured by how it stands (active, checks running, merged; once ended:
// archived, deleted, abandoned), and your favourite year, which new names
// are picked around (likelier the nearer). Click the line to move it.
import { useEffect, useRef, useState } from "react";
import { FIRST_YEAR, LAST_YEAR, nameLabel, songOf, SPREAD_YEARS } from "../../shared/songs.ts";
import { deployProgress } from "../../shared/stages.ts";
import type { Feature, FeatureOverview, StationVisit } from "../../shared/types.ts";
import { allMerged, useOverview } from "./Overview.tsx";

/**
 * Where a feature stands, as on its dot: green while active, brown while
 * GitHub checks run, purple once merged; when it has ended, light purple
 * (merged, archived), grey (merged, deleted) or red (abandoned).
 */
export type StationState = "active" | "busy" | "merged" | "aborted" | "archived" | "deleted";

export const STATE_LABELS: Record<StationState, string> = {
  active: "active",
  busy: "GitHub checks running",
  merged: "merged",
  aborted: "abandoned (not merged)",
  archived: "merged and archived",
  deleted: "merged and deleted",
};

/** Every tracked repo is tagged for its last stage (e.g. in prod). */
export function shippedAll(repos: Parameters<typeof deployProgress>[0]): boolean {
  const progress = deployProgress(repos);
  const last = progress.at(-1);
  return Boolean(last && last.total > 0 && last.done === last.total);
}

/** An ended feature's releases as repos with stages (as the overview gives them). */
const visitRepos = (v: StationVisit) =>
  (v.releases ?? []).map((r) => ({ name: r.repo, stages: r.stages, release: r.release, running: r.running, components: r.components }));

/** A live feature's state from its overview. */
export function liveState(f: Feature, ov: FeatureOverview | null | undefined): StationState {
  const merged = allMerged(ov);
  if (f.archived) return merged ? "archived" : "aborted";
  if (merged) return "merged";
  const checking = ov?.repos.some((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT") && r.pr.checks.state === "pending");
  return checking ? "busy" : "active";
}

const visitState = (v: StationVisit): StationState => (!v.merged ? "aborted" : v.ended === "archived" ? "archived" : "deleted");

type Dot = { key: string; name: string; year: number; title?: string; state: StationState; when: string; shipped?: boolean; featureId?: string; endedId?: string };

// The drawing, in its own units (scaled to the width of the window).
const W = 1200;
const PAD = 40;
const AXIS_Y = 230;
const DOT = 13;
const x = (year: number) => PAD + ((year - FIRST_YEAR) / Math.max(1, LAST_YEAR - FIRST_YEAR)) * (W - 2 * PAD);
const yearAt = (px: number) => Math.round(FIRST_YEAR + ((px - PAD) / (W - 2 * PAD)) * (LAST_YEAR - FIRST_YEAR));

export function TimelineView(props: {
  features: Feature[];
  visits: StationVisit[];
  favourite?: number;
  onFavourite: (year: number | null) => void;
  onOpen: (featureId: string) => void;
  /** Opens an ended feature that was archived (read-only). */
  onOpenEnded?: (featureId: string) => void;
}) {
  // Live features report their state from their own overview.
  const [live, setLive] = useState<Record<string, StationState>>({});
  const report = (id: string, s: StationState) => setLive((m) => (m[id] === s ? m : { ...m, [id]: s }));
  const [liveShipped, setLiveShipped] = useState<Record<string, boolean>>({});
  const reportShipped = (id: string, v: boolean) => setLiveShipped((m) => (m[id] === v ? m : { ...m, [id]: v }));
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const dots: Dot[] = [
    ...props.visits.flatMap((v): Dot[] => {
      const song = songOf(v.station);
      if (!song) return [];
      const state = visitState(v);
      return [
        {
          key: `v:${v.featureId}`,
          name: v.station,
          year: song.year,
          title: v.title,
          state,
          when: `${state === "aborted" ? "ended" : STATE_LABELS[state]} ${v.endedAt.slice(0, 10)}`,
          shipped: shippedAll(visitRepos(v)),
          ...(v.ended === "archived" ? { endedId: v.featureId } : {}),
        },
      ];
    }),
    ...props.features.flatMap((f): Dot[] => {
      const song = songOf(f.name);
      return song ? [{ key: f.id, name: f.name, year: song.year, title: f.title, state: live[f.id] ?? "active", when: `since ${f.createdAt.slice(0, 10)}`, shipped: liveShipped[f.id], featureId: f.id }] : [];
    }),
  ].sort((a, b) => a.year - b.year || a.key.localeCompare(b.key));
  const elsewhere = props.features.filter((f) => !songOf(f.name)).length + props.visits.filter((v) => !songOf(v.station)).length;

  // Dots of the same year stack upwards from the line.
  const height = new Map<number, number>();
  const placed = dots.map((d) => {
    const level = height.get(d.year) ?? 0;
    height.set(d.year, level + 1);
    return { ...d, cx: x(d.year), cy: AXIS_Y - 16 - level * (DOT * 2 + 3) };
  });
  const top = Math.min(AXIS_Y - 40, ...placed.map((p) => p.cy - DOT - 30));

  const counts: Partial<Record<StationState, number>> = {};
  for (const d of dots) counts[d.state] = (counts[d.state] ?? 0) + 1;
  const decades: number[] = [];
  for (let y = Math.ceil(FIRST_YEAR / 10) * 10; y <= LAST_YEAR; y += 10) decades.push(y);

  /** The year under the pointer, from where it is on the drawing. */
  const yearOf = (e: React.MouseEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    return Math.min(LAST_YEAR, Math.max(FIRST_YEAR, yearAt(px)));
  };

  return (
    <div className="settings timeline-page">
      {props.features.map((f) => (
        <LiveProbe key={f.id} f={f} report={report} reportShipped={reportShipped} />
      ))}
      <header className="ws-header">
        <h1>Timeline</h1>
        <span className="muted">
          {dots.length} feature{dots.length === 1 ? "" : "s"}, each at the year of its song
          {elsewhere ? ` (${elsewhere} named otherwise, not shown)` : ""}
        </span>
        <span className="spacer" />
        <span className="muted" title={`New features are named after songs from around your favourite year: likelier the nearer, most within ${SPREAD_YEARS} years either side`}>
          {props.favourite ? `★ Favourite year ${props.favourite}` : "No favourite year: names come from any time"}
        </span>
        {props.favourite && (
          <button className="link" onClick={() => props.onFavourite(null)}>
            Clear
          </button>
        )}
      </header>
      <p className="muted small">Click the line to set your favourite year: new features are named after songs from around then (most within {SPREAD_YEARS} years either side, the nearer the likelier).</p>
      <div className="map-legend">
        {(Object.keys(STATE_LABELS) as StationState[]).map((s) => (
          <span key={s} className="map-legend-item">
            <span className={`map-dot st-${s}`} />
            {STATE_LABELS[s]}
            {counts[s] ? <b>{counts[s]}</b> : null}
          </span>
        ))}
      </div>
      <div className="timeline-frame">
        <svg ref={svg} viewBox={`0 ${top} ${W} ${AXIS_Y + 60 - top}`} className="timeline" role="img" aria-label="Timeline of features by the year of their song">
          {/* The line, clickable: where you click becomes your favourite year. */}
          <rect
            className="timeline-hit"
            x={PAD - 10}
            y={AXIS_Y - 14}
            width={W - 2 * PAD + 20}
            height={44}
            onMouseMove={(e) => setHover(yearOf(e))}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => props.onFavourite(yearOf(e))}
          >
            <title>Click to make this your favourite year</title>
          </rect>
          <line className="timeline-axis" x1={PAD} x2={W - PAD} y1={AXIS_Y} y2={AXIS_Y} />
          {decades.map((y) => (
            <g key={y} className="timeline-tick">
              <line x1={x(y)} x2={x(y)} y1={AXIS_Y - 5} y2={AXIS_Y + 5} />
              {y % 20 === 0 && (
                <text x={x(y)} y={AXIS_Y + 22} textAnchor="middle">
                  {y}
                </text>
              )}
            </g>
          ))}
          {hover !== null && hover !== props.favourite && (
            <g className="timeline-hover">
              <line x1={x(hover)} x2={x(hover)} y1={AXIS_Y - 12} y2={AXIS_Y + 12} />
              <text x={x(hover)} y={AXIS_Y + 40} textAnchor="middle">
                {hover}
              </text>
            </g>
          )}
          {props.favourite && (
            <g className="timeline-favourite">
              <line x1={x(props.favourite)} x2={x(props.favourite)} y1={top + 4} y2={AXIS_Y + 8} />
              <text x={x(props.favourite)} y={AXIS_Y + 40} textAnchor="middle">
                ★ {props.favourite}
              </text>
            </g>
          )}
          {placed.map((d) => (
            <g
              key={d.key}
              className={`map-station${d.featureId || (d.endedId && props.onOpenEnded) ? " live" : ""}`}
              onClick={() => {
                if (d.featureId) props.onOpen(d.featureId);
                else if (d.endedId) props.onOpenEnded?.(d.endedId);
              }}
            >
              <title>{`${nameLabel(d.name)} (${d.year})${d.title ? `\n${d.title}` : ""}\n${STATE_LABELS[d.state]} · ${d.when}${d.shipped ? "\nshipped all the way (every release stage)" : ""}`}</title>
              {d.shipped && <circle className="map-shipped" cx={d.cx} cy={d.cy} r={DOT + 4} />}
              <circle className={`map-dot st-${d.state}`} cx={d.cx} cy={d.cy} r={DOT} />
            </g>
          ))}
        </svg>
      </div>
      {dots.length > 0 && (
        <ol className="timeline-list">
          {dots.map((d) => (
            <li key={d.key}>
              <span className={`map-dot st-${d.state}`} />
              <span className="muted">{d.year}</span>
              {d.featureId || d.endedId ? (
                <button className="link" onClick={() => (d.featureId ? props.onOpen(d.featureId) : props.onOpenEnded?.(d.endedId!))}>
                  {nameLabel(d.name)}
                </button>
              ) : (
                <span>{nameLabel(d.name)}</span>
              )}
              {d.title && <span className="muted">{d.title}</span>}
              <span className="muted small">{d.when}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Asks a live feature's overview for its state (PRs merged, checks running) and reports it. */
function LiveProbe(props: { f: Feature; report: (id: string, s: StationState) => void; reportShipped: (id: string, v: boolean) => void }) {
  const { f, report } = props;
  const { ov } = useOverview(f);
  const state = liveState(f, ov);
  const shipped = shippedAll(ov?.repos ?? []);
  useEffect(() => report(f.id, state), [f.id, state]);
  useEffect(() => props.reportShipped(f.id, shipped), [f.id, shipped]);
  return null;
}
