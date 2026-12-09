// Where a repo's branch comes from when it joins a feature: a new branch from its base (the usual), a new
// branch from a tag (its PRs into a branch the user picks), or an existing branch or PR taken over, found
// by name, PR number or words in the PR's title. A branch checked out in another worktree on this machine
// is taken over by moving that worktree in.
import { useEffect, useState } from "react";
import type { BranchChoice, CheckedOut, DroppedRepo, PrChoice, RepoStarts, StartFrom, TagChoice } from "../../shared/types.ts";

const api = window.superconductor;

/** What the button says: the base, the tag (and where its PRs go), or the branch (and PR) taken over. */
export const startLabel = (v: StartFrom | null | undefined, base = "base") =>
  v ? (v.tag ? `tag ${v.tag.name} → ${v.tag.target}` : v.revive ? `revive ${v.branch}` : v.pr ? `#${v.pr.number} ${v.branch}` : v.branch) : `new from ${base}`;

/** The button's tooltip. */
const startTitle = (v: StartFrom | null | undefined, base?: string) =>
  !v
    ? "Start a new branch from the base, or from a tag, or take over an existing branch or PR"
    : v.tag
      ? `A new branch from tag ${v.tag.name}; its PRs go into ${v.tag.target}${v.tag.target === base ? "" : ` (made on origin at the tag if it is not there${base ? `; merged into ${base} later` : ""})`}`
      : `Takes over ${v.branch}${v.pr ? ` (PR #${v.pr.number} by ${v.pr.author})` : ""} instead of starting a new branch`;

/** Why a branch cannot be taken over, if it cannot. */
const blocked = (c?: CheckedOut) =>
  c?.feature ? `already in the feature ${c.feature}` : c?.main ? "checked out in the repo's main checkout: switch it to another branch first" : null;

const where = (c?: CheckedOut) => (c && !c.main && !c.feature && c.path ? `↪ moves the worktree in from ${c.path.replace(/^\/Users\/[^/]+/, "~")}` : null);

export function StartFromPicker(props: {
  repo: string;
  value: StartFrom | null | undefined;
  onChange: (v: StartFrom | null) => void;
  compact?: boolean;
  /** Branches this feature dropped (archived) for the repo: offered first, to revive. */
  revivable?: DroppedRepo[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<RepoStarts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /** The tag clicked: where its PRs should go is asked for next. */
  const [tag, setTag] = useState<{ name: string; target: string } | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await api.repoStarts(props.repo, query);
      if (!live) return;
      setLoading(false);
      if (r.ok) (setFound(r.value), setError(null));
      else setError(r.error);
    }, query ? 300 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, query, props.repo]);
  const base = found?.base.replace(/^origin\//, "") ?? "base";
  const choose = (v: StartFrom | null) => {
    props.onChange(v);
    setOpen(false);
    setTag(null);
  };
  const pickTag = (t: TagChoice) => setTag({ name: t.name, target: props.value?.tag?.name === t.name ? props.value.tag.target : `hotfix/${t.name}` });
  const useTag = () => tag?.target.trim() && choose({ branch: "", tag: { name: tag.name, target: tag.target.trim() } });
  const pr = (p: PrChoice): StartFrom => ({ branch: p.branch, pr: { number: p.number, title: p.title, author: p.author, base: p.base, fork: p.fork, url: p.url, mine: p.mine } });
  return (
    <span className="info-wrap">
      <button
        className={`start-from${props.value ? " taken" : ""}`}
        title={startTitle(props.value, found ? base : undefined)}
        onClick={(e) => (e.stopPropagation(), setOpen(!open))}
      >
        ⎇ {startLabel(props.value, found ? base : props.compact ? "base" : "base")} ▾
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover start-from-popover" onClick={(e) => e.stopPropagation()}>
            <input autoFocus value={query} placeholder="Branch, PR number, tag or words…" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setOpen(false))} />
            <div className="start-from-list">
              {(props.revivable ?? []).map((d) => (
                <button key={`revive${d.branch}`} className={`add-repo-item${props.value?.revive && props.value.branch === d.branch ? " at" : ""}`} onClick={() => choose({ branch: d.branch, revive: true })}>
                  <b>
                    Revive <code>{d.branch}</code>
                  </b>
                  <span className="muted small">
                    dropped from this feature {d.droppedAt.slice(0, 10)}
                    {d.pr ? ` · PR #${d.pr}` : ""}
                  </span>
                </button>
              ))}
              <button className={`add-repo-item${!props.value ? " at" : ""}`} onClick={() => choose(null)}>
                <b>A new branch from {base}</b>
                <span className="muted small">the usual start</span>
              </button>
              {loading && !found && <span className="muted small">Looking…</span>}
              {error && <span className="del small">{error}</span>}
              {found && found.prs.length > 0 && <div className="start-from-head muted small">Open pull requests</div>}
              {found?.prs.map((p) => {
                const no = blocked(p.checkedOut);
                return (
                  <button key={`pr${p.number}`} className={`add-repo-item${props.value?.pr?.number === p.number ? " at" : ""}`} disabled={Boolean(no)} title={no ?? p.url} onClick={() => choose(pr(p))}>
                    <b>
                      #{p.number} {p.title}
                    </b>
                    <span className="muted small">
                      {p.mine ? "yours" : `${p.author}'s`} · <code>{p.branch}</code>
                      {p.draft ? " · draft" : ""}
                      {p.fork ? " · from a fork" : ""}
                    </span>
                    {(no || where(p.checkedOut)) && <span className={no ? "del small" : "muted small"}>{no ?? where(p.checkedOut)}</span>}
                  </button>
                );
              })}
              {found?.prError && <span className="muted small">PRs: {found.prError}</span>}
              {found && found.branches.length > 0 && <div className="start-from-head muted small">Branches</div>}
              {found?.branches.map((b: BranchChoice) => {
                const no = blocked(b.checkedOut);
                return (
                  <button key={b.branch} className={`add-repo-item${props.value && !props.value.pr && props.value.branch === b.branch ? " at" : ""}`} disabled={Boolean(no)} title={no ?? b.subject} onClick={() => choose({ branch: b.branch })}>
                    <b>
                      <code>{b.branch}</code>
                    </b>
                    <span className="muted small">
                      {b.date.slice(0, 10)} · {b.local ? (b.remote ? "here and on origin" : "only here") : "on origin"}
                    </span>
                    {(no || where(b.checkedOut)) && <span className={no ? "del small" : "muted small"}>{no ?? where(b.checkedOut)}</span>}
                  </button>
                );
              })}
              {found && found.tags.length > 0 && <div className="start-from-head muted small">Tags</div>}
              {found?.tags.map((t) =>
                tag?.name === t.name ? (
                  <div key={`tag${t.name}`} className="start-from-tag">
                    <span className="small">
                      A new branch from <code>{t.name}</code>, PR into:
                    </span>
                    <span className="row">
                      <input
                        autoFocus
                        value={tag.target}
                        placeholder="branch on origin"
                        title="The branch its PRs go into: made at the tag on origin if it is not there"
                        onChange={(e) => setTag({ ...tag, target: e.target.value })}
                        onKeyDown={(e) => (e.key === "Enter" ? useTag() : e.key === "Escape" && (e.stopPropagation(), setTag(null)))}
                      />
                      <button className="primary" disabled={!tag.target.trim()} onClick={useTag}>
                        Use
                      </button>
                    </span>
                    <span className="row small">
                      {[`hotfix/${t.name}`, base].map((b) => (
                        <button key={b} className={`link${tag.target === b ? " at" : ""}`} onClick={() => setTag({ ...tag, target: b })}>
                          {b}
                        </button>
                      ))}
                    </span>
                  </div>
                ) : (
                  <button key={`tag${t.name}`} className={`add-repo-item${props.value?.tag?.name === t.name ? " at" : ""}`} title={t.subject} onClick={() => pickTag(t)}>
                    <b>
                      Tag <code>{t.name}</code>
                    </b>
                    <span className="muted small">
                      {t.date.slice(0, 10)}
                      {t.subject ? ` · ${t.subject}` : ""}
                    </span>
                  </button>
                ),
              )}
              {found && !found.prs.length && !found.branches.length && !found.tags.length && query && <span className="muted small">Nothing matches "{query}".</span>}
            </div>
          </div>
        </>
      )}
    </span>
  );
}
