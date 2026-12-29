import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type ChangesDir, changesTree } from "../../shared/changestree.ts";
import { changeBlocks, type DiffComment, type DiffLine, type FileChange, lineMarks, markStops, nextStop, parsePatch, sideBySide, type WorkspaceChanges } from "../../shared/diff.ts";
import { blessableThread, type PrDetails, type PrThread, threadTrust } from "../../shared/github.ts";
import { sendableThread, threadsForFile } from "../../shared/prthreads.ts";
import type { Feature, FeatureRepo, FileContent, Result } from "../../shared/types.ts";
import { ContentView, VsCodeButton } from "./Files.tsx";
import { highlightLines, languageFor } from "./highlight.ts";
import { useCommand } from "./commands.ts";
import { useDeckPart } from "./deckReport.ts";
import { typingIn } from "./viewHistory.ts";
import { askConfirm, tell } from "./Dialog.tsx";

const api = window.superconductor;
const MAX_LINES = 4000;
const WIDTH_KEY = "superconductor-changes-list-width";
const MODE_KEY = "superconductor-changes-list-mode";
const LAYOUT_KEY = "superconductor-diff-layout";
/** The file list's width, kept between the bounds whatever the window size. */
const clampWidth = (w: number) => Math.max(160, Math.min(window.innerWidth - 300, w));

/**
 * Polls every repo's changes while the feature is open (no file watchers:
 * they behave differently on every OS).
 */
