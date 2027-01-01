// Attention: what a chat or a feature wants from the user. One function for every view (the sidebar, the Board,
// Offstage's phone page, the inbox), so they agree. Pure: the window and the main process feed it what they know.
//
// Five states, most urgent first. Each comes with a one-line "waiting for: …" (the transcript's open question, or
// the PR's state), so "needs you" never arrives without the task.
import type { ChatItem } from "./chat.ts";
import { describeAsk, openAsk } from "./asks.ts";

export type AttentionState = "needs" | "failing" | "review" | "working" | "done";
/** Most urgent first: the order of the sidebar's groups, and which state of a feature's parts wins. */
export const ATTENTION_STATES: readonly AttentionState[] = ["needs", "failing", "review", "working", "done"];
export const ATTENTION_LABEL: Record<AttentionState, string> = {
  needs: "Needs you",
  failing: "Failing",
  review: "Ready for review",
  working: "Working",
  done: "Done",
};
/** Whether a state wants the user (the others are nothing to do for them). */
export const wantsYou = (s: AttentionState): boolean => s === "needs" || s === "failing" || s === "review";

/** `waitingFor` completes "waiting for: …"; absent when nothing waits on the user (working, done). */
export type AttentionLine = { state: AttentionState; waitingFor?: string };

const urgency = (s: AttentionState): number => ATTENTION_STATES.indexOf(s);
/** The most urgent of some lines (the first of equals, so a line with a text is kept over a later one). */
export function mostUrgent(lines: AttentionLine[]): AttentionLine {
  let best: AttentionLine = { state: "done" };
  let found = false;
  for (const l of lines) {
    if (!found || urgency(l.state) < urgency(best.state)) {
      best = l;
      found = true;
    }
  }
  return best;
}

const oneLine = (s: string, max = 140): string => {
  const line = s.split("\n").find((l) => l.trim())?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

// ---- A chat ----

/** What a window or page knows of a chat: its activity, the open ask (one line) and how its last turn ended. */
export type ChatSignals = {
  running: boolean;
  /** The open question or permission request, in one line (`askLine`); set while the chat waits for an answer. */
  ask?: string;
  /** It finished (or stopped) while the user was elsewhere, and they have not looked since. */
  unread: boolean;
  /** How its last turn ended: `text` is the start of its answer, or the error. */
  ended?: { ok: boolean; text?: string };
};

export function chatAttention(c: ChatSignals): AttentionLine {
  if (c.ask !== undefined) return { state: "needs", waitingFor: `your answer: ${oneLine(c.ask)}` };
  if (c.running) return { state: "working" };
  if (c.unread && c.ended && !c.ended.ok) return { state: "failing", waitingFor: `you to look at why it stopped${c.ended.text ? `: ${oneLine(c.ended.text.replace(/^Stopped:\s*/, ""))}` : ""}` };
  if (c.unread) return { state: "review", waitingFor: c.ended?.text && c.ended.text !== "Done." ? `you to read its answer: ${oneLine(c.ended.text)}` : "you to look at what it did" };
  return { state: "done" };
}

/** The chat's open question or permission request in one line, from its transcript's items; undefined when nothing is open. */
export function askLine(items: ChatItem[]): string | undefined {
  const open = openAsk(items);
  return open && describeAsk(open).short;
}

/** How the chat's last turn ended, from its transcript's items (the answer's first line, or the error). */
export function lastEnded(items: ChatItem[]): { ok: boolean; text?: string } | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === "result") {
      if (it.paused) return undefined; // not ended: it carries on when it is resumed
      if (!it.ok) return { ok: false, text: it.error ?? "it failed" };
      const text = [...items.slice(0, i)].reverse().find((x): x is Extract<ChatItem, { kind: "text" }> => x.kind === "text");
      return { ok: true, ...(text ? { text: oneLine(text.text) } : {}) };
    }
    if (it.kind === "user") return undefined; // a newer turn began: nothing has ended since
  }
  return undefined;
}

// ---- A repo's PR and its agent's report ----

/** The part of a repo's overview (a PR and what its agent reported) the rules read. */
export type RepoSignals = {
  reported?: { status?: string; text: string };
  pr?: {
    state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED";
    mergeable: string;
    reviewDecision: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null;
    mergeState?: string;
    threads: unknown[];
    approvals: unknown[];
    changesRequested: string[];
    requested: string[];
    checks: { state: "none" | "passing" | "pending" | "failing"; failed: unknown[] };
  } | null;
};

