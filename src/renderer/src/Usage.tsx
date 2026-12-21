import { useEffect, useMemo, useState } from "react";
import { count, money, weekStart } from "../../shared/linernotes.ts";
import { amountText, measureOf, NO_LINE, NO_REPO, UNKNOWN_MODEL, type UsageGroup, type UsageRow, usageRollup } from "../../shared/usage.ts";

const api = window.superconductor;
const DAY = 86_400_000;

const PERIODS = [
  { value: "4w", label: "Last 4 weeks", weeks: 4 },
  { value: "12w", label: "Last 12 weeks", weeks: 12 },
  { value: "52w", label: "Last year", weeks: 52 },
  { value: "all", label: "All time", weeks: 0 },
] as const;
type Period = (typeof PERIODS)[number]["value"];

const weekLabel = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const ymd = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Usage: what the agents used, from the liner notes (archived features) and the live features together, by
 * model, orchestra, repo and week. Read when shown, every 30 s and after a chat's turn ends.
 */
export function UsageView() {
  const [rows, setRows] = useState<UsageRow[] | null>(null);
  const [period, setPeriod] = useState<Period>("12w");
  useEffect(() => {
    let gone = false;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const load = () => void api.usageSummary().then((r) => !gone && setRows(r));
    load();
    const t = setInterval(load, 30_000);
    const off = api.onChatEvent((_id, e) => {
      if (e.t !== "result") return;
      clearTimeout(soon);
      soon = setTimeout(load, 1500);
    });
    return () => {
      gone = true;
      clearInterval(t);
      clearTimeout(soon);
      off();
    };
  }, []);

  const weeks = PERIODS.find((p) => p.value === period)!.weeks;
  const from = weeks ? weekStart(Date.now()) - (weeks - 1) * 7 * DAY : 0;
  const shown = useMemo(() => (rows ?? []).filter((r) => !from || Date.parse(r.at) >= from), [rows, from]);
  const r = useMemo(() => usageRollup(shown), [shown]);
  const live = new Set(shown.filter((x) => !x.estimated).map((x) => x.feature)).size;

  return (
    <div className="settings usage-view">
      <header className="ws-header">
        <h1>Usage</h1>
        <span className="muted">{rows ? `${r.total.features} feature${r.total.features === 1 ? "" : "s"} (${r.total.features - live} archived, ${live} live)` : "Reading…"}</span>
        <span className="spacer" />
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} title="The period added up">
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </header>
      <p className="muted small usage-caption">
        What the agents reported: Claude's cost, Copilot's tokens (it reports no money). Archived features come from the liner notes, at the day they ended; live ones from their chats, at
        each turn. A repo chat counts for its repo; a central chat, and an archived feature as a whole, is split evenly over the feature's repos.
        {r.estimated && " An archived feature's cost per model is its models' share of its total, as its liner note records it."}
      </p>
      {rows && (
        <>
          <div className="usage-total">
            <strong>{amountText(r.total)}</strong>
            {r.total.costUsd !== undefined && r.total.costUsd > 0 && r.total.tokens > 0 && <span className="muted"> · {count(Math.round(r.total.tokens))} tokens</span>}
          </div>
          <WeekChart weeks={r.byWeek} features={r.byFeature} from={from} />
          <div className="usage-tables">
            <UsageTable title="By model" groups={r.byModel} name={(k) => (k === UNKNOWN_MODEL ? "Unknown model" : k)} />
            <UsageTable title="By orchestra" groups={r.byLine} name={(k) => (k === NO_LINE ? "No orchestra" : k)} />
            <UsageTable title="By repo" groups={r.byRepo} name={(k) => (k === NO_REPO ? "No repo" : k)} />
            <UsageTable title="By feature" groups={r.byFeature.slice(0, 15)} name={(k) => r.byFeature.find((f) => f.key === k)?.label ?? k} more={r.byFeature.length - 15} />
          </div>
        </>
      )}
    </div>
  );
}

