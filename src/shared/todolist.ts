// The personal Todo list: nestable folders holding todo items, kept on this machine only
// (core/todolist.ts). Not the per-feature "To do" tab (todos.ts), which holds steps an agent wants done by hand.
// Everything here is pure: the helpers return a new list and leave their input alone.

export type TodoKind = "folder" | "item";
/** What an item became when it was turned into something else. */
export type BecameKind = "chat" | "wish" | "music";

export type TodoNode = {
  id: string;
  kind: TodoKind;
  title: string;
  /** Items only: checked off. */
  done?: boolean;
  /** Items only: the local day (YYYY-MM-DD) it became done; done items are shown on that day only (`visibleTodos`). Absent on legacy done items. */
  doneOn?: string;
  /** Folders only: shown closed. */
  collapsed?: boolean;
  /** Folders only: what is in them, in order. */
  children?: TodoNode[];
  /** Items only: what the item became (set together with `done`), and a pointer to it (a feature id, or a wish URL). */
  becameKind?: BecameKind;
  becameRef?: string;
  /** Items only: the local days (YYYY-MM-DD) it was checked in on, sorted, each once. */
  checkIns?: string[];
  createdAt: string;
};

export type TodoList = { nodes: TodoNode[] };

export const EMPTY_TODOLIST: TodoList = { nodes: [] };

export const BECAME_KINDS: BecameKind[] = ["chat", "wish", "music"];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A folder shown open. */
const opened = (f: TodoNode, children: TodoNode[]): TodoNode => {
  const { collapsed: _c, ...rest } = f;
  return { ...rest, children };
};

/** Applies `fn` to the node `id` (anywhere in the tree), returning a new tree; `fn` returning null removes it. */
function edit(nodes: TodoNode[], id: string, fn: (n: TodoNode) => TodoNode | null): TodoNode[] {
  const out: TodoNode[] = [];
  for (const n of nodes) {
    if (n.id === id) {
      const r = fn(n);
      if (r) out.push(r);
    } else if (n.children) out.push({ ...n, children: edit(n.children, id, fn) });
    else out.push(n);
  }
  return out;
}

export function findNode(nodes: TodoNode[], id: string): TodoNode | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const inside = n.children && findNode(n.children, id);
    if (inside) return inside;
  }
  return undefined;
}

/** Whether `id` is `of` itself or lies inside it. */
export const isWithin = (of: TodoNode, id: string): boolean => of.id === id || (of.children ?? []).some((c) => isWithin(c, id));

/** The id of the folder holding `id` (null: the top level), or undefined when it is not in the list. */
export function parentOf(nodes: TodoNode[], id: string, parent: string | null = null): string | null | undefined {
  for (const n of nodes) {
    if (n.id === id) return parent;
    const inside = n.children && parentOf(n.children, id, n.id);
    if (inside !== undefined) return inside;
  }
  return undefined;
}

/** Adds a node at the end of folder `parentId` (null: the top level). A parent that is not a folder: the list as it was. */
export function addNode(list: TodoList, parentId: string | null, kind: TodoKind, title: string, id: string, now: string): TodoList {
  const text = title.trim();
  if (!text) return list;
  const node: TodoNode = { id, kind, title: text, createdAt: now, ...(kind === "folder" ? { children: [] } : { done: false }) };
  if (parentId === null) return { ...list, nodes: [...list.nodes, node] };
  const parent = findNode(list.nodes, parentId);
  if (!parent || parent.kind !== "folder") return list;
  return { ...list, nodes: edit(list.nodes, parentId, (f) => opened(f, [...(f.children ?? []), node])) };
}

export function renameNode(list: TodoList, id: string, title: string): TodoList {
  const text = title.trim();
  if (!text) return list;
  return { ...list, nodes: edit(list.nodes, id, (n) => ({ ...n, title: text })) };
}

/** Checks an item off (on `day`, today's local day) or on again. Unchecking forgets what it became and the day. Folders have no check. */
export function toggleDone(list: TodoList, id: string, day: string): TodoList {
  return {
    ...list,
    nodes: edit(list.nodes, id, (n) => {
      if (n.kind !== "item") return n;
      if (!n.done) return { ...n, done: true, ...(isDay(day) ? { doneOn: day } : {}) };
      const { becameKind: _k, becameRef: _r, doneOn: _d, ...rest } = n;
      return { ...rest, done: false };
    }),
  };
}

