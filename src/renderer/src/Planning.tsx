// Planning: the open Jira issues assigned to the user, and those the user tests, per orchestra and concert.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { concertFoldId, filterByQuery, filterByStatus, foldIds, lineFoldId, matchesQuery, statusesOf, uniqueCount } from "../../shared/planning.ts";
import { useCommand } from "./commands.ts";
import type { PlanningGroup, PlanningIssue, PlanningView } from "../../shared/types.ts";
import type { Prefill } from "../../shared/prefill.ts";

const api = window.superconductor;
/** The statuses turned off in the filter, and the headings folded, kept across reloads. */
const HIDDEN_STATUSES = "planning.hiddenStatuses";
const COLLAPSED = "planning.collapsed";

/** A set of strings kept in localStorage (a JSON array): the set, a toggle for one, and a replacement. */
function useStoredSet(key: string): [Set<string>, (v: string) => void, (s: Set<string>) => void] {
  const [set, setSet] = useState<Set<string>>(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  });
  // From the latest set (not this render's), so two changes in one tick both count.
  const change = (next: (s: Set<string>) => Set<string>) =>
    setSet((prev) => {
      const s = next(prev);
      localStorage.setItem(key, JSON.stringify([...s]));
      return s;
    });
  const save = (s: Set<string>) => change(() => s);
  const toggle = (v: string) =>
    change((prev) => {
      const s = new Set(prev);
      if (!s.delete(v)) s.add(v);
      return s;
    });
  return [set, toggle, save];
}

/** Folding headings: which ids are folded, and a toggle. */
type Fold = { collapsed: Set<string>; toggle: (id: string) => void };

/** A heading that folds what follows it: a marker, the title and a count. */
function Toggle({ as: H, id, fold, count, children }: { as: "h2" | "h3" | "h4"; id: string; fold: Fold; count: number; children: ReactNode }) {
  const open = !fold.collapsed.has(id);
  return (
    <H className="planning-toggle" onClick={() => fold.toggle(id)} aria-expanded={open} title={open ? "Collapse" : "Expand"}>
      <span className="planning-marker">{open ? "▾" : "▸"}</span>
      {children} <span className="muted">({count})</span>
    </H>
  );
}

