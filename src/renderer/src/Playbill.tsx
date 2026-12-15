// The Playbill: per repo, what is on in each environment (the version in test,
// in prod) and what is still waiting in the wings: merged but not in test yet,
// in test but not in prod yet (core/playbill.ts reads it from git).
import { useEffect, useRef, useState } from "react";
import { linesOf } from "../../shared/lines.ts";
import {
  gapLabel,
  githubRepoUrl,
  hasWaiting,
  pointTag,
  tagActionsUrl,
  type PlaybillChange,
  type PlaybillComponent,
  type PlaybillFeature,
  type PlaybillGap,
  type PlaybillPoint,
  type PlaybillRepo,
} from "../../shared/playbill.ts";
import { nameLabel } from "../../shared/songs.ts";
import { stageEmoji } from "../../shared/stages.ts";
import type { RepoEntry } from "../../shared/types.ts";
import { useInstanceEpoch } from "./instance.ts";
import { repoLabel } from "./labels.ts";

const api = window.superconductor;

/** The orchestra shown, kept across restarts; "" = repos in none. */
const LINE_KEY = "superconductor-playbill-line";
const WAITING_KEY = "superconductor-playbill-waiting";
/** Repo names whose card is collapsed (JSON array); unknown names are harmless. */
const COLLAPSED_KEY = "superconductor-playbill-collapsed";
const parseCollapsed = (raw: string | null): Set<string> => {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return new Set(
      Array.isArray(v)
        ? v.filter((x): x is string => typeof x === "string")
        : [],
    );
  } catch {
    return new Set();
  }
};
/** Changes listed per gap before "Show all". */
const SHOWN = 8;

/** What was read, kept while the app runs: the view opens at once and reads again in the background. */
const kept = new Map<string, PlaybillRepo>();

const ago = (iso: string | undefined, now: number) => {
  if (!iso) return "";
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return min < 90
    ? `${min} min`
    : min < 48 * 60
      ? `${Math.round(min / 60)} h`
      : `${Math.round(min / 1440)} d`;
};

const ghUrl = (slug: string | undefined, path: string) =>
  slug ? `https://github.com/${slug}/${path}` : undefined;

