// Liner notes: the static site of summaries of archived features and finished
// movements (core/linernotes.ts writes it), shown in a frame through the
// linernotes: protocol. Rebuild all writes every archived feature's notes
// again (the history, from what each archive holds).
import { useEffect, useState } from "react";

const api = window.superconductor;

export function LinerNotesView({ path, onPath }: { path: string | null; onPath: (p: string | null) => void }) {
  const [info, setInfo] = useState<{ root: string; exists: boolean } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Bumped whenever the notes change, so the frame shows them anew.
  const [version, setVersion] = useState(0);

  const load = () => void api.linerNotesInfo().then(setInfo);
  useEffect(() => {
    load();
    return api.onLinerNotes((p) => {
      if (p) setProgress(p);
      else {
        load();
        setVersion((v) => v + 1);
      }
    });
  }, []);

  const rebuild = async () => {
    setMessage(null);
    setProgress({ done: 0, total: 0 });
    const r = await api.rebuildLinerNotes();
    setProgress(null);
    if (!r.ok) setMessage(r.error);
    else setMessage(`${r.value.notes} note${r.value.notes === 1 ? "" : "s"} written${r.value.errors.length ? `; ${r.value.errors.length} could not be: ${r.value.errors.slice(0, 3).join("; ")}` : ""}.`);
  };

  const src = `linernotes://notes/${path ? `${path.replace(/^\/+/, "")}/index.html` : "index.html"}`;
  return (
    <div className="ws-view liner-notes-view">
      <header className="ws-header">
        <div>
          <h1>Liner notes</h1>
          <div className="muted small">What each archived feature and finished movement was about, its PRs and what it took. {info ? <span title={info.root}>{info.root}</span> : null}</div>
        </div>
        <span className="spacer" />
        {path && <button onClick={() => onPath(null)}>All notes</button>}
        {info?.exists && <button onClick={() => void api.openLinerNotesFolder()}>Open folder</button>}
        <button className="primary" disabled={Boolean(progress)} onClick={() => void rebuild()} title="Write every archived feature's notes again (asks GitHub for their PRs' descriptions the first time)">
          {progress ? (progress.total ? `Rebuilding… ${progress.done}/${progress.total}` : "Rebuilding…") : "Rebuild all"}
        </button>
      </header>
      {message && <div className="banner">{message}</div>}
      {info && !info.exists ? (
        <div className="liner-notes-empty muted">No liner notes yet. They are written when a feature is archived or a movement ends; Rebuild all writes them for every archived feature now.</div>
      ) : (
        <iframe key={`${src}#${version}`} className="liner-notes-frame" src={src} title="Liner notes" sandbox="allow-same-origin allow-popups" />
      )}
    </div>
  );
}
