// The music worked on in a span of days, for the Todo view's log (shared/worklog.ts): live features from their
// chats in the data folder, archived ones from their archive folders. A day counts when one of its chats has a
// message of yours from that day. Coda runs and lessons chats are left out.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Chat } from "../../shared/chat.ts";
import { localDay } from "../../shared/todolist.ts";
import type { ArchivedFeature, Feature } from "../../shared/types.ts";
import { userDays, type WorkedMusic } from "../../shared/worklog.ts";

/** The days in [from, to] a chat file has messages of yours on. A file last written before `from` cannot have any: not read. */
export function fileDays(path: string, from: string, to: string): string[] {
  try {
    if (!existsSync(path) || localDay(statSync(path).mtime) < from) return [];
    return userDays(readFileSync(path, "utf8").split("\n"), from, to);
  } catch {
    return [];
  }
}

const merge = (...lists: string[][]) => [...new Set(lists.flat())].sort();

/**
 * Every feature and standalone chat worked on in [from, to] (those with no day in it are left out).
 * `chatFile` says where a live chat's events are saved. A live feature and an archived one with the same id (should
 * not happen) count as one, the live one.
 */
export function workedMusic(live: { features: Feature[]; chats: Chat[] }, chatFile: (chatId: string) => string, archived: ArchivedFeature[], from: string, to: string): WorkedMusic[] {
  const out = new Map<string, WorkedMusic>();
  for (const f of live.features) {
    if (f.codaFor || f.auditionFor) continue;
    const days = merge(...live.chats.filter((c) => c.featureId === f.id && !c.lessons && !c.coda).map((c) => fileDays(chatFile(c.id), from, to)));
    if (days.length)
      out.set(f.id, { id: f.id, name: f.name, ...(f.title ? { title: f.title } : {}), ...(f.line ? { line: f.line } : {}), ...(f.kind ? { kind: f.kind } : {}), archived: f.archived, days });
  }
  for (const a of archived) {
    if (a.coda || out.has(a.id)) continue;
    const days = merge(...a.chats.filter((c) => !c.aside && c.messages > 0).map((c) => fileDays(join(a.folder, c.file), from, to)));
    if (days.length)
      out.set(a.id, { id: a.id, name: a.name, ...(a.title ? { title: a.title } : {}), ...(a.line ? { line: a.line } : {}), ...(a.kind ? { kind: a.kind } : {}), archived: true, folder: a.folder, days });
  }
  return [...out.values()];
}