/** One breakdown: a row per group with its amount, its share of the total, and a bar. */
function UsageTable({ title, groups, name, more = 0 }: { title: string; groups: UsageGroup[]; name: (key: string) => string; more?: number }) {
  const measure = measureOf(groups);
  const of = (g: UsageGroup) => (measure === "cost" ? (g.costUsd ?? 0) : g.tokens);
  const total = groups.reduce((s, g) => s + of(g), 0);
  const max = Math.max(0, ...groups.map(of));
  return (
    <section className="usage-card">
      <h2>{title}</h2>
      {groups.length === 0 ? (
        <p className="muted small">Nothing used in this period.</p>
      ) : (
        <table>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key}>
                <td className="usage-name" title={name(g.key)}>
                  {name(g.key)}
                </td>
                <td className="usage-bar-cell">
                  <span className="usage-bar" style={{ width: `${max ? (of(g) / max) * 100 : 0}%` }} />
                </td>
                <td className="usage-amount">{amountText(g)}</td>
                <td className="usage-share muted">{total && of(g) > 0 ? `${Math.round((of(g) / total) * 100)}%` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {more > 0 && <p className="muted small">and {more} more</p>}
    </section>
  );
}

/**
 * The trend in the liner notes' style: a dot per feature (what it used in the period, at its last use) and the
 * weekly total as a line; empty weeks count as nothing.
 */
function WeekChart({ weeks, features, from }: { weeks: UsageGroup[]; features: (UsageGroup & { label: string; at: string })[]; from: number }) {
  const measure = measureOf([...weeks, ...features]);
  const of = (g: UsageGroup) => (measure === "cost" ? (g.costUsd ?? 0) : g.tokens);
  const fmt = (v: number) => (measure === "cost" ? money(v) : `${count(Math.round(v))}`);
  const title = measure === "cost" ? "Cost per week" : "Tokens per week";
  if (!weeks.length) {
    return (
      <figure className="usage-card usage-chart">
        <figcaption>{title}</figcaption>
        <p className="muted small">Nothing used in this period.</p>
      </figure>
    );
  }
  // Every week from the period's start (or the first use) to this one.
  const byKey = new Map(weeks.map((w) => [w.key, of(w)]));
  const first = from || Date.parse(`${weeks[0].key}T12:00:00`);
  const all: { t: number; key: string; v: number }[] = [];
  for (let d = new Date(weekStart(first)); d.getTime() <= weekStart(Date.now()); d.setDate(d.getDate() + 7)) all.push({ t: d.getTime(), key: ymd(d.getTime()), v: byKey.get(ymd(d.getTime())) ?? 0 });
  const dots = features.map((f) => ({ x: Date.parse(f.at), y: of(f), f })).filter((p) => Number.isFinite(p.x) && p.y > 0);
  const W = 640;
  const H = 180;
  const L = 48;
  const B = 20;
  const x0 = all[0].t;
  const x1 = Math.max(all.at(-1)!.t + 7 * DAY, ...dots.map((p) => p.x));
  const yMax = Math.max(...all.map((w) => w.v), ...dots.map((p) => p.y)) || 1;
  const sx = (x: number) => L + ((x - x0) / Math.max(1, x1 - x0)) * (W - L - 8);
  const sy = (y: number) => H - B - (y / yMax) * (H - B - 10);
  const mid = (t: number) => Math.min(x1, t + 3.5 * DAY);
  return (
    <figure className="usage-card usage-chart">
      <figcaption>
        {title} <span className="muted small">· a dot per feature, the line per week</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${title}, with a dot per feature`}>
        <line x1={L} y1={H - B} x2={W - 4} y2={H - B} stroke="var(--border)" />
        <line x1={L} y1={sy(yMax)} x2={W - 4} y2={sy(yMax)} stroke="var(--border)" strokeDasharray="2 3" />
        <text x={L - 4} y={sy(yMax) + 3} textAnchor="end">
          {fmt(yMax)}
        </text>
        <text x={L - 4} y={H - B + 3} textAnchor="end">
          0
        </text>
        <text x={L} y={H - 4}>
          {weekLabel(all[0].key)}
        </text>
        <text x={W - 4} y={H - 4} textAnchor="end">
          {weekLabel(all.at(-1)!.key)}
        </text>
        {dots.map((p) => (
          <circle key={p.f.key} cx={sx(p.x).toFixed(1)} cy={sy(p.y).toFixed(1)} r="3" fill="var(--usage-dot)" fillOpacity=".55">
            <title>{`${p.f.label}: ${amountText(p.f)}`}</title>
          </circle>
        ))}
        {all.length > 1 ? (
          <polyline fill="none" stroke="var(--usage-line)" strokeWidth="2" strokeLinejoin="round" points={all.map((w) => `${sx(mid(w.t)).toFixed(1)},${sy(w.v).toFixed(1)}`).join(" ")}>
            <title>Per week</title>
          </polyline>
        ) : null}
        {all.map((w) => (
          <circle key={w.key} cx={sx(mid(w.t)).toFixed(1)} cy={sy(w.v).toFixed(1)} r="2" fill="var(--usage-line)">
            <title>{`Week of ${weekLabel(w.key)}: ${fmt(w.v)}`}</title>
          </circle>
        ))}
      </svg>
    </figure>
  );
}
