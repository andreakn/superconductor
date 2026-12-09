// The feature's Artifacts tab: what its agents made besides code to check in (reports, analyses,
// diagrams, exports, screenshots), in the feature's artifacts/ folder. Newest first; markdown is
// shown rendered, images as images, text as text; anything else opens in its own app.
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Feature, FileContent } from "../../shared/types.ts";
import { useCommand } from "./commands.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;

type Artifact = { path: string; size: number; modified: string };

/** The feature's artifacts, read again every few seconds while the tab is open (and now and then otherwise, for its badge). */
export function useArtifacts(f: Feature, active: boolean) {
  const [list, setList] = useState<Artifact[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => void api.listArtifacts(f.id).then((l) => alive && setList(l));
    load();
    const t = setInterval(load, active ? 3000 : 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [f.id, active]);
  return list;
}

const size = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function ArtifactsView({ f, list }: { f: Feature; list: Artifact[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [content, setContent] = useState<FileContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = list.find((a) => a.path === picked) ?? list[0];
  const stamp = shown ? `${shown.path}@${shown.modified}` : "";
  const loaded = useRef("");

  // The shown artifact, read again when it changes on disk.
  useEffect(() => {
    if (!shown || loaded.current === stamp) return;
    loaded.current = stamp;
    void api.readArtifact(f.id, shown.path).then((r) => {
      if (r.ok) {
        setContent(r.value);
        setError(null);
      } else setError(r.error);
    });
  }, [f.id, stamp]);

  if (!list.length) {
    return (
      <div className="changes-empty muted">
        <p>No artifacts yet. The agents put what they make besides code here: reports, analyses, diagrams, exports, screenshots.</p>
        <p>
          They go in the feature's <code>artifacts/</code> folder.{" "}
          <button className="link" onClick={() => void api.openArtifact(f.id, null)}>
            Open the folder
          </button>
        </p>
      </div>
    );
  }
  const isMarkdown = shown && /\.(md|markdown)$/i.test(shown.path);
  return (
    <div className="artifacts">
      <div className="artifact-list">
        {list.map((a) => (
          <button key={a.path} className={`artifact-item${a === shown ? " active" : ""}`} onClick={() => setPicked(a.path)} title={a.path}>
            <span className="artifact-name">{a.path}</span>
            <span className="muted small">
              {when(a.modified)} · {size(a.size)}
            </span>
          </button>
        ))}
        <button className="link small" onClick={() => void api.openArtifact(f.id, null)}>
          Open the folder
        </button>
      </div>
      <div className="artifact-view">
        {shown && (
          <div className="row artifact-head">
            <b>{shown.path}</b>
            <span className="spacer" />
            <button onClick={() => void api.openArtifact(f.id, shown.path).then((r) => !r.ok && void tell(r.error))}>Open in its app</button>
          </div>
        )}
        {error ? (
          <div className="del">{error}</div>
        ) : !content ? (
          <div className="muted">Loading…</div>
        ) : content.kind === "image" ? (
          <img className="artifact-image" src={content.dataUrl} alt={shown?.path} />
        ) : content.kind === "text" ? (
          isMarkdown ? (
            <div className="msg-text artifact-markdown">
              <Markdown remarkPlugins={[remarkGfm]}>{content.text}</Markdown>
            </div>
          ) : (
            <pre className="artifact-text">{content.text}</pre>
          )
        ) : (
          <div className="muted">
            {content.kind === "tooLarge" ? `Too large to show here (${size(content.size)}).` : "Not something to show here."} Open it in its app.
          </div>
        )}
      </div>
    </div>
  );
}

type Attachment = { path: string; name: string; size: number; modified: string; batch: string; attached: string };

/**
 * The files attached in the feature's chats, read again like its artifacts (often while the tab is
 * open, now and then for its badge) and right away when a chat of it attaches files.
 */
export function useAttachments(f: Feature, active: boolean) {
  const [list, setList] = useState<Attachment[]>([]);
  useCommand((c) => {
    if (c === `attached:${f.id}`) void api.listAttachments(f.id).then(setList);
  });
  useEffect(() => {
    let alive = true;
    const load = () => void api.listAttachments(f.id).then((l) => alive && setList(l));
    load();
    const t = setInterval(load, active ? 3000 : 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [f.id, active]);
  return list;
}

/** A standalone chat's Attachments tab: every file attached to its messages, by upload, each opening in its app. */
export function AttachmentsView({ list }: { list: Attachment[] }) {
  if (!list.length) {
    return (
      <div className="changes-empty muted">
        <p>No attachments yet. Files you attach to a message show up here, so you can open them again later.</p>
        <p>To attach files, drop them on the message box, paste an image, or use its 📎 button.</p>
      </div>
    );
  }
  // Grouped by upload (one message's files), newest first as listed.
  const batches: { batch: string; files: Attachment[] }[] = [];
  for (const a of list) {
    const last = batches[batches.length - 1];
    if (last?.batch === a.batch) last.files.push(a);
    else batches.push({ batch: a.batch, files: [a] });
  }
  return (
    <div className="plan-view attachments">
      {batches.map((b) => (
        <section key={b.batch} className="attachment-batch">
          <h3 className="muted small">
            Attached {when(b.files[0].attached)} · {b.files.length} file{b.files.length === 1 ? "" : "s"}
          </h3>
          {b.files.map((a) => (
            <button key={a.path} className="artifact-item" title={`${a.path}\nClick to open it`} onClick={() => void api.openPath(a.path)}>
              <span className="artifact-name">📎 {a.name}</span>
              <span className="muted small">{size(a.size)}</span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