/** Marks an item done (on `day`, unless it was done already) as having become a chat, wish or piece of music. */
export function markBecame(list: TodoList, id: string, kind: BecameKind, day: string, ref?: string): TodoList {
  return {
    ...list,
    nodes: edit(list.nodes, id, (n) => {
      if (n.kind !== "item") return n;
      const doneOn = n.done ? n.doneOn : isDay(day) ? day : undefined;
      return { ...n, done: true, ...(doneOn ? { doneOn } : {}), becameKind: kind, ...(ref ? { becameRef: ref } : {}) };
    }),
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/** A moment's day on this machine's clock, as YYYY-MM-DD. */
export const localDay = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** A YYYY-MM-DD that is a real day. */
export const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
};

/** Whether the item was checked in on `day`. */
export const checkedInOn = (n: TodoNode, day: string): boolean => n.kind === "item" && (n.checkIns ?? []).includes(day);

/** Checks an item in on `day`, or takes that day's check-in back when it is there already. Folders have none. */
export function toggleCheckIn(list: TodoList, id: string, day: string): TodoList {
  if (!isDay(day)) return list;
  return {
    ...list,
    nodes: edit(list.nodes, id, (n) => {
      if (n.kind !== "item") return n;
      const had = n.checkIns ?? [];
      const next = had.includes(day) ? had.filter((d) => d !== day) : [...had, day].sort();
      const { checkIns: _c, ...rest } = n;
      return next.length ? { ...rest, checkIns: next } : rest;
    }),
  };
}

/** An item in a day's log, with the folders it is in (outermost first): it was checked in that day, and/or marked done that day. */
export type CheckIn = { id: string; title: string; path: string[]; done: boolean; checkedIn: boolean; finished: boolean };

/** Per day from `from` to `to` (inclusive, YYYY-MM-DD), the items checked in or marked done that day, in list order, each once. Days without any are left out. */
export function todoLog(nodes: TodoNode[], from: string, to: string): Map<string, CheckIn[]> {
  const out = new Map<string, CheckIn[]>();
  const walk = (ns: TodoNode[], path: string[]) => {
    for (const n of ns) {
      if (n.kind === "folder") {
        walk(n.children ?? [], [...path, n.title]);
        continue;
      }
      const days = new Set([...(n.checkIns ?? []), ...(n.done && n.doneOn ? [n.doneOn] : [])]);
      for (const d of days) {
        if (d < from || d > to) continue;
        const entry: CheckIn = { id: n.id, title: n.title, path, done: !!n.done, checkedIn: (n.checkIns ?? []).includes(d), finished: !!n.done && n.doneOn === d };
        out.set(d, [...(out.get(d) ?? []), entry]);
      }
    }
  };
  walk(nodes, []);
  return out;
}

export function toggleCollapsed(list: TodoList, id: string): TodoList {
  return { ...list, nodes: edit(list.nodes, id, (n) => (n.kind === "folder" ? { ...n, collapsed: !n.collapsed } : n)) };
}

export function removeNode(list: TodoList, id: string): TodoList {
  return { ...list, nodes: edit(list.nodes, id, () => null) };
}

/**
 * Moves a node into folder `newParentId` (null: the top level) at `index` (past the end: the end).
 * A folder cannot go into itself or into one of its own folders: the list as it was.
 */
export function moveNode(list: TodoList, id: string, newParentId: string | null, index = Number.MAX_SAFE_INTEGER): TodoList {
  const node = findNode(list.nodes, id);
  if (!node) return list;
  if (newParentId !== null) {
    const target = findNode(list.nodes, newParentId);
    if (!target || target.kind !== "folder" || isWithin(node, newParentId)) return list;
  }
  const without = removeNode(list, id).nodes;
  const put = (siblings: TodoNode[]) => {
    const at = Math.max(0, Math.min(index, siblings.length));
    return [...siblings.slice(0, at), node, ...siblings.slice(at)];
  };
  if (newParentId === null) return { ...list, nodes: put(without) };
  return { ...list, nodes: edit(without, newParentId, (f) => opened(f, put(f.children ?? []))) };
}

/** Items not yet done, anywhere in the list: the sidebar icon's count. */
export function countOpen(nodes: TodoNode[]): number {
  let n = 0;
  for (const x of nodes) n += x.kind === "item" ? (x.done ? 0 : 1) : countOpen(x.children ?? []);
  return n;
}

/** Every folder with its depth, in order shown: the "Move to…" choices. */
export function folderChoices(nodes: TodoNode[], depth = 0): { id: string; title: string; depth: number }[] {
  return nodes.flatMap((n) => (n.kind === "folder" ? [{ id: n.id, title: n.title, depth }, ...folderChoices(n.children ?? [], depth + 1)] : []));
}

/** The list as shown on `today`: a done item stays until the day it was done is over (legacy done items without a day count as earlier); folders are kept, even when emptied by that. */
export function visibleTodos(nodes: TodoNode[], today: string): TodoNode[] {
  return nodes.filter((n) => !(n.kind === "item" && n.done && n.doneOn !== today)).map((n) => (n.children ? { ...n, children: visibleTodos(n.children, today) } : n));
}

/**
 * Reads whatever was saved (or sent by the window) as a list: nodes that are malformed are dropped, a repeated id
 * drops the later node, items keep no children, folders no check.
 */
export function normalize(raw: unknown, now = new Date().toISOString()): TodoList {
  if (!isRecord(raw)) return { nodes: [] };
  const seen = new Set<string>();
  const read = (v: unknown): TodoNode[] => {
    if (!Array.isArray(v)) return [];
    const out: TodoNode[] = [];
    for (const x of v) {
      if (!isRecord(x)) continue;
      const { id, kind, title } = x;
      if (typeof id !== "string" || !id || seen.has(id)) continue;
      if ((kind !== "folder" && kind !== "item") || typeof title !== "string" || !title.trim()) continue;
      seen.add(id);
      const createdAt = typeof x.createdAt === "string" && x.createdAt ? x.createdAt : now;
      if (kind === "folder") {
        out.push({ id, kind, title: title.trim(), createdAt, ...(x.collapsed === true ? { collapsed: true } : {}), children: read(x.children) });
      } else {
        const became = BECAME_KINDS.find((k) => k === x.becameKind);
        const done = x.done === true;
        const doneOn = done && isDay(x.doneOn) ? x.doneOn : undefined;
        const checkIns = Array.isArray(x.checkIns) ? [...new Set(x.checkIns.filter(isDay))].sort() : [];
        out.push({
          id,
          kind,
          title: title.trim(),
          createdAt,
          done,
          ...(doneOn ? { doneOn } : {}),
          ...(done && became ? { becameKind: became, ...(typeof x.becameRef === "string" && x.becameRef ? { becameRef: x.becameRef } : {}) } : {}),
          ...(checkIns.length ? { checkIns } : {}),
        });
      }
    }
    return out;
  };
  return { nodes: read(raw.nodes) };
}
