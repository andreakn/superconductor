// The Todo view's log: per day, the todo items checked in, and the music (features and standalone chats) worked on.
// A feature counts as worked on a day when one of its chats has a message of yours from that day (on this
// machine's clock). Music a todo item became shows under that item ("via"); the rest is "music without a todo".
// Everything here is pure; core/worklog.ts reads the days from the chats on disk.
import { type CheckIn, localDay, type TodoNode, todoLog } from "./todolist.ts";

/** A feature (or standalone chat), live or archived, with the days it was worked on. */
export type WorkedMusic = {
  id: string;
  name: string;
  title?: string;
  /** Its orchestra. */
  line?: string;
  kind?: "chat";
  archived: boolean;
  /** Archived: its archive folder (to open it). */
  folder?: string;
  /** Sorted, each once (YYYY-MM-DD). */
  days: string[];
};

/** The local days (within [from, to]) of the `user` events in a chat's saved lines. History carried over from an archived feature (before a `continued` event) is not counted. */
export function userDays(lines: Iterable<string>, from: string, to: string): string[] {
  let days = new Set<string>();
  for (const l of lines) {
    if (l.startsWith('{"t":"continued"') && !l.includes('"how":"rewind"') && !l.includes('"how":"switch"')) {
      days = new Set();
      continue;
    }
    if (!l.startsWith('{"t":"user"')) continue;
    try {
      const at = (JSON.parse(l) as { at?: unknown }).at;
      if (typeof at !== "string") continue;
      const t = new Date(at);
      if (Number.isNaN(t.getTime())) continue;
      const d = localDay(t);
      if (d >= from && d <= to) days.add(d);
    } catch {
      // a broken line: skipped
    }
  }
  return [...days].sort();
}

/** The days in [from, to], newest first. A reversed range is read the right way round. */
export function daysBetween(from: string, to: string): string[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const [y, m, d] = a.split("-").map(Number);
  const out: string[] = [];
  for (let t = new Date(y, m - 1, d); localDay(t) <= b && out.length < 3700; t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)) out.push(localDay(t));
  return out.reverse();
}

/** The feature ids todo items point at (what they became). */
export function linkedIds(nodes: TodoNode[]): Set<string> {
  const out = new Set<string>();
  const walk = (ns: TodoNode[]) => {
    for (const n of ns) {
      if (n.kind === "folder") walk(n.children ?? []);
      else if (n.becameRef && n.becameKind !== "wish") out.add(n.becameRef);
    }
  };
  walk(nodes);
  return out;
}

/** Per day in [from, to], the music worked on that no todo item points at; with an orchestra, only that orchestra's (standalone chats have none). */
export function musicLog(music: WorkedMusic[], linked: Set<string>, from: string, to: string, orchestra?: string): Map<string, WorkedMusic[]> {
  const out = new Map<string, WorkedMusic[]>();
  for (const m of music) {
    if (linked.has(m.id)) continue;
    if (orchestra && m.line !== orchestra) continue;
    for (const d of m.days) if (d >= from && d <= to) out.set(d, [...(out.get(d) ?? []), m]);
  }
  return out;
}

/** An entry under a day's todos: checked in and/or marked done that day, and/or the music it became was worked on that day (`via`). */
export type LogTodo = CheckIn & { via?: WorkedMusic };
export type LogDay = { day: string; todos: LogTodo[]; music: WorkedMusic[] };

/** The whole log for [from, to]: days with anything in them, newest first. */
export function workLog(nodes: TodoNode[], music: WorkedMusic[], from: string, to: string, orchestra?: string): LogDay[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const checked = todoLog(nodes, a, b);
  const byId = new Map(music.map((m) => [m.id, m]));
  const unlinked = musicLog(music, linkedIds(nodes), a, b, orchestra);
  // Items whose music was worked on: per day, shown under the item.
  const via = new Map<string, LogTodo[]>();
  const walk = (ns: TodoNode[], path: string[]) => {
    for (const n of ns) {
      if (n.kind === "folder") walk(n.children ?? [], [...path, n.title]);
      else if (n.becameRef && n.becameKind !== "wish") {
        const m = byId.get(n.becameRef);
        for (const d of m?.days ?? []) if (d >= a && d <= b) via.set(d, [...(via.get(d) ?? []), { id: n.id, title: n.title, path, done: !!n.done, checkedIn: false, finished: false, via: m }]);
      }
    }
  };
  walk(nodes, []);
  return daysBetween(a, b).flatMap((day): LogDay[] => {
    const todos: LogTodo[] = (checked.get(day) ?? []).map((c) => ({ ...c }));
    for (const v of via.get(day) ?? []) {
      const same = todos.find((t) => t.id === v.id);
      if (same) same.via = v.via;
      else todos.push(v);
    }
    const m = unlinked.get(day) ?? [];
    return todos.length || m.length ? [{ day, todos, music: m }] : [];
  });
}