export function PlaybillView(props: {
  repos: RepoEntry[];
  onOpenFeature: (f: PlaybillFeature) => void;
}) {
  const epoch = useInstanceEpoch();
  const lines = linesOf(props.repos);
  const noLine = props.repos.some((r) => !r.line);
  const keptLine = localStorage.getItem(LINE_KEY);
  const [line, setLineRaw] = useState<string>(
    keptLine !== null &&
      (lines.includes(keptLine) || (keptLine === "" && noLine))
      ? keptLine
      : (lines[0] ?? ""),
  );
  const setLine = (l: string) => {
    localStorage.setItem(LINE_KEY, l);
    setLineRaw(l);
  };
  const [onlyWaiting, setOnlyWaitingRaw] = useState(
    localStorage.getItem(WAITING_KEY) !== "0",
  );
  const setOnlyWaiting = (on: boolean) => {
    localStorage.setItem(WAITING_KEY, on ? "1" : "0");
    setOnlyWaitingRaw(on);
  };
  const [collapsed, setCollapsedRaw] = useState<Set<string>>(() =>
    parseCollapsed(localStorage.getItem(COLLAPSED_KEY)),
  );
  const setCollapsed = (next: Set<string>) => {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
    setCollapsedRaw(next);
  };
  const toggleCollapsed = (name: string) => {
    const next = new Set(collapsed);
    if (!next.delete(name)) next.add(name);
    setCollapsed(next);
  };
  const [filter, setFilter] = useState("");
  const [, setTick] = useState(0);
  const [loading, setLoading] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const now = Date.now();

  const shown = props.repos.filter((r) =>
    lines.length ? (line === "" ? !r.line : r.line === line) : true,
  );
  const seq = useRef(0);
  const load = (names: string[], fresh: boolean) => {
    const mine = ++seq.current;
    setLoading((l) => new Set([...l, ...names]));
    for (const name of names) {
      void api.playbillRepo(name, fresh).then((r) => {
        if (r.ok) kept.set(name, r.value);
        setErrors((e) => {
          const { [name]: _old, ...rest } = e;
          return r.ok ? rest : { ...rest, [name]: r.error };
        });
        setLoading((l) => new Set([...l].filter((x) => x !== name)));
        if (mine === seq.current || r.ok) setTick((t) => t + 1);
      });
    }
  };
  const names = shown.map((r) => r.name).join("\n");
  useEffect(
    () =>
      load(
        shown.map((r) => r.name),
        false,
      ),
    [names, epoch],
  );

  const q = filter.trim().toLowerCase();
  const matches = (r: RepoEntry) =>
    !q ||
    r.name.toLowerCase().includes(q) ||
    repoLabel(r.name).toLowerCase().includes(q);
  const read = shown
    .filter(matches)
    .map((r) => ({ entry: r, bill: kept.get(r.name) }));
  const waiting = read.filter(({ bill }) =>
    bill?.components.some((c) => !c.stale && hasWaiting(c)),
  );
  const caughtUp = read.filter(
    ({ bill }) =>
      bill &&
      !bill.error &&
      bill.components.length &&
      !bill.components.some((c) => !c.stale && hasWaiting(c)),
  );
  const notOn = read.filter(
    ({ bill }) => bill && (bill.error || !bill.components.length),
  );
  const unread = read.filter(({ entry, bill }) => !bill && !errors[entry.name]);
  const failed = read.filter(({ entry, bill }) => !bill && errors[entry.name]);
  const busy = loading.size > 0;
  const cards = [...waiting, ...(onlyWaiting ? [] : caughtUp)].map(
    ({ entry }) => entry.name,
  );
  const allCollapsed = cards.length > 0 && cards.every((n) => collapsed.has(n));
  const setAll = () => {
    const next = new Set(collapsed);
    for (const n of cards) allCollapsed ? next.delete(n) : next.add(n);
    setCollapsed(next);
  };

  return (
    <div className="settings playbill-view">
      <header className="ws-header">
        <h1>Playbill</h1>
        <span className="muted">
          {waiting.length
            ? `${waiting.length} repo${waiting.length === 1 ? "" : "s"} with changes waiting in the wings`
            : busy
              ? ""
              : "Everything merged is on stage"}
          {busy && ` · reading ${loading.size}…`}
        </span>
        <span className="spacer" />
        <input
          className="playbill-filter"
          placeholder="Filter repos"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <label
          className="small playbill-toggle"
          title="Hide the repos where test and prod have everything merged"
        >
          <input
            type="checkbox"
            checked={onlyWaiting}
            onChange={(e) => setOnlyWaiting(e.target.checked)}
          />{" "}
          Only with changes waiting
        </label>
        <button
          onClick={setAll}
          disabled={!cards.length}
          title="Fold or unfold every repo card shown"
        >
          {allCollapsed ? "Expand all" : "Collapse all"}
        </button>
        <button
          onClick={() =>
            load(
              shown.map((r) => r.name),
              true,
            )
          }
          disabled={busy}
          title="Fetch every repo's main line and tags from origin and read them again"
        >
          {busy ? "Reading…" : "Refresh"}
        </button>
      </header>
      <p className="muted small">
        Per repo: the version on each stage (🎧 test, 🎭 prod), from its release
        tags (Configure → release stages) or, where it has them, its running.sh
        and GitHub deployments, and the merged PRs that have not reached the
        next stage yet.
      </p>
      {(lines.length > 1 || (lines.length > 0 && noLine)) && (
        <div className="segmented small wishlist-lines">
          {lines.map((l) => (
            <button
              key={l}
              className={line === l ? "active" : ""}
              onClick={() => setLine(l)}
            >
              {l}
            </button>
          ))}
          {noLine && (
            <button
              className={line === "" ? "active" : ""}
              onClick={() => setLine("")}
            >
              in no orchestra
            </button>
          )}
        </div>
      )}
      {waiting.map(({ entry, bill }) => (
        <RepoBill
          key={entry.name}
          bill={bill!}
          now={now}
          loading={loading.has(entry.name)}
          collapsed={collapsed.has(entry.name)}
          onToggle={() => toggleCollapsed(entry.name)}
          onRefresh={() => load([entry.name], true)}
          onOpenFeature={props.onOpenFeature}
        />
      ))}
      {!onlyWaiting &&
        caughtUp.map(({ entry, bill }) => (
          <RepoBill
            key={entry.name}
            bill={bill!}
            now={now}
            loading={loading.has(entry.name)}
            collapsed={collapsed.has(entry.name)}
            onToggle={() => toggleCollapsed(entry.name)}
            onRefresh={() => load([entry.name], true)}
            onOpenFeature={props.onOpenFeature}
          />
        ))}
      {onlyWaiting && caughtUp.length > 0 && (
        <p className="muted small playbill-caught-up">
          <span className="ok">All on stage ✓</span>{" "}
          {caughtUp.map(({ entry, bill }, i) => (
            <span key={entry.name}>
              {i > 0 && ", "}
              <RepoName bill={bill!} />
            </span>
          ))}
        </p>
      )}
      {unread.length > 0 && (
        <p className="muted small">
          Reading {unread.map(({ entry }) => repoLabel(entry.name)).join(", ")}…
        </p>
      )}
      {(notOn.length > 0 || failed.length > 0) && (
        <section className="playbill-off">
          <h3>Not on the playbill</h3>
          {[
            ...failed.map(({ entry }) => ({
              name: entry.name,
              why: errors[entry.name],
            })),
            ...notOn.map(({ entry, bill }) => ({
              name: entry.name,
              why: bill!.error ?? bill!.note ?? "",
            })),
          ].map((x) => (
            <p key={x.name} className="small">
              <b>{repoLabel(x.name)}</b> <span className="muted">{x.why}</span>
            </p>
          ))}
        </section>
      )}
    </div>
  );
}

