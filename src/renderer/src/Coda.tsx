// The Coda view: what finished features teach each repo. Coda runs work in the background (never as
// chats); the lessons they propose wait here until the user learns or forgets each one. A run that
// proposes nothing never shows. Below, each repo's lessons in force, to read and forget.
import { useEffect, useState } from "react";
import { useInstanceEpoch } from "./instance.ts";
import { type CodaOverview, type CodaRun, type Lesson, LESSON_SOURCES, lessonVerdict } from "../../shared/coda.ts";
import { nameLabel } from "../../shared/songs.ts";
import { LawsOfTheLand } from "./Laws.tsx";

const api = window.superconductor;

/** The Coda view's data, read again whenever lessons or runs change. `pending`: proposals waiting (the sidebar icon's count). */
export function useCoda(runsKey: string) {
  const [view, setView] = useState<CodaOverview | null>(null);
  const epoch = useInstanceEpoch();
  useEffect(() => {
    let alive = true;
    const load = () => void api.codaOverview().then((v) => alive && setView(v));
    load();
    const off = api.onLessonsChanged(load);
    return () => {
      alive = false;
      off();
    };
    // runsKey: the runs under way (from the state), so a run starting or ending reloads the view; epoch: another instance shown.
  }, [runsKey, epoch]);
  return view;
}

const sourceLabel = (s: Lesson["source"]) => LESSON_SOURCES.find((x) => x.value === s)?.label ?? s;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const song = (r: { name: string; title?: string }) => `${nameLabel(r.name)}${r.title ? ` · ${r.title}` : ""}`;
const isUrl = (s: string) => /^https:\/\//.test(s);

