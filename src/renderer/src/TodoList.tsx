// The Todo view: your own list, in folders, on this machine only. Not the per-feature "To do" tab (Todos.tsx),
// which holds steps an agent wants you to do by hand. An item can become a chat, a wish or music: each seeds the
// existing flow with the item's text, and the item is checked off and remembers what it became.
// Items can be checked in on a day (you worked on it); the Log shows, per day, what was checked in and the music
// worked on (shared/worklog.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInstanceEpoch } from "./instance.ts";
import {
  addNode,
  type BecameKind,
  checkedInOn,
  countOpen,
  EMPTY_TODOLIST,
  folderChoices,
  isWithin,
  localDay,
  moveNode,
  parentOf,
  removeNode,
  renameNode,
  toggleCheckIn,
  toggleCollapsed,
  toggleDone,
  type TodoList,
  type TodoNode,
  visibleTodos,
} from "../../shared/todolist.ts";
import { type WorkedMusic, workLog } from "../../shared/worklog.ts";
import { askConfirm } from "./Dialog.tsx";

const api = window.superconductor;

/** The list, loaded at first and again when a phone changed it, and saved whole after every change. `update` always works on the latest list. */
export function useTodoList() {
  const [list, setList] = useState<TodoList>(EMPTY_TODOLIST);
  const latest = useRef(list);
  // The list is the shown instance's (saved whole there): another instance shown loads its list before any change is saved.
  const epoch = useInstanceEpoch();
  useEffect(() => {
    let alive = true;
    const load = () =>
      void api.todoList().then((l) => {
        if (!alive) return;
        latest.current = l;
        setList(l);
      });
    load();
    const off = api.onTodoListChanged(load);
    return () => {
      alive = false;
      off();
    };
  }, [epoch]);
  const update = useCallback((fn: (l: TodoList) => TodoList) => {
    const next = fn(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setList(next);
    void api.saveTodoList(next);
  }, []);
  return { list, update };
}

export type TodoTransform = (kind: BecameKind, node: TodoNode) => void;

const BECAME: Record<BecameKind, string> = { chat: "chat", wish: "wish", music: "music" };
const BECAME_ICON: Record<BecameKind, string> = { chat: "💬", wish: "🎯", music: "🎵" };

function AddField({ placeholder, onAdd }: { placeholder: string; onAdd: (kind: "item" | "folder", title: string) => void }) {
  const [text, setText] = useState("");
  const add = (kind: "item" | "folder") => {
    if (!text.trim()) return;
    onAdd(kind, text);
    setText("");
  };
  return (
    <div className="todolist-add">
      <input
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add(e.shiftKey ? "folder" : "item")}
      />
      <button disabled={!text.trim()} onClick={() => add("item")} title="Add an item (Enter)">
        ➕ Item
      </button>
      <button disabled={!text.trim()} onClick={() => add("folder")} title="Add a folder (Shift+Enter)">
        📁 Folder
      </button>
    </div>
  );
}

