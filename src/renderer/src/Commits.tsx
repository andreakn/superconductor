import { Fragment, useEffect, useMemo, useState } from "react";
import { type Commit, type CommitList, type FileChange, parsePatch } from "../../shared/diff.ts";
import type { Feature, FeatureRepo } from "../../shared/types.ts";
import { STATUS_LETTER } from "./Changes.tsx";

const api = window.superconductor;
const MAX_LINES = 4000;

/** "3 h ago" / "40 min ago" / a date when it is older than a week. */
const when = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 90) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  if (min < 7 * 1440) return `${Math.round(min / 1440)} d ago`;
  return new Date(iso).toLocaleDateString();
};

/** The repo's commits (the branch's own first, then its base's latest), and one commit's message and diff. */
export function CommitsView(props: { ws: Feature; repo: FeatureRepo }) {
  const { ws, repo } = props;
  const [list, setList] = useState<CommitList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (ws.archived) return;
    let alive = true;
    const load = async () => {
      if (document.hidden) return;
      const r = await api.commits(ws.id, repo.name);
      if (!alive) return;
      if (!r.ok) return setError(r.error);
      setError(null);
      // Keep the old object when nothing changed, so the details do not refetch.
      setList((prev) => (JSON.stringify(prev) === JSON.stringify(r.value) ? prev : r.value));
    };
    void load();
    const timer = setInterval(load, 10_000);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [ws.id, repo.name, ws.archived, tick]);

  if (ws.archived) return <div className="changes-empty muted">This feature is archived.</div>;

  const commits = list?.commits ?? [];
  const own = commits.filter((c) => c.own);
  const earlier = commits.filter((c) => !c.own);
  const commit = commits.find((c) => c.sha === selected) ?? own[0] ?? commits[0];

  const row = (c: Commit) => (
    <li key={c.sha}>
      <button className={c.sha === commit?.sha ? "active" : ""} onClick={() => setSelected(c.sha)} title={c.subject}>
        <span className="commit-subject">{c.subject || <i className="muted">(no message)</i>}</span>
        <span className="commit-meta">
          <code>{c.short}</code> {c.author} · {when(c.date)}
          {!c.pushed && <span className="commit-unpushed"> · not pushed</span>}
        </span>
      </button>
    </li>
  );

  return (
    <div className="changes">
      <div className="changes-bar">
        <span>
          {own.length} commit{own.length === 1 ? "" : "s"} on <code>{repo.branch}</code> <span className="muted">since</span> <code>{repo.baseRef}</code>
        </span>
        <span className="spacer" />
        <button onClick={() => setTick((t) => t + 1)}>Refresh</button>
      </div>
      {error && <div className="banner error">{error}</div>}
      {!list && !error && <div className="changes-empty muted">Loading…</div>}
      {list && commits.length === 0 && <div className="changes-empty muted">No commits.</div>}
      {list && commit && (
        <div className="changes-body">
          <ul className="file-list commit-list">
            {own.length === 0 && <li className="commit-group muted">No commits on this branch yet.</li>}
            {own.map(row)}
            {earlier.length > 0 && <li className="commit-group muted">Earlier, on {list.baseRef}</li>}
            {earlier.map(row)}
          </ul>
          <CommitDetails key={commit.sha} ws={ws} repo={repo.name} commit={commit} github={list.github} />
        </div>
      )}
    </div>
  );
}