export function CodaScreen({ view }: { view: CodaOverview | null }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());

  const act = async (key: string, run: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy((b) => new Set(b).add(key));
    const r = await run();
    setBusy((b) => {
      const n = new Set(b);
      n.delete(key);
      return n;
    });
    if (!r.ok) setError(r.error ?? "That did not work.");
  };

  const running = view?.runs.filter((r) => !r.error) ?? [];
  const failed = view?.runs.filter((r) => r.error) ?? [];
  const proposals = view?.proposals ?? [];
  // Grouped by the run that proposed them (one feature's coda), oldest first.
  const groups = [...new Set(proposals.map((p) => p.lesson.proposed!.run))].map((run) => {
    const items = proposals.filter((p) => p.lesson.proposed!.run === run);
    const l = items[0].lesson;
    return { run, name: l.feature ?? "", title: l.proposed?.title, at: l.proposed!.at, items };
  });
  const lessonOf = (repo: string, id: string) => view?.learnt.find((r) => r.repo === repo)?.lessons.find((l) => l.id === id);

  return (
    <div className="settings board coda-view">
      <header className="ws-header">
        <h1>Coda</h1>
        <span className="spacer" />
        {proposals.length > 0 && (
          <span className="muted small">
            {proposals.length} lesson{proposals.length === 1 ? "" : "s"} to look at
          </span>
        )}
      </header>
      <p className="muted small">
        Once a feature's PRs are merged, Coda looks back over its reviews, CI and your corrections for lessons its repos should keep. Learn one and every new chat in
        that repo is told it; forget it and it is gone. Features with nothing worth keeping do not show. Kept on this machine only, never in the repos.
      </p>
      {error && (
        <p className="del small">
          {error}{" "}
          <button className="link small" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      )}
      {!view && <p className="muted">Reading the lessons…</p>}

      {(running.length > 0 || failed.length > 0) && (
        <section className="coda-runs">
          {running.map((r) => (
            <div key={r.id} className="coda-run muted small" title={`Started ${when(r.startedAt)}; ${r.repos.join(", ")}`}>
              <span className="coda-listening">♪</span> Listening back to <b>{song(r)}</b> for lessons for {r.repos.join(", ")}…
            </div>
          ))}
          {failed.map((r: CodaRun) => (
            <div key={r.id} className="coda-run small">
              <span className="del">Coda for {song(r)} did not finish:</span> <span className="muted">{r.error}</span>{" "}
              <button className="link small" onClick={() => void act(r.id, () => api.dismissCodaRun(r.id))}>
                Dismiss
              </button>
            </div>
          ))}
        </section>
      )}

      {view && !groups.length && !running.length && (
        <p className="muted coda-empty">Nothing to look at. Lessons a finished feature could teach show here; most features teach nothing new.</p>
      )}

      {groups.map((g) => (
        <section key={g.run} className="coda-group">
          <h2>
            {song(g)} <span className="muted small">{when(g.at)}</span>
          </h2>
          {g.items.map(({ repo, lesson: l }) => {
            const key = `${repo}:${l.id}`;
            const replaces = l.proposed?.replaces ? lessonOf(repo, l.proposed.replaces) : undefined;
            return (
              <div key={key} className="lesson coda-proposal">
                <div className="coda-proposal-top">
                  <div className="coda-proposal-text">
                    <div className="lesson-rule">{l.rule}</div>
                    {l.why && <div className="muted small">{l.why}</div>}
                    {replaces && (
                      <div className="small coda-replaces" title="Learning this one retires the lesson it replaces">
                        <span className="muted">Replaces:</span> <s>{replaces.rule}</s>
                      </div>
                    )}
                  </div>
                  <div className="coda-actions">
                    <button className="primary" disabled={busy.has(key)} onClick={() => void act(key, () => api.learnLesson(repo, l.id))} title={`Keep it: every new chat in ${repo} is told it`}>
                      Learn
                    </button>
                    <button disabled={busy.has(key)} onClick={() => void act(key, () => api.forgetLesson(repo, l.id))} title="Drop it: nobody is told it, and Coda does not propose it again">
                      Forget
                    </button>
                  </div>
                </div>
                <div className="lesson-meta muted small">
                  <span className="coda-repo">{repo}</span>
                  <span className={`lesson-source src-${l.source}`}>{sourceLabel(l.source)}</span>
                  <span>seen {l.seen}×</span>
                  {l.evidence.map((e, i) =>
                    isUrl(e) ? (
                      <button key={e} className="link small" onClick={() => void api.openUrl(e)} title={e}>
                        {evidenceLabel(e, i)}
                      </button>
                    ) : (
                      <span key={e} title={e}>
                        {e.length > 40 ? `${e.slice(0, 39)}…` : e}
                      </span>
                    ),
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ))}

      {view && <LawsOfTheLand laws={view.laws} onError={setError} />}

      {view && view.learnt.length > 0 && (
        <section className="coda-learnt">
          <h2>Learnt</h2>
          <p className="muted small">The lessons in force, per repo: every new chat in the repo is told them.</p>
          {view.learnt.map(({ repo, lessons }) => {
            const shown = open.has(repo);
            return (
              <div key={repo} className="coda-learnt-repo">
                <h3
                  className="planning-toggle"
                  onClick={() =>
                    setOpen((o) => {
                      const n = new Set(o);
                      if (!n.delete(repo)) n.add(repo);
                      return n;
                    })
                  }
                  aria-expanded={shown}
                >
                  <span className="planning-marker">{shown ? "▾" : "▸"}</span>
                  {repo} <span className="muted">({lessons.length})</span>
                </h3>
                {shown &&
                  lessons.map((l) => {
                    const key = `${repo}:${l.id}`;
                    const v = lessonVerdict(l);
                    return (
                      <div key={key} className="lesson">
                        <div className="coda-proposal-top">
                          <div className="coda-proposal-text">
                            <div className="lesson-rule">{l.rule}</div>
                            {l.why && <div className="muted small">{l.why}</div>}
                          </div>
                          <div className="coda-actions">
                            <button className="small" disabled={busy.has(key)} onClick={() => void act(key, () => api.makeLaw(repo, l.id))} title="Make this a law of the land: every chat in every hall is told it, whatever the repo (the repo's own copy is retired)">
                              Make law
                            </button>
                            <button className="small" disabled={busy.has(key)} onClick={() => void act(key, () => api.forgetLesson(repo, l.id))} title="Stop telling the agents this lesson (kept for the record in the repo's Lessons tab)">
                              Forget
                            </button>
                          </div>
                        </div>
                        <div className="lesson-meta muted small">
                          <span className={`lesson-source src-${l.source}`}>{sourceLabel(l.source)}</span>
                          <span className={`verdict-${v.kind}`}>{v.label}</span>
                          {l.feature && <span>from {nameLabel(l.feature)}</span>}
                        </div>
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

/** A review thread or PR link, short: "#12 comment", "PR #12", else "source n". */
function evidenceLabel(url: string, i: number): string {
  const pr = /\/pull\/(\d+)(#discussion_r|#pullrequestreview-|#issuecomment-)?/.exec(url);
  if (pr) return pr[2] ? `#${pr[1]} comment` : `PR #${pr[1]}`;
  return `source ${i + 1}`;
}