export function TodoListScreen({
  list,
  update,
  onTransform,
  canWish,
  onOpenFeature,
  onOpenArchived,
  orchestras,
}: {
  list: TodoList;
  update: (fn: (l: TodoList) => TodoList) => void;
  onTransform: TodoTransform;
  canWish: boolean;
  onOpenFeature: (id: string) => void;
  /** Opens an archived feature (by its archive folder). */
  onOpenArchived: (folder: string) => void;
  /** The orchestras (lines) configured: the log's filter. */
  orchestras: string[];
}) {
  const [tab, setTab] = useState<"list" | "log">("list");
  const today = localDay(new Date());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const folders = folderChoices(list.nodes);
  const nodes = visibleTodos(list.nodes, today);
  const newId = () => crypto.randomUUID().slice(0, 8);
  const add = (parent: string | null) => (kind: "item" | "folder", title: string) => update((l) => addNode(l, parent, kind, title, newId(), new Date().toISOString()));

  const row = (n: TodoNode, depth: number) => {
    const isFolder = n.kind === "folder";
    const inside = n.children ?? [];
    // Where an item or folder may go: every folder, except (for a folder) itself and its own folders.
    const targets = folders.filter((f) => !isFolder || !isWithin(n, f.id));
    const here = parentOf(list.nodes, n.id) ?? "";
    return (
      <div key={n.id}>
        <div className={`todolist-row${n.done ? " done" : ""}`} style={{ paddingLeft: depth * 20 }}>
          {isFolder ? (
            <button className="link todolist-twisty" onClick={() => update((l) => toggleCollapsed(l, n.id))} title={n.collapsed ? "Open" : "Close"} aria-label={n.collapsed ? "Open folder" : "Close folder"}>
              {n.collapsed ? "▸" : "▾"}
            </button>
          ) : (
            <input type="checkbox" checked={!!n.done} onChange={() => update((l) => toggleDone(l, n.id, localDay(new Date())))} aria-label={n.done ? "Mark as not done" : "Mark as done"} />
          )}
          {renaming === n.id ? (
            <input
              className="todolist-rename"
              autoFocus
              defaultValue={n.title}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => {
                update((l) => renameNode(l, n.id, e.currentTarget.value));
                setRenaming(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") setRenaming(null);
              }}
            />
          ) : (
            <span className={`todolist-title${isFolder ? " folder" : ""}`} onDoubleClick={() => setRenaming(n.id)} title="Double-click to rename">
              {isFolder && (n.collapsed ? "📁 " : "📂 ")}
              {n.title}
              {isFolder && <span className="muted small"> ({countOpen(inside)})</span>}
            </span>
          )}
          {n.becameKind && (
            <span className="todolist-became small muted">
              →{" "}
              {n.becameRef ? (
                <button
                  className="link small"
                  onClick={() => (n.becameKind === "wish" ? void api.openUrl(n.becameRef!) : onOpenFeature(n.becameRef!))}
                  title={`Open the ${BECAME[n.becameKind]}`}
                  aria-label={`Open the ${BECAME[n.becameKind]}`}
                >
                  {BECAME_ICON[n.becameKind]}
                </button>
              ) : (
                <span title={`Became a ${BECAME[n.becameKind]}`} aria-label={`Became a ${BECAME[n.becameKind]}`}>
                  {BECAME_ICON[n.becameKind]}
                </span>
              )}
            </span>
          )}
          <span className="spacer" />
          {!isFolder && (
            <button
              className={`todolist-icon todolist-checkin${checkedInOn(n, today) ? " on" : ""}`}
              onClick={() => update((l) => toggleCheckIn(l, n.id, localDay(new Date())))}
              title={
                checkedInOn(n, today)
                  ? "Checked in today: click to take it back"
                  : `Check in: you worked on this today${n.checkIns?.length ? ` (checked in on ${n.checkIns.length} day${n.checkIns.length === 1 ? "" : "s"})` : ""}`
              }
              aria-label={checkedInOn(n, today) ? "Checked in today: click to take it back" : "Check in"}
            >
              {checkedInOn(n, today) ? "✅" : "📌"}
            </button>
          )}
          {!isFolder && !!n.checkIns?.length && (
            <span className="small muted" title={n.checkIns.join(", ")}>
              {n.checkIns.length} day{n.checkIns.length === 1 ? "" : "s"}
            </span>
          )}
          {!isFolder && !n.done && (
            <span className="todolist-actions todolist-transform">
              {(["chat", "wish", "music"] as const).map((kind) => {
                const off = kind === "wish" && !canWish;
                const title = off ? "Turn this item into a wish: no repos to put it in" : `Turn this item into a ${kind}; it is checked off once it is`;
                return (
                  <button key={kind} className="todolist-icon" disabled={off} onClick={() => onTransform(kind, n)} title={title} aria-label={`Turn into a ${kind}`}>
                    {BECAME_ICON[kind]}
                  </button>
                );
              })}
            </span>
          )}
          <select className="todolist-select" value="" onChange={(e) => e.target.value !== "" && update((l) => moveNode(l, n.id, e.target.value === "/" ? null : e.target.value))} title="Move to a folder" aria-label="Move to">
            <option value="">📂 Move to…</option>
            {here !== "" && <option value="/">(top level)</option>}
            {targets
              .filter((f) => f.id !== here)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {"  ".repeat(f.depth)}
                  {f.title}
                </option>
              ))}
          </select>
          {isFolder && (
            <button className="todolist-icon" onClick={() => setAdding(adding === n.id ? null : n.id)} title="Add to this folder" aria-label="Add to this folder">
              ➕
            </button>
          )}
          <button className="todolist-icon" onClick={() => setRenaming(n.id)} title="Rename" aria-label="Rename">
            ✏️
          </button>
          <button
            className="todolist-icon del"
            onClick={async () => {
              const count = isFolder ? countAll(inside) : 0;
              if (isFolder && count > 0 && !(await askConfirm(`Delete the folder "${n.title}" and the ${count} thing${count === 1 ? "" : "s"} in it?`, { danger: true }))) return;
              update((l) => removeNode(l, n.id));
            }}
            title={isFolder ? "Delete the folder and everything in it" : "Delete"}
            aria-label={isFolder ? "Delete the folder and everything in it" : "Delete"}
          >
            🗑️
          </button>
        </div>
        {isFolder && adding === n.id && (
          <div style={{ paddingLeft: depth * 20 + 22 }}>
            <AddField placeholder={`Add to ${n.title}…`} onAdd={add(n.id)} />
          </div>
        )}
        {isFolder && !n.collapsed && inside.map((c) => row(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="settings board todolist-view">
      <header className="ws-header">
        <h1>Todo</h1>
      </header>
      <div className="view-tabs">
        <button className={tab === "list" ? "active" : ""} onClick={() => setTab("list")}>
          List
        </button>
        <button className={tab === "log" ? "active" : ""} onClick={() => setTab("log")} title="What you checked in and worked on, per day">
          Log
        </button>
      </div>
      {tab === "log" ? (
        <TodoLog nodes={list.nodes} orchestras={orchestras} onOpenFeature={onOpenFeature} onOpenArchived={onOpenArchived} />
      ) : (
        <>
          <p className="muted small">
            Your own list, kept on this machine only. Not the “To do” tab of a feature, which holds steps an agent wants you to do by hand. Turn an item into a chat, a wish or
            music: it is checked off and remembers what it became. Check in an item on the days you work on it; the Log shows them. Double-click a title to rename it.
          </p>
          <AddField placeholder="Add an item (Enter) or a folder (Shift+Enter)…" onAdd={add(null)} />
          <div className="todolist-tree">
            {nodes.length === 0 ? <p className="muted">{list.nodes.length ? "Nothing left for today." : "Nothing here yet."}</p> : nodes.map((n) => row(n, 0))}
          </div>
        </>
      )}
    </div>
  );
}

const countAll = (nodes: TodoNode[]): number => nodes.reduce((n, x) => n + 1 + countAll(x.children ?? []), 0);

/** A YYYY-MM-DD as a local Date (midnight). */
const dateOf = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const shift = (day: string, days: number) => {
  const t = dateOf(day);
  return localDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() + days));
};
/** Monday of the week `day` is in. */
const monday = (day: string) => shift(day, -((dateOf(day).getDay() + 6) % 7));
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const musicName = (m: WorkedMusic) => m.title ?? m.name;

