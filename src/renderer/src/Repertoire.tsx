// The repertoire: every archived feature, searched by name or title, by when it was archived,
// and by which repos it included (all of them). Newest first; a click opens it (read-only, with Encore…).
import { useState } from "react";
import { hasAllRepos, orphanMatchesRepos } from "../../shared/repertoire.ts";
import { nameLabel } from "../../shared/songs.ts";
import { repoLabel } from "./labels.ts";

/** An archived feature as the search sees it, whether it is in the archive folders or still kept in the state. */
/** `notes`: opens its liner notes, when it has them. */
export type RepertoireItem = { key: string; name: string; title?: string; date: string; created: string; repos: string[]; open: () => void; notes?: () => void };

/** A repo dropped (archived) from a feature, live or archived: its branch is kept. `open` opens its feature. */
export type OrphanItem = { key: string; repo: string; branch: string; date: string; pr?: number; feature: string; title?: string; featureArchived: boolean; open: () => void };

const DAY = 86_400_000;
const day = (iso: string) => iso.slice(0, 10);
const RANGES: { label: string; from: () => string }[] = [
  { label: "Last 7 days", from: () => day(new Date(Date.now() - 7 * DAY).toISOString()) },
  { label: "Last 30 days", from: () => day(new Date(Date.now() - 30 * DAY).toISOString()) },
  { label: "This year", from: () => `${new Date().getFullYear()}-01-01` },
];

/** The search, kept while the app runs: opening a feature and coming back finds it as it was. */
const kept = { text: "", from: "", to: "", repos: [] as string[], orphans: false };

