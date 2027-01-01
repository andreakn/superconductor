// What every chat is doing, across all workspaces: working, waiting for the
// user (a permission or a question), or finished while the user looked away.
import { useSyncExternalStore } from "react";
import { addEntry, askLine, type AttentionLine, type ChatSignals, chatAttention, entryOf, type InboxEntry, markChatRead, nextUnread } from "../../shared/attention.ts";
import { describeAsk } from "../../shared/asks.ts";
import { applyEvent, emptyView, noticeBody } from "../../shared/chat.ts";
import { onInstanceSwitched } from "./instance.ts";
import { useStore } from "./store.ts";

export type Activity = { running: boolean; waiting: number; unread: boolean };
/** `body`: what it is about (the question, what approval is for, the answer's start). */
export type Notice = { chatId: string; kind: "done" | "needs"; what: "question" | "approval" | "done" | "stopped"; body: string };

type ChatState = { running: boolean; waiting: Set<string>; unread: boolean; lastText?: string; /** What each open ask is about (by its id), one line. */ asks: Map<string, string>; /** How its last turn ended. */ ended?: { ok: boolean; text?: string } };
const chats = new Map<string, ChatState>();
/** The last attention events (shared/attention.ts), newest first: the inbox. Kept while the window is open. */
let inbox: InboxEntry[] = [];
const listeners = new Set<() => void>();
let version = 0;
let visibleChat: string | null = null;
let onNotice: (n: Notice) => void = () => {};

const get = (id: string) => {
  let c = chats.get(id);
  if (!c) chats.set(id, (c = { running: false, waiting: new Set(), unread: false, asks: new Map() }));
  return c;
};
const changed = () => {
  version++;
  for (const l of listeners) l();
};
const seen = (id: string) => id === visibleChat && document.hasFocus();
/** Notes an attention event in the inbox: unread unless the user is looking at the chat as it happens. */
const addToInbox = (n: Notice, key: string) => {
  inbox = addEntry(inbox, { ...entryOf(n.chatId, n, Date.now(), key), read: seen(n.chatId) });
};

window.superconductor.onChatEvent((chatId, e) => {
  const c = get(chatId);
  switch (e.t) {
    case "status":
      c.running = e.running;
      if (e.running) c.ended = undefined; // a new turn: what the last one ended in is old
      break;
    case "text":
      c.lastText = e.text;
      return;
    case "permission":
    case "question": {
      c.waiting.add(e.id);
      c.asks.set(e.id, describeAsk(e.t === "question" ? { kind: "question", id: e.id, questions: e.questions, answered: false, answers: null } : { kind: "permission", id: e.id, tool: e.tool, input: e.input, reason: e.reason }).short);
      const n: Notice = { chatId, kind: "needs", what: e.t === "question" ? "question" : "approval", body: noticeBody(e) };
      addToInbox(n, `ask:${e.id}`);
      if (!seen(chatId)) onNotice(n);
      break;
    }
    case "site_ask": {
      c.waiting.add(e.id);
      c.asks.set(e.id, `may it open ${e.site}?`);
      const n: Notice = { chatId, kind: "needs", what: "approval", body: noticeBody(e) };
      addToInbox(n, `ask:${e.id}`);
      if (!seen(chatId)) onNotice(n);
      break;
    }
    case "permission_answer":
    case "question_answer":
    case "site_answer":
      c.waiting.delete(e.id);
      c.asks.delete(e.id);
      // Answering is looking: the chat's asks are read.
      inbox = markChatRead(inbox, chatId);
      break;
    case "result": {
      // Paused by the user: no news, and what it said before is old by now.
      if (e.paused) {
        c.unread = false;
        inbox = markChatRead(inbox, chatId);
        break;
      }
      const body = noticeBody(e, c.lastText);
      c.ended = { ok: e.ok, text: e.ok ? c.lastText?.split("\n").find((l) => l.trim())?.trim() : (e.error ?? "it failed") };
      if (!seen(chatId)) {
        c.unread = true;
        const n: Notice = { chatId, kind: "done", what: e.ok ? "done" : "stopped", body };
        addToInbox(n, `end:${e.id}`);
        onNotice(n);
      }
      break;
    }
    default:
      return;
  }
  changed();
});