export function useFeatureChanges(ws: Feature): {
  byRepo: Record<string, WorkspaceChanges | undefined>;
  errors: Record<string, string | undefined>;
  refresh: () => void;
} {
  const [state, setState] = useState<{ byRepo: Record<string, WorkspaceChanges | undefined>; errors: Record<string, string | undefined> }>({
    byRepo: {},
    errors: {},
  });
  const [tick, setTick] = useState(0);
  const repoNames = ws.repos.map((r) => r.name).join();

  useEffect(() => {
    setState({ byRepo: {}, errors: {} });
  }, [ws.id]);

  useEffect(() => {
    if (ws.archived) return;
    let alive = true;
    const load = async () => {
      if (document.hidden) return;
      const results = await Promise.all(ws.repos.map(async (r) => [r.name, await api.changes(ws.id, r.name)] as const));
      if (!alive) return;
      setState((prev) => {
        const byRepo = { ...prev.byRepo };
        const errors: Record<string, string | undefined> = {};
        let changed = false;
        for (const [name, r] of results) {
          if (!r.ok) errors[name] = r.error;
          // Keep the old object when nothing changed, so views do not refetch.
          else if (JSON.stringify(prev.byRepo[name]) !== JSON.stringify(r.value)) {
            byRepo[name] = r.value;
            changed = true;
          }
        }
        const errorsChanged = JSON.stringify(errors) !== JSON.stringify(prev.errors);
        return changed || errorsChanged ? { byRepo, errors } : prev;
      });
    };
    void load();
    const timer = setInterval(load, 4000);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [ws.id, repoNames, ws.archived, tick]);

  return { ...state, refresh: () => setTick((t) => t + 1) };
}

export function ChangesView(props: {
  ws: Feature;
  repo: FeatureRepo;
  /** The user's comments in the whole feature not yet sent. */
  unsent: number;
  changes?: WorkspaceChanges;
  error?: string;
  comments: DiffComment[];
  refresh: () => void;
  onSendComments: () => void;
  /** A file to show first (from the Files tab's "Show changes"). */
  selectedPath?: string | null;
  /** The repo's PR as the overview last read it: its open review threads show at their lines. */
  pr?: PrDetails | null;
  /** After the user blessed or dismissed a thread here: read the PR again. */
  onPrChanged?: () => void;
  /** Sends the PR's threads with these URLs (all the sendable ones, without) to the repo's chat. */
  onSendPrThreads?: (urls?: string[]) => Promise<void>;
}) {
  const { ws, repo, changes, comments } = props;
  // The PR's open threads (resolved ones are not read; dismissed ones are not shown), while the PR is open.
  const prThreads = props.pr && (props.pr.state === "OPEN" || props.pr.state === "DRAFT") ? props.pr.threads.filter((t) => threadTrust(t) !== "dismissed") : [];
  const sendable = prThreads.filter(sendableThread).length;
  const [sending, setSending] = useState(false);
  const sendThreads = async (urls?: string[]) => {
    if (sending || !props.onSendPrThreads) return;
    setSending(true);
    try {
      await props.onSendPrThreads(urls);
    } finally {
      setSending(false);
    }
  };
  const [selected, setSelected] = useState<string | null>(props.selectedPath ?? null);
  // Folders the user closed in tree mode.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!props.selectedPath) return;
    setSelected(props.selectedPath);
    // Open the folders it is in, so it shows in tree mode.
    const p = props.selectedPath;
    setCollapsed((c) => new Set([...c].filter((d) => !p.startsWith(`${d}/`))));
  }, [props.selectedPath]);
  const [listWidth, setListWidth] = useState(() => clampWidth(Number(localStorage.getItem(WIDTH_KEY)) || 280));
  // The window can shrink below the width the list was given: keep it inside its limits.
  useEffect(() => {
    const onResize = () => setListWidth((w) => clampWidth(w));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const [listMode, setListModeRaw] = useState<"flat" | "tree">(() => (localStorage.getItem(MODE_KEY) === "tree" ? "tree" : "flat"));
  const setListMode = (m: "flat" | "tree") => {
    setListModeRaw(m);
    localStorage.setItem(MODE_KEY, m);
  };
  const files = changes?.files ?? [];
  const file = files.find((f) => f.path === selected) ?? files[0];
  const totals = files.reduce((t, f) => ({ add: t.add + f.additions, del: t.del + f.deletions }), { add: 0, del: 0 });
  // Rebuild the tree only when the set of paths changes, not on every poll.
  const pathsKey = files.map((f) => f.path).join("\n");
  const tree = useMemo(() => (listMode === "tree" ? changesTree(pathsKey ? pathsKey.split("\n") : []) : null), [listMode, pathsKey]);

  // The Stream Deck: which file is read, and its dial from file to file, in the order the list shows them.
  const root = useRef<HTMLDivElement>(null);
  const flat = (d: ChangesDir): string[] => [...d.dirs.flatMap(flat), ...d.files.map((f) => f.path)];
  const order = tree ? flat(tree) : files.map((f) => f.path);
  const fileAt = file ? order.indexOf(file.path) : -1;
  useCommand((c) => {
    if (!c.startsWith("deckFile:") || !order.length || !root.current?.getClientRects().length) return;
    // A file being edited here is left by its own buttons only.
    if (root.current.querySelector(".file-editor")) return;
    const by = Number(c.slice("deckFile:".length));
    // From the latest one chosen, so steps faster than a render each count.
    setSelected((was) => {
      const at = Math.max(0, order.indexOf(was ?? "") >= 0 ? order.indexOf(was ?? "") : fileAt);
      const path = order[(((at + by) % order.length) + order.length) % order.length];
      setCollapsed((s) => new Set([...s].filter((d) => !path.startsWith(`${d}/`))));
      return path;
    });
    requestAnimationFrame(() => root.current?.querySelector(".changes-files .active")?.scrollIntoView({ block: "nearest" }));
  });

  function startResize(e: React.MouseEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = listWidth;
    const userSelect = document.body.style.userSelect;
    const cursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    let width = startW;
    const move = (ev: MouseEvent) => {
      width = clampWidth(startW + ev.clientX - startX);
      setListWidth(width);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      document.body.style.userSelect = userSelect;
      document.body.style.cursor = cursor;
      localStorage.setItem(WIDTH_KEY, String(width));
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  const fileRow = (f: FileChange, depth?: number) => {
    const n = comments.filter((c) => c.file === f.path && !c.resolved).length;
    const onPr = prThreads.filter((t) => t.path === f.path).length;
    const name = f.path.split("/").pop();
    return (
      <li key={f.path}>
        <button
          className={f.path === file?.path ? "active" : ""}
          onClick={() => setSelected(f.path)}
          title={f.path}
          style={depth === undefined ? undefined : { paddingLeft: 6 + depth * 14 }}
        >
          <span className={`status st-${f.status}`}>{STATUS_LETTER[f.status]}</span>
          <span className="file-name">
            {name}
            {depth === undefined && <span className="file-dir">{f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ""}</span>}
          </span>
          {n > 0 && <span className="comment-count">💬{n}</span>}
          {onPr > 0 && (
            <span className="comment-count pr-count" title={`${onPr} open review thread${onPr === 1 ? "" : "s"} on the PR on GitHub`}>
              PR💬{onPr}
            </span>
          )}
          <span className="add">+{f.additions}</span>
          <span className="del">−{f.deletions}</span>
        </button>
      </li>
    );
  };

  const byPath = new Map(files.map((f) => [f.path, f]));
  const renderDir = (d: ChangesDir, depth: number): ReactNode[] => [
    ...d.dirs.flatMap((sub) => {
      const isOpen = !collapsed.has(sub.path);
      return [
        <li key={`dir:${sub.path}`}>
          <button
            className="changes-dir"
            style={{ paddingLeft: 6 + depth * 14 }}
            title={sub.path}
            onClick={() =>
              setCollapsed((c) => {
                const n = new Set(c);
                if (!n.delete(sub.path)) n.add(sub.path);
                return n;
              })
            }
          >
            <span className="twisty">{isOpen ? "▾" : "▸"}</span>
            <span className="file-name">{sub.name}</span>
          </button>
        </li>,
        ...(isOpen ? renderDir(sub, depth + 1) : []),
      ];
    }),
    ...d.files.flatMap((f) => {
      const change = byPath.get(f.path);
      return change ? [fileRow(change, depth)] : [];
    }),
  ];

  if (ws.archived) return <div className="changes-empty muted">This feature is archived.</div>;

  return (
    <div className="changes" ref={root}>
      <div className="changes-bar">
        <span>
          {files.length} file{files.length === 1 ? "" : "s"} changed <span className="add">+{totals.add}</span>{" "}
          <span className="del">−{totals.del}</span> <span className="muted">against</span> <code>{repo.baseRef}</code>
        </span>
        <span className="spacer" />
        <div className="segmented small" role="tablist" title="Show the files in a flat list or under their folders">
          <button className={listMode === "flat" ? "active" : ""} onClick={() => setListMode("flat")}>
            Flat
          </button>
          <button className={listMode === "tree" ? "active" : ""} onClick={() => setListMode("tree")}>
            Tree
          </button>
        </div>
        <button onClick={props.refresh}>Refresh</button>
        {props.unsent > 0 && (
          <button className="primary" onClick={props.onSendComments}>
            Send {props.unsent} comment{props.unsent === 1 ? "" : "s"} to the chat
          </button>
        )}
        {sendable > 0 && props.onSendPrThreads && (
          <button
            className="primary"
            disabled={sending}
            onClick={() => void sendThreads()}
            title="Copilot's, your own and the blessed open review threads on the PR, quoted in full, to the repo's chat"
          >
            Send {sendable} PR thread{sendable === 1 ? "" : "s"} to the chat
          </button>
        )}
      </div>
      {props.error && <div className="banner error">{props.error}</div>}
      {!changes && !props.error && <div className="changes-empty muted">Loading…</div>}
      {changes && files.length === 0 && <div className="changes-empty muted">No changes yet.</div>}
      {file && changes && (
        <div className="changes-body">
          <ul className="file-list changes-files" style={{ width: listWidth }}>
            {tree ? renderDir(tree, 0) : files.map((f) => fileRow(f))}
          </ul>
          <div className="changes-splitter" onMouseDown={startResize} title="Drag to resize" />
          <FileDiff
            key={file.path}
            ws={ws}
            repo={repo.name}
            file={file}
            changes={changes}
            place={{ at: fileAt + 1, of: order.length }}
            comments={comments.filter((c) => c.file === file.path)}
            refresh={props.refresh}
            prThreads={prThreads.filter((t) => t.path === file.path)}
            onPrChanged={props.onPrChanged}
            onSendThread={props.onSendPrThreads ? (url) => void sendThreads([url]) : undefined}
            sending={sending}
          />
        </div>
      )}
    </div>
  );
}

export const STATUS_LETTER: Record<FileChange["status"], string> = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
  untracked: "U",
};

function FileDiff(props: {
  ws: Feature;
  repo: string;
  file: FileChange;
  changes: WorkspaceChanges;
  /** Which of the changed files it is. */
  place: { at: number; of: number };
  comments: DiffComment[];
  refresh: () => void;
  prThreads: PrThread[];
  onPrChanged?: () => void;
  onSendThread?: (url: string) => void;
  sending: boolean;
}) {
  const { ws, repo, file, changes, comments } = props;
  const [patch, setPatch] = useState<string | null>(null);
  // Editing the worktree file in place: the text as read (to refuse a save over a change made meanwhile), the text
  // being edited (a textarea has "\n" line endings), and whether the file had "\r\n" ones to write back.
  const [editing, setEditing] = useState<{ original: string; text: string; crlf: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  // Bumped after this view changed the file itself, so the diff is read again even if the counts the poll compares stayed the same.
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState<string | null>(null);
  // Diff, the file as it was at the base (Original), or as it is now (Changed).
  const [mode, setModeRaw] = useState<"diff" | "original" | "changed">(() => (localStorage.getItem("superconductor-diff-mode") as "diff" | "original" | "changed" | null) ?? "diff");
  const setMode = (m: "diff" | "original" | "changed") => {
    setModeRaw(m);
    localStorage.setItem("superconductor-diff-mode", m);
  };
  // The diff as one column (Unified) or the old and new file side by side (Split).
  const [layout, setLayoutRaw] = useState<"unified" | "split">(() => (localStorage.getItem(LAYOUT_KEY) === "split" ? "split" : "unified"));
  const setLayout = (l: "unified" | "split") => {
    setLayoutRaw(l);
    localStorage.setItem(LAYOUT_KEY, l);
  };
  const [other, setOther] = useState<{ content?: FileContent | null; error?: string }>({});
  const isNew = file.status === "added" || file.status === "untracked";
  const isGone = file.status === "deleted";
  if ((mode === "original" && isNew) || (mode === "changed" && isGone)) setModeRaw("diff");
  useEffect(() => {
    if (mode === "diff") return;
    setOther({});
    let alive = true;
    const load =
      mode === "original" ? api.readBaseFile(ws.id, repo, file.oldPath ?? file.path) : api.readRepoFile(ws.id, repo, file.path);
    void load.then((r) => alive && setOther(r.ok ? { content: r.value } : { error: r.error }));
    return () => {
      alive = false;
    };
  }, [mode, ws.id, repo, file.path, changes, reload]);

  // Refetch whenever the changes poll found something new.
  useEffect(() => {
    let alive = true;
    void api.filePatch(ws.id, repo, file.path).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setPatch(r.value);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [ws.id, repo, file.path, changes, reload]);

  const baseName = file.path.slice(file.path.lastIndexOf("/") + 1);
  const hunks = useMemo(() => (patch ? parsePatch(patch) : []), [patch]);
  const lineCount = hunks.reduce((n, h) => n + h.lines.length, 0);
  const marks = useMemo(() => lineMarks(hunks), [hunks]);
  // Each line's highlighted HTML: the old side (context + removed) and the new side (context + added) are each highlighted as one text.
  const highlighted = useMemo(() => {
    const lang = languageFor(file.path);
    if (!lang || lineCount > MAX_LINES) return null;
    const side = (pick: (l: DiffLine) => number | undefined) => {
      const ls = hunks.flatMap((h) => h.lines).filter((l) => pick(l) !== undefined);
      const html = highlightLines(ls.map((l) => l.text).join("\n"), lang);
      return new Map(html ? ls.map((l, i) => [pick(l)!, html[i]!] as const) : []);
    };
    return { old: side((l) => (l.type === "add" ? undefined : l.old)), new: side((l) => (l.type === "del" ? undefined : l.new)) };
  }, [hunks, lineCount, file.path]);
  const htmlOf = (l: DiffLine) => (l.type === "del" ? highlighted?.old.get(l.old!) : highlighted?.new.get(l.new!));

  // Jumping between changes: the diff's change blocks, or (Changed) the marked lines of the file.
  const blocks = useMemo(() => changeBlocks(hunks), [hunks]);
  /** For each line of the diff (hunks end to end), the change it is part of; -1 for context. */
  const blockOf = useMemo(() => {
    const out: number[] = [];
    let b = -1;
    for (const l of hunks.flatMap((h) => h.lines)) {
      if (blocks[b + 1] === out.length) b++;
      out.push(l.type === "ctx" ? -1 : b);
    }
    return out;
  }, [hunks, blocks]);
  const hunkStart = hunks.reduce<number[]>((acc, h, i) => [...acc, i === 0 ? 0 : acc[i - 1]! + hunks[i - 1]!.lines.length], []);
  const stops = useMemo(() => markStops(marks), [marks]);
  const diffShown = mode === "diff" && !file.binary && patch !== null && lineCount <= MAX_LINES;
  const targets = editing ? [] : diffShown ? blocks : mode === "changed" && other.content?.kind === "text" ? stops : [];
  // The change you are at (-1: none yet). A diff opens at its first change; Changed at the top of the file.
  const [at, setAt] = useState(mode === "diff" ? 0 : -1);
  const [jump, setJump] = useState(0);
  useEffect(() => setAt(mode === "diff" ? 0 : -1), [mode]);
  const cur = Math.min(at, targets.length - 1);
  const rootRef = useRef<HTMLDivElement>(null);
  const go = (dir: -1 | 1) => {
    if (!targets.length) return;
    // From the latest index, so presses faster than a render still each count.
    setAt((a) => nextStop(targets, Math.min(a, targets.length - 1), dir));
    setJump((n) => n + 1);
  };
  // After a jump has rendered: bring the change to the middle and flash it.
  useEffect(() => {
    if (!jump || cur < 0) return;
    const root = rootRef.current;
    const els = [...(root?.querySelectorAll<HTMLElement>(mode === "diff" ? `[data-block="${cur}"]` : ".line-focus") ?? [])];
    els[0]?.scrollIntoView({ block: "center" });
    for (const el of els) {
      el.classList.remove("flash");
      void el.offsetWidth; // restart the animation
      el.classList.add("flash");
    }
  }, [jump]);
  const goRef = useRef(go);
  goRef.current = go;
  // The Stream Deck: where one is, for its strip, and its dial from change to change.
  useDeckPart("reading", { file: file.path, ...props.place, ...(targets.length ? { change: cur + 1, changes: targets.length } : {}) });
  useCommand((c) => {
    if (c.startsWith("deckChange:") && rootRef.current?.getClientRects().length) go(Number(c.slice("deckChange:".length)) < 0 ? -1 : 1);
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || typingIn(document.activeElement)) return;
      // Only while the diff is on screen.
      if (!rootRef.current?.getClientRects().length) return;
      const k = e.key.toLowerCase();
      const dir = e.altKey ? (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0) : k === "n" || k === "j" ? 1 : k === "p" || k === "k" ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      goRef.current(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  /** Changed mode: the lines of the change you are at (0 lines: where lines were removed). */
  const focus = mode === "changed" && cur >= 0 ? (() => {
    const line = stops[cur]!;
    // The whole change: the run starting here and any runs straight after it.
    let to = line - 1;
    for (const r of marks.runs) if (r.from === to + 1 && r.from >= line) to = r.to;
    return { line, lines: to - line + 1 };
  })() : undefined;

  const keyOf = (l: DiffLine) => (l.type === "del" ? `old:${l.old}` : `new:${l.new}`);
  const shown = new Set(hunks.flatMap((h) => h.lines.map(keyOf)));
  const commentsAt = (key: string) => comments.filter((c) => `${c.side}:${c.line}` === key);
  const outdated = comments.filter((c) => !shown.has(`${c.side}:${c.line}`));
  // The PR's threads: at their line when the diff shows it (a context line is on both sides), else under the file.
  const threadKeys = (l: DiffLine) => (l.type === "ctx" ? [`new:${l.new}`, `old:${l.old}`] : [keyOf(l)]);
  const placed = threadsForFile(props.prThreads, file.path);
  const threadShown = new Set(hunks.flatMap((h) => h.lines.flatMap(threadKeys)));
  const threadsAt = (l: DiffLine) => {
    const keys = threadKeys(l);
    return placed.anchored.filter((a) => keys.includes(a.key)).map((a) => a.thread);
  };
  const looseThreads = [...placed.loose, ...placed.anchored.filter((a) => !threadShown.has(a.key)).map((a) => a.thread)];
  const threadCard = (t: PrThread, showLine?: boolean) => (
    <PrThreadCard key={t.url} t={t} featureId={ws.id} showLine={showLine} onSend={props.onSendThread} sending={props.sending} onChanged={props.onPrChanged} />
  );
  /** Where VS Code opens: the first changed line (or the line you double-click). */
  const firstChange = hunks.flatMap((h) => h.lines).find((l) => l.type !== "ctx");
  const openLine = mode === "diff" ? (firstChange?.new ?? firstChange?.old ?? 1) : 1;
  const openAt = async (line: number) => {
    const r = await api.openInVsCode(ws.id, repo, isGone ? (file.oldPath ?? file.path) : file.path, line);
    if (!r.ok) void tell(r.error);
  };
  /** After this view wrote the file: read the diff again, and the feature's changes. */
  const changed = () => {
    setReload((n) => n + 1);
    props.refresh();
  };
  // A deleted file would come back whole (a reverse apply recreates it), and a binary one has no hunks: no Discard there.
  const canDiscard = !file.binary && !isGone;
  const discard = async (index: number, header: string) => {
    const deletes = isNew && /^@@ -0,0 /.test(header);
    const ok = await askConfirm(
      `Discard this change in ${file.path}? ${deletes ? "The file is new, so this deletes it." : "Its lines go back to how they are at the base."} This cannot be undone.`,
      { title: "Discard change", ok: "Discard", danger: true },
    );
    if (!ok) return;
    const r = await api.discardHunk(ws.id, repo, file.path, index, header);
    if (!r.ok) void tell(r.error);
    changed();
  };
  const hunkRow = (h: { header: string }, hi: number, colSpan: number) => (
    <tr className="hunk">
      <td colSpan={colSpan}>
        <div className="hunk-head">
          <span className="hunk-header">{h.header}</span>
          {canDiscard && (
            <button className="link hunk-discard" title="Undo this change in the worktree (asks first)" onClick={() => void discard(hi, h.header)}>
              Discard
            </button>
          )}
        </div>
      </td>
    </tr>
  );
  const canEdit = !file.binary && !isGone;
  const startEdit = async () => {
    const r = await api.readRepoFile(ws.id, repo, file.path);
    const c = r.ok ? r.value : null;
    if (!c || c.kind !== "text") {
      void tell(!r.ok ? r.error : c?.kind === "tooLarge" ? "The file is too large to edit here." : "Not a text file: it cannot be edited here.");
      return;
    }
    const text = c.text.replace(/\r\n/g, "\n");
    setEditing({ original: c.text, text, crlf: c.text.includes("\r\n") });
  };
  const dirty = editing !== null && editing.text !== editing.original.replace(/\r\n/g, "\n");
  const cancelEdit = async () => {
    if (dirty && !(await askConfirm("Throw away your edits to this file?", { title: "Cancel editing", ok: "Throw away", danger: true }))) return;
    setEditing(null);
  };
  const saveEdit = async () => {
    if (!editing || saving) return;
    setSaving(true);
    const out = editing.crlf ? editing.text.replace(/\n/g, "\r\n") : editing.text;
    const r = await api.writeRepoFile(ws.id, repo, file.path, out, editing.original);
    setSaving(false);
    if (!r.ok) {
      void tell(r.error);
      return;
    }
    setEditing(null);
    changed();
  };
  /** Each diff line's change (by keyOf), for the split layout, whose rows do not follow the hunks' line order. */
  const blockByKey = useMemo(() => new Map(hunks.flatMap((h) => h.lines).map((l, i) => [keyOf(l), blockOf[i]!] as const)), [hunks, blockOf]);
  /** The comments on a line, and the box to write one, in a row under it spanning the table. */
  const commentsRow = (l: DiffLine, colSpan: number) => {
    const key = keyOf(l);
    const here = commentsAt(key);
    const onPr = threadsAt(l);
    if (here.length === 0 && onPr.length === 0 && composing !== key) return null;
    return (
      <tr className="comments-row" key={`comments:${key}`}>
        <td colSpan={colSpan}>
          {onPr.map((t) => threadCard(t))}
          {here.map((c) => (
            <CommentCard key={c.id} c={c} />
          ))}
          {composing === key && (
            <CommentComposer
              onCancel={() => setComposing(null)}
              onSave={async (body) => {
                await api.addComment({
                  featureId: ws.id,
                  repo,
                  file: file.path,
                  side: l.type === "del" ? "old" : "new",
                  line: (l.type === "del" ? l.old : l.new)!,
                  lineText: l.text,
                  body,
                });
                setComposing(null);
              }}
            />
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className={`file-diff${editing ? " editing" : ""}`} ref={rootRef}>
      <div className="file-head">
        {/* The folder gives way first (…), the file's own name always shows; the buttons wrap below when even that does not fit. */}
        <span className="file-title" title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path} style={{ minWidth: `${Math.min(baseName.length, 40)}ch` }}>
          <span className="file-title-dir">
            {file.oldPath && <span className="muted">{file.oldPath} → </span>}
            {file.path.slice(0, file.path.length - baseName.length)}
          </span>
          <b>{baseName}</b>
        </span>
        {editing ? (
          <>
            <span className="muted edit-hint">{dirty ? "Edited" : "Editing"} · Cmd/Ctrl+S saves, Esc cancels</span>
            <button onClick={() => void cancelEdit()}>Cancel</button>
            <button className="primary" disabled={saving} onClick={() => void saveEdit()}>
              {saving ? "Saving…" : "Save"}
            </button>
          </>
        ) : (
          <>
            <div className="segmented small" role="tablist">
              <button className={mode === "diff" ? "active" : ""} onClick={() => setMode("diff")} title="What changed">
                Diff
              </button>
              <button
                className={mode === "original" ? "active" : ""}
                onClick={() => setMode("original")}
                disabled={isNew}
                title={isNew ? "A new file: there is no original" : `As it was at the base (${changes.baseRef})`}
              >
                Original
              </button>
              <button
                className={mode === "changed" ? "active" : ""}
                onClick={() => setMode("changed")}
                disabled={isGone}
                title={isGone ? "Deleted" : "As it is now in the worktree"}
              >
                Changed
              </button>
            </div>
            {mode === "diff" && (
              <div className="segmented small" role="tablist" title="The diff in one column, or the old and new file side by side">
                <button className={layout === "unified" ? "active" : ""} onClick={() => setLayout("unified")}>
                  Unified
                </button>
                <button className={layout === "split" ? "active" : ""} onClick={() => setLayout("split")}>
                  Split
                </button>
              </div>
            )}
            {targets.length > 0 && (
              <div className="change-nav">
                <button className="icon" onClick={() => go(-1)} disabled={cur <= 0} title="Previous change (P, K or Alt+↑)">
                  ↑
                </button>
                <span className="change-count muted" title="The change you are at, of how many">
                  {cur >= 0 ? cur + 1 : "–"} / {targets.length}
                </span>
                <button className="icon" onClick={() => go(1)} disabled={cur >= targets.length - 1} title="Next change (N, J or Alt+↓)">
                  ↓
                </button>
              </div>
            )}
            {!isNew && (
              <CopyFileButton
                label={isGone ? "Copy file" : "Copy old"}
                title={`Copy the whole file as it was at the base (${changes.baseRef})`}
                load={() => api.readBaseFile(ws.id, repo, file.oldPath ?? file.path)}
              />
            )}
            {!isGone && (
              <CopyFileButton
                label={isNew ? "Copy file" : "Copy new"}
                title="Copy the whole file as it is now in the worktree"
                load={() => api.readRepoFile(ws.id, repo, file.path)}
              />
            )}
            {canEdit && (
              <button className="small-btn" title="Edit the file as it is in the worktree, here" onClick={() => void startEdit()}>
                Edit
              </button>
            )}
            {!isGone && <VsCodeButton f={ws} repo={repo} path={file.path} line={openLine} />}
          </>
        )}
      </div>
      {editing && (
        <FileEditor
          path={file.path}
          text={editing.text}
          onChange={(text) => setEditing((e) => (e ? { ...e, text } : e))}
          onSave={() => void saveEdit()}
          onCancel={() => void cancelEdit()}
        />
      )}
      {editing ? null : mode !== "diff" && (
        <ContentView
          path={file.path}
          content={other.content}
          error={other.error}
          marks={mode === "changed" ? marks : undefined}
          focus={focus}
          missing={mode === "original" ? "Not in the base: a new file." : "Not in the worktree."}
        />
      )}
      {!editing && mode === "diff" && outdated.length + looseThreads.length > 0 && (
        <div className="outdated">
          <div className="muted">Comments on lines not in the diff:</div>
          {looseThreads.map((t) => threadCard(t, true))}
          {outdated.map((c) => (
            <CommentCard key={c.id} c={c} showLine />
          ))}
        </div>
      )}
      {error && <div className="banner error">{error}</div>}
      {editing || mode !== "diff" ? null : file.binary ? (
        <div className="changes-empty muted">Binary file, not shown.</div>
      ) : patch === null ? (
        <div className="changes-empty muted">Loading…</div>
      ) : lineCount > MAX_LINES ? (
        <div className="changes-empty muted">This diff has {lineCount} lines, too many to show.</div>
      ) : layout === "split" ? (
        <table className="diff split">
          <colgroup>
            <col className="ln-col" />
            <col />
            <col className="ln-col" />
            <col />
          </colgroup>
          <tbody>
            {hunks.map((h, hi) => (
              <Fragment key={hi}>
                {hunkRow(h, hi, 4)}
                {sideBySide([h]).map((row) => {
                  const keys = [row.left, row.right].filter((l): l is DiffLine => !!l).map(keyOf);
                  const rowKey = [...new Set(keys)].join("|");
                  const block = blockByKey.get(keys[0]!) ?? -1;
                  const lines = [row.left, row.right].filter((l, i, a): l is DiffLine => !!l && a.indexOf(l) === i);
                  const side = (l: DiffLine | undefined, which: "old" | "new") => {
                    if (!l) {
                      return [<td key="ln" className="ln filler" />, <td key="code" className="code filler" />];
                    }
                    const html = htmlOf(l);
                    // A context line is one line on both sides: it takes its comments on the new side, as in Unified.
                    const commentable = l.type !== "ctx" || which === "new";
                    return [
                      <td key="ln" className={`ln ${l.type}`}>
                        {commentable && (
                          <button className="add-comment" title="Comment on this line" onClick={() => setComposing(keyOf(l))}>
                            +
                          </button>
                        )}
                        {which === "old" ? l.old : l.new}
                      </td>,
                      <td key="code" className={`code ${l.type}`} onDoubleClick={() => !isGone && void openAt(l.new ?? l.old ?? 1)}>
                        {html !== undefined ? <span dangerouslySetInnerHTML={{ __html: html }} /> : l.text}
                      </td>,
                    ];
                  };
                  return (
                    <Fragment key={`${hi}:${rowKey}`}>
                      <tr className="line" data-block={block >= 0 ? block : undefined} title="Double-click to open this line in VS Code">
                        {side(row.left, "old")}
                        {side(row.right, "new")}
                      </tr>
                      {lines.map((l) => commentsRow(l, 4))}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="diff">
          <tbody>
            {hunks.map((h, hi) => (
              <Fragment key={hi}>
                {hunkRow(h, hi, 3)}
                {h.lines.map((l, li) => {
                  const key = keyOf(l);
                  const block = blockOf[hunkStart[hi]! + li]!;
                  const html = htmlOf(l);
                  return (
                    <Fragment key={`${hi}:${key}`}>
                      <tr
                        className={`line ${l.type}`}
                        data-block={block >= 0 ? block : undefined}
                        onDoubleClick={() => !isGone && void openAt(l.new ?? l.old ?? 1)}
                        title="Double-click to open this line in VS Code"
                      >
                        <td className="ln">{l.old ?? ""}</td>
                        <td className="ln">
                          <button className="add-comment" title="Comment on this line" onClick={() => setComposing(key)}>
                            +
                          </button>
                          {l.new ?? ""}
                        </td>
                        <td className="code">
                          <span className="sign">{l.type === "add" ? "+" : l.type === "del" ? "−" : " "}</span>
                          {html !== undefined ? <span dangerouslySetInnerHTML={{ __html: html }} /> : l.text}
                        </td>
                      </tr>
                      {commentsRow(l, 3)}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/**
 * A plain editor for one file: a textarea over the same text highlighted, its
 * own text invisible (only the caret and the selection show), the two kept at
 * the same scroll. Cmd/Ctrl+S saves, Esc cancels.
 */
function FileEditor(props: { path: string; text: string; onChange: (text: string) => void; onSave: () => void; onCancel: () => void }) {
  const { path, text } = props;
  const preRef = useRef<HTMLPreElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const html = useMemo(() => highlightLines(text, languageFor(path)), [text, path]);
  const sync = () => {
    const a = areaRef.current;
    const p = preRef.current;
    if (!a || !p) return;
    p.scrollTop = a.scrollTop;
    p.scrollLeft = a.scrollLeft;
  };
  // After each render too: typing can scroll the textarea without a scroll event reaching React first.
  useEffect(sync);
  useEffect(() => areaRef.current?.focus(), []);
  return (
    <div className="file-editor">
      {/* A trailing newline so the last (possibly empty) line takes its height, as in the textarea. */}
      <pre ref={preRef} aria-hidden="true">
        {html ? <code dangerouslySetInnerHTML={{ __html: `${html.join("\n")}\n` }} /> : <code>{`${text}\n`}</code>}
      </pre>
      <textarea
        ref={areaRef}
        value={text}
        // Source code: long lines run under where the microphone would be, and are not dictated.
        data-no-speech
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        onChange={(e) => props.onChange(e.target.value)}
        onScroll={sync}
        onKeyDown={(e) => {
          if (e.key.toLowerCase() === "s" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            props.onSave();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            props.onCancel();
          }
        }}
      />
    </div>
  );
}

/** Copies a whole file (not the diff) to the clipboard, read fresh on click. */
function CopyFileButton(props: { label: string; title: string; load: () => Promise<Result<FileContent | null>> }) {
  const [state, setState] = useState<"idle" | "copying" | "copied">("idle");
  return (
    <button
      className="small-btn"
      title={props.title}
      disabled={state === "copying"}
      onClick={async () => {
        setState("copying");
        try {
          const r = await props.load();
          const c = r.ok ? r.value : null;
          if (!c || c.kind !== "text") {
            setState("idle");
            void tell(
              !r.ok
                ? r.error
                : !c
                  ? "The file is not there."
                  : c.kind === "tooLarge"
                    ? "The file is too large to copy."
                    : "A binary file: there is no text to copy.",
            );
            return;
          }
          await navigator.clipboard.writeText(c.text);
          setState("copied");
          setTimeout(() => setState("idle"), 1500);
        } catch (e) {
          setState("idle");
          void tell(`Could not copy: ${(e as Error).message}`);
        }
      }}
    >
      {state === "copied" ? "Copied ✓" : props.label}
    </button>
  );
}

function CommentCard({ c, showLine }: { c: DiffComment; showLine?: boolean }) {
  return (
    <div className={`comment by-${c.author}${c.resolved ? " resolved" : ""}`}>
      <div className="comment-head">
        <b>{c.author === "claude" ? "Agent" : "You"}</b>
        {showLine && <code>line {c.line}</code>}
        <span className="muted">
          {c.resolved ? "resolved" : c.author === "user" ? (c.sentAt ? "sent to the chat" : "not sent yet") : ""}
        </span>
        <span className="spacer" />
        <button className="link" onClick={() => api.resolveComment(c.id, !c.resolved)}>
          {c.resolved ? "Reopen" : "Resolve"}
        </button>
        <button className="link" onClick={() => api.removeComment(c.id)}>
          Delete
        </button>
      </div>
      {showLine && c.lineText && <pre className="comment-line">{c.lineText}</pre>}
      <div className="comment-body">{c.body}</div>
    </div>
  );
}

/**
 * An open review thread of the PR: its first comment, who wrote it, its replies and a link to it on GitHub. Copilot's,
 * the user's own and blessed ones can be sent to the chat; anyone else's has to be blessed first (Bless here does it),
 * which only an unanswered one still at a line can be (shared/github.ts blessableThread): the rest are just shown.
 */
function PrThreadCard(props: { t: PrThread; featureId: string; showLine?: boolean; onSend?: (url: string) => void; sending: boolean; onChanged?: () => void }) {
  const { t } = props;
  const [busy, setBusy] = useState(false);
  const trust = threadTrust(t);
  const line = t.outdated ? (t.originalLine ?? t.line) : (t.line ?? t.originalLine);
  const decide = async (decision: "bless" | "dismiss") => {
    setBusy(true);
    const r = await api.blessComment(props.featureId, t.url, t.hash ?? "", decision);
    setBusy(false);
    if (!r.ok) void tell(r.error);
    props.onChanged?.();
  };
  return (
    <div className={`comment pr-thread trust-${trust}`}>
      <div className="comment-head">
        <span className="pr-badge" title="A review thread on the PR on GitHub">
          PR
        </span>
        <b>{t.author || "someone"}</b>
        {t.bot && <span className="muted">bot</span>}
        {props.showLine && line ? <code>{t.side === "old" ? "old " : ""}line {line}</code> : null}
        {t.outdated && (
          <span className="outdated-badge" title="The code changed since this was written: GitHub no longer places it at a line">
            outdated
          </span>
        )}
        {t.replies > 0 && (
          <span className="muted">
            {t.replies} repl{t.replies === 1 ? "y" : "ies"}
          </span>
        )}
        {t.editedBy && <span className="muted">edited by {t.editedBy}</span>}
        <span className="spacer" />
        <a href="#" onClick={(e) => (e.preventDefault(), void api.openUrl(t.url))} title="Open the thread on GitHub">
          GitHub ↗
        </a>
        {sendableThread(t) ? (
          props.onSend && (
            <button className="link" disabled={props.sending} onClick={() => props.onSend!(t.url)} title="Send this thread, quoted in full, to the repo's chat">
              Send to chat
            </button>
          )
        ) : !blessableThread(t) || !t.hash ? (
          <span
            className="muted"
            title="Written by someone else, and already answered or outdated: it cannot be blessed, so no agent is sent it from here"
          >
            someone else's, {t.replies > 0 ? "already answered" : "outdated"}: not sent
          </span>
        ) : (
          <>
            <span className="bless-first" title="Written by someone else: no agent reads it unless you bless it">
              ✋ bless first
            </span>
            <button className="link" disabled={busy} onClick={() => void decide("bless")} title="Hand this to the agents like your own comments">
              Bless
            </button>
            <button className="link" disabled={busy} onClick={() => void decide("dismiss")} title="No agent will ever read this one">
              Dismiss
            </button>
          </>
        )}
      </div>
      <div className="comment-body">
        {t.body}
        {t.clipped && <span className="muted"> … (longer on GitHub)</span>}
      </div>
    </div>
  );
}

function CommentComposer({ onSave, onCancel }: { onSave: (body: string) => void; onCancel: () => void }) {
  const [body, setBody] = useState("");
  return (
    <div className="comment composing">
      <textarea
        autoFocus
        rows={3}
        value={body}
        placeholder="Comment for the agent…  (Cmd/Ctrl+Enter saves)"
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) onSave(body.trim());
          if (e.key === "Escape") onCancel();
        }}
      />
      <div className="comment-actions">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={!body.trim()} onClick={() => onSave(body.trim())}>
          Add comment
        </button>
      </div>
    </div>
  );
}