function RepoBill(props: {
  bill: PlaybillRepo;
  now: number;
  loading: boolean;
  collapsed: boolean;
  onToggle: () => void;
  onRefresh: () => void;
  onOpenFeature: (f: PlaybillFeature) => void;
}) {
  const { bill } = props;
  const [showStale, setShowStale] = useState(false);
  const live = bill.components.filter((c) => !c.stale);
  const stale = bill.components.filter((c) => c.stale);
  const several = bill.components.length > 1;
  return (
    <section className="playbill-repo">
      <div className="playbill-repo-head">
        <button
          className="link playbill-repo-toggle"
          aria-expanded={!props.collapsed}
          onClick={props.onToggle}
          title={props.collapsed ? "Expand" : "Collapse"}
        >
          {props.collapsed ? "▸" : "▾"}
        </button>
        <b>
          <RepoName bill={bill} />
        </b>
        <span
          className="muted small"
          title={`Read ${new Date(bill.checkedAt).toLocaleString()}`}
        >
          {props.loading
            ? "reading…"
            : `read ${ago(bill.checkedAt, props.now)} ago`}
        </span>
        <span className="spacer" />
        <button
          className="link small"
          disabled={props.loading}
          onClick={props.onRefresh}
          title="Fetch from origin and read again"
        >
          Refresh
        </button>
      </div>
      {!props.collapsed && (
        <>
          {several && live.some(hasWaiting) && (
            <p className="muted small playbill-hint">
              Each component is tagged on its own, but the changes are the whole
              repo's: some may not touch it.
            </p>
          )}
          {live.map((c) => (
            <ComponentBill
              key={c.name}
              c={c}
              bill={bill}
              named={several}
              now={props.now}
              onOpenFeature={props.onOpenFeature}
            />
          ))}
          {stale.length > 0 && (
            <>
              <button
                className="link small muted"
                onClick={() => setShowStale(!showStale)}
                title="Components whose newest tag is more than half a year old"
              >
                {showStale ? "Hide" : "Show"} {stale.length} old component
                {stale.length === 1 ? "" : "s"} (
                {stale.map((c) => c.name).join(", ")})
              </button>
              {showStale &&
                stale.map((c) => (
                  <ComponentBill
                    key={c.name}
                    c={c}
                    bill={bill}
                    named
                    now={props.now}
                    onOpenFeature={props.onOpenFeature}
                  />
                ))}
            </>
          )}
        </>
      )}
    </section>
  );
}