/** `fresh`: keys newly assigned since Planning was last open (marked). `onConfigure`: opens Configure at Jira. `onMakeMusic`: opens Make music on an issue. */
export function PlanningScreen(props: { fresh: string[]; onConfigure: () => void; onMakeMusic: (p: Prefill) => void }) {
  const [view, setView] = useState<PlanningView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  // A load asked for while another runs (a mark changed) is done once the running one ends: its result may predate the change.
  const again = useRef(false);
  const load = async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    setLoading(true);
    try {
      setView(await api.planning());
      setFailed(null);
    } catch (e) {
      setFailed((e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ""));
    } finally {
      busy.current = false;
      setLoading(false);
      if (again.current) {
        again.current = false;
        void load();
      }
    }
  };
  useEffect(() => void load(), []);
  // The 5-minute check found newly assigned issues: show them (a look of Planning's own announces nothing new).
  useEffect(() => api.onPlanningNew(() => void load()), []);

  // Marks or unmarks an issue as current; the screen shows the change at once and the next load confirms it.
  const mark = async (url: string, on: boolean) => {
    setView((v) => v && { ...v, current: on ? v.current : v.current.filter((i) => i.url !== url) });
    await api.planningCurrent(url, on);
    void load();
  };
  const [hidden, toggleStatus, setHidden] = useStoredSet(HIDDEN_STATUSES);
  const [collapsed, toggleFold, setCollapsed] = useStoredSet(COLLAPSED);
  // The search (not kept). While it is set every heading shows open, so no match hides in a folded one: folding
  // then is the search's own, forgotten with it, and the saved folds come back unchanged.
  const [q, setQ] = useState("");
  const [searchFolds, setSearchFolds] = useState<Set<string>>(new Set());
  const search = useRef<HTMLInputElement>(null);
  const query = (v: string) => {
    setQ(v);
    if (!v.trim()) setSearchFolds(new Set());
  };
  const searching = q.trim() !== "";
  const fold: Fold = searching
    ? {
        collapsed: searchFolds,
        toggle: (id) =>
          setSearchFolds((prev) => {
            const s = new Set(prev);
            if (!s.delete(id)) s.add(id);
            return s;
          }),
      }
    : { collapsed, toggle: toggleFold };
  // Cmd/Ctrl+F finds in Planning while it is shown: the menu's Find (its accelerator) and the key itself.
  const focusSearch = () => {
    search.current?.focus();
    search.current?.select();
  };
  useCommand((c) => c === "findInChat" && focusSearch());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f" && search.current) {
        e.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Every heading that folds, filter-hidden groups included (the tester section shows no groups while no Jira has a
  // tester field). Expand all and Collapse all change the folds in use: the search's own while searching.
  const showsTesting = !!view && view.noTester.length < view.setups;
  const foldable = view ? [...foldIds("assigned", view.assigned), ...foldIds("testing", showsTesting ? view.testing : [])] : [];
  const setFolds = searching ? setSearchFolds : setCollapsed;
  const anyFolded = foldable.some((id) => fold.collapsed.has(id));
  const allFolded = foldable.every((id) => fold.collapsed.has(id));
  const fresh = new Set(props.fresh);
  const statuses = view ? statusesOf([view.assigned, view.testing]) : [];
  const assigned = view ? filterByQuery(filterByStatus(view.assigned, hidden), q) : [];
  const testing = view ? filterByQuery(filterByStatus(view.testing, hidden), q) : [];
  const currentShown = view ? view.current.filter((i) => matchesQuery(i, q, i)) : [];
  // Matches the status filter hides, per section (the hint to show all statuses).
  const hiddenMatches = (all: PlanningGroup[], shown: PlanningGroup[]) => (searching && hidden.size ? uniqueCount(filterByQuery(all, q)) - uniqueCount(shown) : 0);
  const searchOpts = { query: q.trim(), showAll: () => setHidden(new Set()) };
  const nothing = (what: string) => (view?.errors.length ? "Nothing found (Jira could not be read in full: see above)." : what);
  const current = new Set(view?.current.map((i) => i.url));
  return (
    <div className="settings board planning">
      <header className="ws-header">
        <h1>Planning</h1>
        <span className="spacer" />
        {view && view.setups > 0 && (
          <input
            ref={search}
            type="search"
            className="planning-search"
            placeholder="Search key, summary, status…"
            aria-label="Search Planning"
            value={q}
            onChange={(e) => query(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                query("");
              }
            }}
          />
        )}
        {view && <span className="muted small">Fetched {new Date(view.fetchedAt).toLocaleTimeString()}</span>}
        {view && view.setups > 0 && (
          <>
            <button onClick={() => setFolds(new Set())} disabled={!anyFolded} title="Unfold every heading">
              Expand all
            </button>
            <button onClick={() => setFolds(new Set(foldable))} disabled={allFolded} title="Fold every heading">
              Collapse all
            </button>
          </>
        )}
        <button onClick={() => void load()} disabled={loading}>
          {loading ? "Fetching…" : "Refresh"}
        </button>
      </header>
      {failed && <p className="del">{failed}</p>}
      {view && view.setups === 0 && (
        <p className="muted">
          Jira is not set up: add the site, email and API token in{" "}
          <button className="link" onClick={props.onConfigure}>
            Configure → Music & Jira
          </button>
          .
        </p>
      )}
      {view?.errors.map((e) => (
        <p key={e} className="planning-error">
          ✗ {e}
        </p>
      ))}
      {!view && !failed && <p className="muted">Fetching from Jira…</p>}
      {view && view.setups > 0 && statuses.length > 0 && (
        <div className="planning-filter">
          <span className="muted small">Status:</span>
          {statuses.map((s) => {
            const off = hidden.has(s.status);
            return (
              <button
                key={s.status}
                className={`jira-status jc-${s.category} planning-chip${off ? " off" : ""}`}
                onClick={() => toggleStatus(s.status)}
                aria-pressed={!off}
                title={off ? `Show ${s.status}` : `Hide ${s.status}`}
              >
                <span className="jira-state">
                  {s.status} ({s.count})
                </span>
              </button>
            );
          })}
          <button className="link small" onClick={() => setHidden(new Set())} disabled={!statuses.some((s) => hidden.has(s.status))}>
            All
          </button>
        </div>
      )}
      {view && view.setups > 0 && (
        <>
          {view.current.length > 0 && (
            <section className="planning-current">
              <h2>
                Current <span className="muted">{currentShown.length}</span>
              </h2>
              {currentShown.length === 0 ? (
                <p className="muted">Nothing matches “{q.trim()}”.</p>
              ) : (
                <div className="board-rows">
                  {currentShown.map((i) => (
                    <IssueRow key={i.url} i={i} fresh={fresh.has(i.key)} current onMark={mark} line={i.line} onMakeMusic={() => props.onMakeMusic({ key: i.key, summary: i.summary, line: i.line, concert: i.concert })} />
                  ))}
                </div>
              )}
            </section>
          )}
          <section>
            <Toggle as="h2" id="assigned" fold={fold} count={uniqueCount(assigned)}>
              Assigned to me
            </Toggle>
            {!fold.collapsed.has("assigned") && (
              <div className="planning-nest">
                <Groups section="assigned" all={view.assigned} groups={assigned} fold={fold} {...searchOpts} hiddenMatches={hiddenMatches(view.assigned, assigned)} fresh={fresh} current={current} onMark={mark} onMakeMusic={props.onMakeMusic} empty={nothing("Nothing open is assigned to you.")} />
              </div>
            )}
          </section>
          <section>
            <Toggle as="h2" id="testing" fold={fold} count={uniqueCount(testing)}>
              I'm tester on
            </Toggle>
            {!fold.collapsed.has("testing") && (
              <div className="planning-nest">
                {view.noTester.length > 0 && (
                  <p className="muted small">
                    {view.noTester.length === view.setups ? "Set" : `For ${view.noTester.map((l) => (l ? `the ${l} orchestra's Jira` : "the general Jira")).join(", ")}: set`} the tester field in{" "}
                    <button className="link" onClick={props.onConfigure}>
                      Configure → Music & Jira
                    </button>{" "}
                    (its name, e.g. Tester, or its id, e.g. customfield_10050).
                  </p>
                )}
                {showsTesting && <Groups section="testing" all={view.testing} groups={testing} fold={fold} {...searchOpts} hiddenMatches={hiddenMatches(view.testing, testing)} fresh={new Set()} current={current} onMark={mark} empty={nothing("Nothing open names you as its tester.")} />}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

type Mark = (url: string, on: boolean) => void;

/**
 * Groups per orchestra (a heading when there is more than one Jira), then per concert, each heading folding.
 * `all`: before the status filter and search, `groups`: after them, in the same order. A group they emptied is
 * left out, and so is an orchestra left with none. `query`: the search (none: ""); `hiddenMatches`: how many of
 * its matches the status filter hides, offered back with `showAll`.
 */
function Groups({ section, all, groups, fold, fresh, current, onMark, empty, onMakeMusic, query, hiddenMatches, showAll }: { section: string; all: PlanningGroup[]; groups: PlanningGroup[]; fold: Fold; fresh: Set<string>; current: Set<string>; onMark: Mark; empty: string; onMakeMusic?: (p: Prefill) => void; query: string; hiddenMatches: number; showAll: () => void }) {
  if (!all.some((g) => g.issues.length)) return <p className="muted">{empty}</p>;
  const more = hiddenMatches > 0 && (
    <p className="muted small">
      {hiddenMatches} more {hiddenMatches === 1 ? "matches" : "match"} in hidden statuses.{" "}
      <button className="link" onClick={showAll}>
        Show all statuses
      </button>
    </p>
  );
  if (!groups.some((g) => g.issues.length))
    return (
      <>
        <p className="muted">{query ? `Nothing matches “${query}”.` : "Nothing matches the status filter."}</p>
        {more}
      </>
    );
  const shown = groups.filter((g, n) => g.issues.length || !all[n]?.issues.length);
  const lines = [...new Set(groups.map((g) => g.line ?? ""))];
  return (
    <>
      {more}
      {lines.map((line) => {
        const mine = shown.filter((g) => (g.line ?? "") === line);
        if (!mine.length) return null;
        const lineId = lineFoldId(section, line);
        const heading = lines.length > 1;
        return (
          <div key={line} className="planning-line">
            {heading && (
              <Toggle as="h3" id={lineId} fold={fold} count={uniqueCount(mine)}>
                {line || "General"}
              </Toggle>
            )}
            {!(heading && fold.collapsed.has(lineId)) && (
              <div className={heading ? "planning-nest" : undefined}>
                {mine.map((g) => {
                  const id = concertFoldId(section, line, g.concert);
                  return (
                    <div key={g.concert ?? ""} className="planning-group">
                      <Toggle as="h4" id={id} fold={fold} count={uniqueCount([g])}>
                        {g.concert ?? "Other"}
                      </Toggle>
                      {!fold.collapsed.has(id) && (
                        <div className="planning-nest">
                          {g.issues.length === 0 ? (
                            <p className="muted small">None.</p>
                          ) : (
                            <div className="board-rows">
                              {g.issues.map((i) => (
                                <IssueRow key={i.key} i={i} fresh={fresh.has(i.key)} current={current.has(i.url)} onMark={onMark} onMakeMusic={onMakeMusic && (() => onMakeMusic({ key: i.key, summary: i.summary, line: g.line, concert: g.concert }))} />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function IssueRow({ i, fresh, current, onMark, line, onMakeMusic }: { i: PlanningIssue; fresh: boolean; current: boolean; onMark: Mark; line?: string; onMakeMusic?: () => void }) {
  const open = () => void api.openUrl(i.url);
  return (
    <div className={`board-row planning-row${fresh ? " fresh" : ""}`} onClick={open} title={`Open ${i.key} in Jira`}>
      <div className="board-line">
        <button
          className={`link planning-star${current ? " on" : ""}`}
          title={current ? "Not current" : "Mark as current"}
          aria-pressed={current}
          onClick={(e) => {
            e.stopPropagation();
            onMark(i.url, !current);
          }}
        >
          {current ? "★" : "☆"}
        </button>
        <a
          className={`jira-status jc-${i.category}`}
          href={i.url}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            open();
          }}
        >
          {i.key}
          <span className="jira-state">{i.status}</span>
        </a>
        {i.type && <span className="muted small">{i.type}</span>}
        <span className="board-name">{i.summary}</span>
        {line && <span className="muted small">{line}</span>}
        <span className="spacer" />
        {fresh && <span className="badge-attn">new</span>}
        {i.updated && <span className="muted small">{new Date(i.updated).toLocaleDateString()}</span>}
        {onMakeMusic && (
          <button
            title={`Make music on ${i.key}`}
            onClick={(e) => {
              e.stopPropagation();
              onMakeMusic();
            }}
          >
            Make music
          </button>
        )}
      </div>
    </div>
  );
}