export function repoAttention(r: RepoSignals): AttentionLine {
  const pr = r.pr;
  const status = r.reported?.status;
  const said = r.reported ? oneLine(r.reported.text, 100) : "";
  // A merged PR settles it: a "blocked" the agent never replaced (its later work reported nothing) is stale.
  const stale = status === "blocked" && pr?.state === "MERGED";
  if (status === "needs-input" && !stale) return { state: "needs", waitingFor: `your answer: ${said}` };
  if (status === "blocked" && !stale) return { state: "needs", waitingFor: `you to unblock it: ${said}` };
  if (pr && (pr.state === "OPEN" || pr.state === "DRAFT")) {
    if (pr.checks.state === "failing") return { state: "failing", waitingFor: `the checks to pass (${pr.checks.failed.length} failing)` };
    if (pr.mergeable === "CONFLICTING") return { state: "failing", waitingFor: "the merge conflicts to be fixed" };
    if (pr.changesRequested.length || pr.reviewDecision === "CHANGES_REQUESTED") return { state: "failing", waitingFor: `the changes ${pr.changesRequested.length ? `${pr.changesRequested.join(", ")} asked for` : "asked for"} to be made` };
    if (pr.threads.length) return { state: "review", waitingFor: `you to answer ${pr.threads.length} unresolved review comment${pr.threads.length === 1 ? "" : "s"}` };
    if (pr.checks.state === "pending") return { state: "working", waitingFor: "the checks to finish" };
    if (pr.state === "DRAFT") return { state: "working", waitingFor: "you to mark the draft PR ready" };
    if (pr.reviewDecision === "APPROVED") return { state: "review", waitingFor: "you to merge the approved PR" };
    return { state: "review", waitingFor: pr.requested.length ? `a review (asked: ${pr.requested.join(", ")})` : "a review of the PR" };
  }
  if (pr?.state === "MERGED") return { state: "done" };
  if (status === "working") return { state: "working" };
  if (status === "ready" || status === "in-review") return { state: "review", waitingFor: status === "ready" ? "you to look at what is ready" : "the review" };
  return { state: "done" };
}

// ---- A feature ----

/**
 * A feature's state: the most urgent of its chats' and its repos' (and the comments autopilot waits for the user to
 * bless). Its line is the winning part's.
 */
export function featureAttention(parts: { chats: AttentionLine[]; repos: RepoSignals[]; blessing?: number }): AttentionLine {
  const lines: AttentionLine[] = [...parts.chats, ...parts.repos.map(repoAttention)];
  if (parts.blessing) lines.unshift({ state: "needs", waitingFor: `you to bless ${parts.blessing === 1 ? "a comment" : `${parts.blessing} comments`} by others` });
  return mostUrgent(lines);
}

/** "waiting for: …" for a line (empty when nothing waits on the user). */
export const waitingText = (l: AttentionLine): string => (l.waitingFor ? `waiting for: ${l.waitingFor}` : "");

// ---- The tooltip on a tab's attention dot ----

export type Attention = "needs" | "done";

/**
 * Names the chats behind a dot. Chats waiting for an answer come first (they make the dot red);
 * chats that only finished unseen follow. Undefined when nothing wants the user. A chat's `waitingFor`
 * (what it asks) follows its name.
 */
export function attentionTitle(chats: { title: string; state: Attention | undefined; waitingFor?: string }[]): string | undefined {
  const names = (s: Attention) => chats.filter((c) => c.state === s).map((c) => `${c.title.trim() || "Untitled chat"}${c.waitingFor && s === "needs" ? ` (${c.waitingFor})` : ""}`);
  const needs = names("needs");
  const done = names("done");
  const lines: string[] = [];
  if (needs.length) lines.push(`${needs.length === 1 ? "Needs you" : `${needs.length} chats need you`}: ${needs.join(", ")}`);
  if (done.length) lines.push(`Finished while you were away: ${done.join(", ")}`);
  return lines.length ? lines.join("\n") : undefined;
}

// ---- The inbox ----

/** One attention event: a chat asked, finished or stopped while the user was elsewhere. */
export type InboxEntry = {
  id: string;
  chatId: string;
  /** What it was: asked (needs), stopped (failing), finished (review). */
  kind: "needs" | "failing" | "review";
  /** What it was about: the question, what approval is for, the answer's start, the error. */
  text: string;
  /** Epoch ms. */
  at: number;
  read: boolean;
};

/** The last this many events are kept. */
export const INBOX_MAX = 50;

/** The entry added to the list (newest first), replacing one with the same id; the oldest beyond `max` fall away. */
export function addEntry(list: InboxEntry[], e: InboxEntry, max = INBOX_MAX): InboxEntry[] {
  return [e, ...list.filter((x) => x.id !== e.id)].slice(0, max);
}

/** Everything about the chat is read (the user opened it, or answered). The same list when there was nothing to read. */
export function markChatRead(list: InboxEntry[], chatId: string): InboxEntry[] {
  return list.some((e) => e.chatId === chatId && !e.read) ? list.map((e) => (e.chatId === chatId ? { ...e, read: true } : e)) : list;
}

export const unreadCount = (list: InboxEntry[]): number => list.filter((e) => !e.read).length;

/**
 * The entry "next unread" opens: the most urgent unread one (asks, then stops, then finished), the oldest of those
 * first so none is left behind. `exists` skips chats since closed or archived.
 */
export function nextUnread(list: InboxEntry[], exists: (chatId: string) => boolean = () => true): InboxEntry | undefined {
  const rank = (k: InboxEntry["kind"]) => urgency(k);
  return list
    .filter((e) => !e.read && exists(e.chatId))
    .sort((a, b) => rank(a.kind) - rank(b.kind) || a.at - b.at)[0];
}

/** What a notification of a chat event becomes in the inbox. */
export function entryOf(chatId: string, n: { kind: "done" | "needs"; what: "question" | "approval" | "done" | "stopped"; body: string }, at: number, key: string): InboxEntry {
  const kind = n.kind === "needs" ? "needs" : n.what === "stopped" ? "failing" : "review";
  return { id: `${chatId}:${key}`, chatId, kind, text: n.body, at, read: false };
}

/** The key for "next unread": Cmd+Shift+U on macOS, Ctrl+Shift+U elsewhere (the menu's accelerator; a browser page reads it itself). */
export function nextUnreadKey(e: { key: string; altKey: boolean; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }, mac: boolean): boolean {
  return e.key.toLowerCase() === "u" && e.shiftKey && !e.altKey && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
}