/** The repo's name: a link to it on GitHub when it is there. */
function RepoName({ bill }: { bill: PlaybillRepo }) {
  const url = githubRepoUrl(bill.slug);
  return url ? (
    <button
      className="link playbill-repo-link"
      onClick={() => void api.openUrl(url)}
      title="The repo on GitHub"
    >
      {repoLabel(bill.repo)}
    </button>
  ) : (
    <>{repoLabel(bill.repo)}</>
  );
}

/** A tag's GitHub Actions runs (its deploy), as a small button; nothing off GitHub. */
function ActionsLink({
  bill,
  tag,
}: {
  bill: PlaybillRepo;
  tag: string | undefined;
}) {
  const url = tagActionsUrl(bill.slug, tag);
  if (!url) return null;
  return (
    <button
      className="link playbill-actions"
      onClick={() => void api.openUrl(url)}
      title={`The GitHub Actions runs for ${tag} (deploy)`}
    >
      ▶
    </button>
  );
}

/** A stage's chip: where it is and what version is there. */
function PointChip({
  p,
  bill,
  now,
}: {
  p: PlaybillPoint;
  bill: PlaybillRepo;
  now: number;
}) {
  const label =
    p.kind === "main"
      ? `🎼 ${(bill.mainLine ?? "main line").replace(/^origin\//, "")}`
      : `${stageEmoji(p.stage)} ${p.stage}`;
  const url =
    p.ref && p.kind !== "main" && p.from !== "running"
      ? ghUrl(bill.slug, `releases/tag/${encodeURIComponent(p.ref)}`)
      : undefined;
  const how =
    p.from === "running"
      ? "what runs there (running.sh or a GitHub deployment)"
      : p.from === "tag"
        ? "the newest tag of this stage"
        : "origin's default branch";
  return (
    <span
      className={`playbill-point kind-${p.kind}${p.version ? "" : " none"}`}
      title={
        p.version
          ? `${p.version}\nFrom ${how}${p.at ? `\n${new Date(p.at).toLocaleString()}` : ""}${p.next ? `\nNext: ${p.next.version} (${p.next.state.toLowerCase()})` : ""}`
          : "No version found"
      }
    >
      <span className="playbill-stage">{label}</span>
      {p.version ? (
        url ? (
          <button
            className="link playbill-version"
            onClick={() => void api.openUrl(url)}
          >
            {p.version}
          </button>
        ) : (
          <span className="playbill-version">{p.version}</span>
        )
      ) : (
        <span className="playbill-version muted">—</span>
      )}
      {p.version && <ActionsLink bill={bill} tag={pointTag(p)} />}
      {p.at && <span className="muted playbill-at">{ago(p.at, now)}</span>}
      {p.next && (
        <span
          className="playbill-next"
          title={`${p.next.version}: ${p.next.state.toLowerCase()}`}
        >
          ⏳
        </span>
      )}
    </span>
  );
}