function CommitDetails(props: { ws: Feature; repo: string; commit: Commit; github?: string }) {
  const { ws, repo, commit: c, github } = props;
  const [files, setFiles] = useState<FileChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void api.commitFiles(ws.id, repo, c.sha).then((r) => {
      if (!alive) return;
      if (r.ok) setFiles(r.value);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [ws.id, repo, c.sha]);

  const file = files?.find((f) => f.path === selected) ?? files?.[0];
  const totals = (files ?? []).reduce((t, f) => ({ add: t.add + f.additions, del: t.del + f.deletions }), { add: 0, del: 0 });
  const url = github && c.pushed ? `${github}/commit/${c.sha}` : null;

  return (
    <div className="commit-details">
      <div className="commit-head">
        <div className="commit-title">
          <b>{c.subject || "(no message)"}</b>
          <span className="spacer" />
          <CopySha sha={c.sha} />
          {url ? (
            <a className="small-btn" href={url} target="_blank" rel="noreferrer" title={url}>
              Open on GitHub ↗
            </a>
          ) : (
            <span className="muted small" title={github ? "Push the branch first" : "The repo's origin is not on GitHub"}>
              {github ? "Not on GitHub yet" : ""}
            </span>
          )}
        </div>
        <div className="commit-meta">
          <code>{c.short}</code> {c.author} · {new Date(c.date).toLocaleString()}
          {c.parents.length > 1 && <span> · merge (diff against its first parent)</span>}
        </div>
        {c.body && <pre className="commit-body">{c.body}</pre>}
        {files && (
          <div className="commit-meta">
            {files.length} file{files.length === 1 ? "" : "s"} changed <span className="add">+{totals.add}</span> <span className="del">−{totals.del}</span>
          </div>
        )}
      </div>
      {error && <div className="banner error">{error}</div>}
      {!files && !error && <div className="changes-empty muted">Loading…</div>}
      {files && files.length === 0 && <div className="changes-empty muted">No file changes.</div>}
      {file && (
        <div className="changes-body">
          <ul className="file-list">
            {files!.map((f) => (
              <li key={f.path}>
                <button className={f.path === file.path ? "active" : ""} onClick={() => setSelected(f.path)} title={f.path}>
                  <span className={`status st-${f.status}`}>{STATUS_LETTER[f.status]}</span>
                  <span className="file-name">
                    {f.path.split("/").pop()}
                    <span className="file-dir">{f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ""}</span>
                  </span>
                  <span className="add">+{f.additions}</span>
                  <span className="del">−{f.deletions}</span>
                </button>
              </li>
            ))}
          </ul>
          <CommitFileDiff key={file.path} ws={ws} repo={repo} sha={c.sha} file={file} />
        </div>
      )}
    </div>
  );
}

function CommitFileDiff(props: { ws: Feature; repo: string; sha: string; file: FileChange }) {
  const { ws, repo, sha, file } = props;
  const [patch, setPatch] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void api.commitPatch(ws.id, repo, sha, file.path).then((r) => {
      if (!alive) return;
      if (r.ok) setPatch(r.value);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [ws.id, repo, sha, file.path]);
  const hunks = useMemo(() => (patch ? parsePatch(patch) : []), [patch]);
  const lineCount = hunks.reduce((n, h) => n + h.lines.length, 0);

  return (
    <div className="file-diff">
      <div className="file-head">
        <span className="one-line">
          {file.oldPath && <span className="muted">{file.oldPath} → </span>}
          <b>{file.path}</b>
        </span>
      </div>
      {error && <div className="banner error">{error}</div>}
      {file.binary ? (
        <div className="changes-empty muted">Binary file, not shown.</div>
      ) : patch === null ? (
        !error && <div className="changes-empty muted">Loading…</div>
      ) : lineCount > MAX_LINES ? (
        <div className="changes-empty muted">This diff has {lineCount} lines, too many to show.</div>
      ) : (
        <table className="diff">
          <tbody>
            {hunks.map((h, hi) => (
              <Fragment key={hi}>
                <tr className="hunk">
                  <td colSpan={3}>{h.header}</td>
                </tr>
                {h.lines.map((l, li) => (
                  <tr key={li} className={`line ${l.type}`}>
                    <td className="ln">{l.old ?? ""}</td>
                    <td className="ln">{l.new ?? ""}</td>
                    <td className="code">
                      <span className="sign">{l.type === "add" ? "+" : l.type === "del" ? "−" : " "}</span>
                      {l.text}
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function CopySha({ sha }: { sha: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="small-btn"
      title={`Copy ${sha}`}
      onClick={async () => {
        await navigator.clipboard.writeText(sha);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied ✓" : "Copy SHA"}
    </button>
  );
}