export function RepertoireView({ items, orphans = [] }: { items: RepertoireItem[]; orphans?: OrphanItem[] }) {
  const [showOrphans, setShowOrphansRaw] = useState(kept.orphans && orphans.length > 0);
  const setShowOrphans = (v: boolean) => setShowOrphansRaw((kept.orphans = v));
  const [text, setTextRaw] = useState(kept.text);
  const [from, setFromRaw] = useState(kept.from);
  const [to, setToRaw] = useState(kept.to);
  const [repos, setReposRaw] = useState<string[]>(kept.repos);
  const setText = (v: string) => setTextRaw((kept.text = v));
  const setFrom = (v: string) => setFromRaw((kept.from = v));
  const setTo = (v: string) => setToRaw((kept.to = v));
  const setRepos = (v: string[]) => setReposRaw((kept.repos = v));
  const toggleRepo = (r: string) => setRepos(repos.includes(r) ? repos.filter((x) => x !== r) : [...repos, r]);
  const allRepos = [...new Set([...items.flatMap((i) => i.repos), ...orphans.map((o) => o.repo)])].sort((a, b) => repoLabel(a).localeCompare(repoLabel(b)));
  const q = text.trim().toLowerCase();
  const found = items
    .filter((i) => !q || `${i.name} ${nameLabel(i.name)} ${i.title ?? ""}`.toLowerCase().includes(q))
    .filter((i) => (!from || day(i.date) >= from) && (!to || day(i.date) <= to))
    .filter((i) => hasAllRepos(i.repos, repos))
    .sort((a, b) => b.date.localeCompare(a.date));
  const filtered = Boolean(q || from || to || repos.length > 0);
  const foundOrphans = orphans
    .filter((o) => !q || `${o.branch} ${o.feature} ${nameLabel(o.feature)} ${o.title ?? ""}`.toLowerCase().includes(q))
    .filter((o) => (!from || day(o.date) >= from) && (!to || day(o.date) <= to))
    // A dropped repo is one repo, so it matches any chosen repo (all of them could never match).
    .filter((o) => orphanMatchesRepos(o.repo, repos))
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="settings repertoire-page">
      <header className="ws-header">
        <h1>Repertoire</h1>
        {orphans.length > 0 ? (
          <div className="segmented small">
            <button className={showOrphans ? "" : "active"} onClick={() => setShowOrphans(false)}>
              Features ({filtered ? `${found.length} of ${items.length}` : items.length})
            </button>
            <button className={showOrphans ? "active" : ""} onClick={() => setShowOrphans(true)} title="Repos dropped from a feature by archiving them: their branches are kept">
              Dropped repos ({filtered ? `${foundOrphans.length} of ${orphans.length}` : orphans.length})
            </button>
          </div>
        ) : (
          <span className="muted">
            {filtered ? `${found.length} of ${items.length}` : items.length} archived feature{items.length === 1 ? "" : "s"}: what you have played
          </span>
        )}
      </header>
      <div className="repertoire-search">
        <input autoFocus className="repertoire-text" value={text} placeholder={showOrphans ? "Branch, or its feature's name or title…" : "Name or title…"} onChange={(e) => setText(e.target.value)} />
        <label className="repertoire-field">
          <span className="muted small">{showOrphans ? "Dropped from" : "Archived from"}</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="repertoire-field">
          <span className="muted small">to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="repertoire-field">
          <span className="muted small">With repos</span>
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) setRepos([...repos, e.target.value]);
            }}
          >
            <option value="">add repo…</option>
            {allRepos
              .filter((r) => !repos.includes(r))
              .map((r) => (
                <option key={r} value={r}>
                  {repoLabel(r)}
                </option>
              ))}
          </select>
        </label>
        {repos.length > 0 && (
          <span className="repertoire-chips" title={showOrphans ? "Dropped repos: any of these" : "Features that included all of these"}>
            {repos.map((r) => (
              <span key={r} className="repertoire-repo active repertoire-chip">
                {repoLabel(r)}
                <button className="repertoire-chip-x" title={`Remove ${repoLabel(r)}`} onClick={() => toggleRepo(r)}>
                  ×
                </button>
              </span>
            ))}
          </span>
        )}
        {filtered && (
          <button
            className="link"
            onClick={() => {
              setText("");
              setFrom("");
              setTo("");
              setRepos([]);
            }}
          >
            Clear
          </button>
        )}
      </div>
      <div className="repertoire-ranges">
        {RANGES.map((r) => (
          <button
            key={r.label}
            className={`repertoire-range${from === r.from() && !to ? " active" : ""}`}
            onClick={() => {
              setFrom(r.from());
              setTo("");
            }}
          >
            {r.label}
          </button>
        ))}
      </div>
      {showOrphans && (
        <div className="repertoire-list">
          {foundOrphans.map((o) => (
            <button key={o.key} className="repertoire-row" onClick={o.open} title={`Open ${nameLabel(o.feature)}${o.featureArchived ? " (archived)" : ""}: the feature it was dropped from`}>
              <span className="repertoire-name">{repoLabel(o.repo)}</span>
              <span className="repertoire-title">
                <code>{o.branch}</code>
                {o.pr ? ` · PR #${o.pr}` : ""}
              </span>
              <span className="repertoire-repos">
                <span className="repertoire-repo">
                  from {nameLabel(o.feature)}
                  {o.title ? `: ${o.title}` : ""}
                  {o.featureArchived ? " (archived)" : ""}
                </span>
              </span>
              <span className="muted small repertoire-date">{day(o.date)}</span>
            </button>
          ))}
          {!foundOrphans.length && <div className="muted">Nothing matches.</div>}
        </div>
      )}
      <div className="repertoire-list" hidden={showOrphans}>
        {found.map((i) => (
          <button key={i.key} className="repertoire-row repertoire-row-notes" onClick={i.open} title="Open it (read-only; Encore… plays it again)">
            <span className="repertoire-name">{nameLabel(i.name)}</span>
            <span className="repertoire-title">{i.title ?? ""}</span>
            <span className="repertoire-repos">
              {i.repos.map((r) => (
                <span
                  key={r}
                  className={`repertoire-repo repertoire-repo-pick${repos.includes(r) ? " active" : ""}`}
                  title={repos.includes(r) ? `Stop filtering by ${repoLabel(r)}` : `Only features with ${repoLabel(r)} too`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleRepo(r);
                  }}
                >
                  {repoLabel(r)}
                </span>
              ))}
            </span>
            {i.notes ? (
              <span
                className="repertoire-notes"
                title="Its liner notes: what it was about, its PRs and what it took"
                onClick={(e) => {
                  e.stopPropagation();
                  i.notes!();
                }}
              >
                Liner notes
              </span>
            ) : (
              <span />
            )}
            <span className="muted small repertoire-date" title={`Started ${day(i.created)}`}>
              {day(i.date)}
            </span>
          </button>
        ))}
        {!found.length && <div className="muted">{items.length ? "Nothing matches." : "Nothing archived yet."}</div>}
      </div>
    </div>
  );
}