function ComponentBill(props: {
  c: PlaybillComponent;
  bill: PlaybillRepo;
  named: boolean;
  now: number;
  onOpenFeature: (f: PlaybillFeature) => void;
}) {
  const { c, bill } = props;
  return (
    <div className={`playbill-component${c.stale ? " stale" : ""}`}>
      <div className="playbill-pipeline">
        {props.named && (
          <span className="playbill-component-name">
            {c.name || "(no prefix)"}
          </span>
        )}
        {c.points.map((p, i) => {
          const g = i > 0 ? c.gaps[i - 1] : undefined;
          return (
            <span key={p.stage || "main"} className="playbill-step">
              {g && (
                <span
                  className={`playbill-arrow${g.total ? " waiting" : ""}`}
                  title={
                    g.unknown ??
                    `${g.total} change${g.total === 1 ? "" : "s"}: ${gapLabel(g, bill.mainLine).toLowerCase()}`
                  }
                >
                  {g.unknown ? "→ ?" : g.total ? `→ ${g.total} →` : "→"}
                </span>
              )}
              <PointChip p={p} bill={bill} now={props.now} />
            </span>
          );
        })}
        {c.release && !c.points.some((p) => p.ref === c.release!.tag) && (
          <span
            className="muted small playbill-release"
            title={`The newest release tag, not deployed to any stage${c.release.at ? `\n${new Date(c.release.at).toLocaleString()}` : ""}`}
          >
            🏷 {c.release.tag} not deployed yet{" "}
            <ActionsLink bill={bill} tag={c.release.tag} />
          </span>
        )}
      </div>
      {c.gaps
        .filter((g) => g.total > 0)
        .map((g) => (
          <Gap
            key={`${g.from}>${g.to}`}
            g={g}
            bill={bill}
            now={props.now}
            onOpenFeature={props.onOpenFeature}
          />
        ))}
    </div>
  );
}

function Gap(props: {
  g: PlaybillGap;
  bill: PlaybillRepo;
  now: number;
  onOpenFeature: (f: PlaybillFeature) => void;
}) {
  const { g, bill } = props;
  const [all, setAll] = useState(false);
  const list = all ? g.changes : g.changes.slice(0, SHOWN);
  return (
    <div className="playbill-gap">
      <div className="playbill-gap-head small">
        {gapLabel(g, bill.mainLine)} <span className="muted">({g.total})</span>
      </div>
      <ul className="playbill-changes small">
        {list.map((ch) => (
          <Change
            key={ch.sha}
            ch={ch}
            bill={bill}
            now={props.now}
            onOpenFeature={props.onOpenFeature}
          />
        ))}
      </ul>
      {g.changes.length > SHOWN && (
        <button className="link small" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${g.changes.length}`}
        </button>
      )}
      {g.total > g.changes.length && all && (
        <p className="muted small">
          …and {g.total - g.changes.length} more, older.
        </p>
      )}
    </div>
  );
}

function Change(props: {
  ch: PlaybillChange;
  bill: PlaybillRepo;
  now: number;
  onOpenFeature: (f: PlaybillFeature) => void;
}) {
  const { ch, bill } = props;
  const url =
    ch.pr !== undefined
      ? ghUrl(bill.slug, `pull/${ch.pr}`)
      : ghUrl(bill.slug, `commit/${ch.sha}`);
  return (
    <li>
      {url ? (
        <button
          className="link playbill-ref"
          onClick={() => void api.openUrl(url)}
          title={
            ch.pr !== undefined ? "The PR on GitHub" : "The commit on GitHub"
          }
        >
          {ch.pr !== undefined ? `#${ch.pr}` : ch.sha.slice(0, 7)}
        </button>
      ) : (
        <span className="playbill-ref muted">
          {ch.pr !== undefined ? `#${ch.pr}` : ch.sha.slice(0, 7)}
        </span>
      )}{" "}
      <span className="playbill-title">{ch.title}</span>{" "}
      <span className="muted">
        · {ch.author} · {ago(ch.date, props.now)}
      </span>
      {ch.feature && (
        <>
          {" "}
          <button
            className="link playbill-feature"
            onClick={() => props.onOpenFeature(ch.feature!)}
            title={`The feature it came from${ch.feature.ended ? " (ended)" : ""}`}
          >
            ♪ {ch.feature.title ?? nameLabel(ch.feature.name)}
          </button>
        </>
      )}
    </li>
  );
}