// The window hears only the events after it loads, and a hall switch reloads it: the chats already at work say so
// here, or they would look idle until their next status. The answer is as new as any event heard before it.
// Switching to another instance (a peer on the radio station, or back) does not reload the window: what was known
// is of the other instance (its events were not heard meanwhile), so it is dropped and asked for again.
let loads = 0;
function loadActivity(): void {
  const n = ++loads;
  void window.superconductor
    .chatActivity()
    .then((list) => {
      if (n !== loads) return; // asked of an instance no longer shown
      for (const a of list) {
        const c = get(a.chatId);
        c.running = a.running;
        c.waiting = new Set(a.waiting);
        if (a.waiting.length) void loadAsk(n, a.chatId);
      }
      if (list.length) changed();
    })
    .catch(() => {});
}
/**
 * What a chat that was already waiting asks, read from its transcript (the window heard no event of it): its line, and
 * an inbox entry, as the event would have made.
 */
async function loadAsk(n: number, chatId: string): Promise<void> {
  try {
    const events = await window.superconductor.chatEvents(chatId);
    if (n !== loads) return;
    const items = events.reduce(applyEvent, emptyView()).items;
    const c = get(chatId);
    const line = askLine(items);
    if (line === undefined || !c.waiting.size) return;
    c.asks.set([...c.waiting].at(-1)!, line);
    if (!inbox.some((x) => x.chatId === chatId && x.kind === "needs")) {
      inbox = addEntry(inbox, { id: `${chatId}:ask:loaded`, chatId, kind: "needs", text: line, at: Date.now(), read: seen(chatId) });
    }
    changed();
  } catch {}
}
loadActivity();
onInstanceSwitched(() => {
  chats.clear();
  inbox = [];
  changed();
  loadActivity();
});

window.addEventListener("focus", () => {
  if (visibleChat) markRead(visibleChat);
});

/** The user has looked at the chat: it is no longer unread, and its inbox entries are read. */
function markRead(id: string): void {
  window.superconductor.reportSeen(visibleChat, [id]);
  const was = inbox;
  inbox = markChatRead(inbox, id);
  if (chats.get(id)?.unread) get(id).unread = false;
  else if (was === inbox) return;
  changed();
}

/** The chat the user is looking at (null when none). Marks it read. */
export function setVisibleChat(id: string | null): void {
  visibleChat = id;
  if (id) markRead(id);
  else window.superconductor.reportSeen(null, []);
}

export function onActivityNotice(fn: (n: Notice) => void): void {
  onNotice = fn;
}

export function activityOf(chatIds: string[]): Activity {
  let running = false;
  let waiting = 0;
  let unread = false;
  for (const id of chatIds) {
    const c = chats.get(id);
    if (!c) continue;
    running ||= c.running;
    waiting += c.waiting.size;
    unread ||= c.unread;
  }
  return { running, waiting, unread };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Re-renders the caller whenever any chat's activity changes. */
export function useActivityVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

/**
 * Something read from the chats' activity (`pick` calls activityOf, attentionOf, chatLine…): the caller renders again
 * only when it changes (by `equal`), not at every change of any chat's activity.
 */
export function useActivitySelect<S>(pick: () => S, equal?: (a: S, b: S) => boolean): S {
  return useStore({ get: () => version, subscribe }, pick, equal);
}

/** What a chat wants from the user: "needs" (waiting for an answer), "done" (finished unseen), or nothing. */
export function attentionOf(chatId: string): "needs" | "done" | undefined {
  const c = chats.get(chatId);
  if (!c) return undefined;
  if (c.waiting.size > 0) return "needs";
  if (c.unread) return "done";
  return undefined;
}

/** A chat's state and its "waiting for" line (shared/attention.ts): what every view shows of it. */
export function chatLine(chatId: string): AttentionLine {
  const c = chats.get(chatId);
  if (!c) return { state: "done" };
  const signals: ChatSignals = { running: c.running, unread: c.unread, ...(c.waiting.size ? { ask: [...c.asks.values()].at(-1) ?? "a question or permission request" } : {}), ...(c.ended ? { ended: c.ended } : {}) };
  return chatAttention(signals);
}

/** The inbox: the last attention events, newest first. Read with `useActivityVersion` to follow it. */
export const inboxEntries = (): InboxEntry[] => inbox;

/** The entry "next unread" opens (the most urgent unread one of a chat that is still there), or undefined. */
export const nextUnreadEntry = (exists: (chatId: string) => boolean): InboxEntry | undefined => nextUnread(inbox, exists);

/** Marks a chat's entries read (a click on one, or "next unread" opening it). */
export function readChat(chatId: string): void {
  markRead(chatId);
}

/** Marks every entry read. */
export function readAll(): void {
  if (!inbox.some((e) => !e.read)) return;
  window.superconductor.reportSeen(visibleChat, [...new Set(inbox.flatMap((e) => (e.read ? [] : [e.chatId])))]);
  inbox = inbox.map((e) => ({ ...e, read: true }));
  changed();
}