/** The log: a month to pick a day or a span of days in, and per day what was checked in and the music worked on. */
function TodoLog({
  nodes,
  orchestras,
  onOpenFeature,
  onOpenArchived,
}: {
  nodes: TodoNode[];
  orchestras: string[];
  onOpenFeature: (id: string) => void;
  onOpenArchived: (folder: string) => void;
}) {
  const today = localDay(new Date());
  const [range, setRange] = useState({ from: today, to: today });
  const [anchor, setAnchor] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7)); // YYYY-MM shown
  const [orchestra, setOrchestra] = useState("");
  const [music, setMusic] = useState<WorkedMusic[] | null>(null);
  const pick = (from: string, to: string) => {
    const [a, b] = from <= to ? [from, to] : [to, from];
    setRange({ from: a, to: b });
    setMonth(b.slice(0, 7));
  };
  const first = `${month}-01`;
  const last = shift(localDay(new Date(dateOf(first).getFullYear(), dateOf(first).getMonth() + 1, 1)), -1);
  // One read covers both the month shown (its dots) and the days picked.
  const span = { from: range.from < first ? range.from : first, to: range.to > last ? range.to : last };
  useEffect(() => {
    let alive = true;
    setMusic(null);
    void api.workLog(span.from, span.to).then((m) => alive && setMusic(m));
    return () => {
      alive = false;
    };
  }, [span.from, span.to]);
  const filter = orchestra || undefined;
  const all = useMemo(() => workLog(nodes, music ?? [], span.from, span.to, filter), [nodes, music, span.from, span.to, filter]);
  const busy = new Set(all.map((d) => d.day));
  const days = all.filter((d) => d.day >= range.from && d.day <= range.to);
  const open = (m: WorkedMusic) => (m.archived && m.folder ? onOpenArchived(m.folder) : onOpenFeature(m.id));

  const start = monday(first);
  const cells: string[] = [];
  for (let d = start; d <= last || cells.length % 7; d = shift(d, 1)) cells.push(d);
  const monthTitle = dateOf(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const step = (n: number) => setMonth(localDay(new Date(dateOf(first).getFullYear(), dateOf(first).getMonth() + n, 1)).slice(0, 7));

  return (
    <div className="todolog">
      <div className="todolog-top">
        <div className="todolog-cal">
          <div className="todolog-month">
            <button className="link" onClick={() => step(-1)} aria-label="Previous month">
              ‹
            </button>
            <span>{monthTitle}</span>
            <button className="link" onClick={() => step(1)} aria-label="Next month">
              ›
            </button>
          </div>
          <div className="todolog-grid">
            {WEEKDAYS.map((w) => (
              <span key={w} className="todolog-wd muted small">
                {w}
              </span>
            ))}
            {cells.map((d) => (
              <button
                key={d}
                className={`todolog-day${d.slice(0, 7) !== month ? " other" : ""}${d >= range.from && d <= range.to ? " picked" : ""}${d === today ? " today" : ""}${busy.has(d) ? " busy" : ""}`}
                onClick={(e) => {
                  if (e.shiftKey) pick(anchor, d);
                  else {
                    setAnchor(d);
                    pick(d, d);
                  }
                }}
                title={dayTitle(d)}
              >
                {Number(d.slice(8))}
              </button>
            ))}
          </div>
          <p className="muted small">Click a day; Shift-click another for the days between.</p>
        </div>
        <div className="todolog-controls">
          <div className="todolog-quick">
            <button onClick={() => pick(today, today)}>Today</button>
            <button onClick={() => pick(monday(today), today)}>This week</button>
            <button onClick={() => pick(shift(today, -6), today)}>Last 7 days</button>
          </div>
          <label className="small">
            From <input type="date" value={range.from} onChange={(e) => e.target.value && pick(e.target.value, range.to)} />
          </label>
          <label className="small">
            To <input type="date" value={range.to} onChange={(e) => e.target.value && pick(range.from, e.target.value)} />
          </label>
          <label className="small" title="Shows only that orchestra's music without a todo (standalone chats have none)">
            Orchestra{" "}
            <select value={orchestra} onChange={(e) => setOrchestra(e.target.value)}>
              <option value="">All</option>
              {orchestras.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {music === null ? (
        <p className="muted">Reading the chats…</p>
      ) : days.length === 0 ? (
        <p className="muted">Nothing checked in or worked on {range.from === range.to ? "that day" : "in those days"}.</p>
      ) : (
        days.map((d) => (
          <section key={d.day} className="todolog-entry">
            <h3>{dayTitle(d.day)}</h3>
            {d.todos.length > 0 && (
              <ul>
                {d.todos.map((t) => (
                  <li key={t.id}>
                    {t.checkedIn ? "✓ " : ""}
                    <span className={t.done ? "muted" : ""}>{t.title}</span>
                    {t.path.length > 0 && <span className="muted small"> · {t.path.join(" › ")}</span>}
                    {t.finished && <span className="small muted"> · done</span>}
                    {t.via && (
                      <span className="small muted">
                        {" "}
                        via{" "}
                        <button className="link small" onClick={() => open(t.via!)} title="Open the music it became">
                          {musicName(t.via)}
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {d.music.length > 0 && (
              <>
                <h4 className="muted small">Music without a todo</h4>
                <ul>
                  {d.music.map((m) => (
                    <li key={m.id}>
                      <button className="link" onClick={() => open(m)} title={m.archived ? "Open the archived music" : "Open it"}>
                        {musicName(m)}
                      </button>
                      <span className="muted small">
                        {m.kind === "chat" ? " · chat" : ""}
                        {m.line ? ` · ${m.line}` : ""}
                        {m.archived ? " · archived" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        ))
      )}
    </div>
  );
}

const dayTitle = (day: string) => dateOf(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
