// How many features (or standalone chats) have an agent working: the sidebar's tabs show it, so you can see
// before quitting that it would stop them. DOM-free, so it is tested under node.
import { nameLabel } from "./songs.ts";

/** How many of `featureIds` have at least one chat that `isRunning` says is working. */
export function workingCount(featureIds: string[], chats: { id: string; featureId: string }[], isRunning: (chatId: string) => boolean): number {
  const working = new Set(chats.filter((c) => isRunning(c.id)).map((c) => c.featureId));
  return featureIds.filter((id) => working.has(id)).length;
}

/** The working indicator's tooltip: how many, and that quitting stops them. */
export function workingTitle(n: number, noun: "feature" | "chat" | "wish"): string {
  const plural = noun === "wish" ? "wishes" : `${noun}s`;
  return `${n === 1 ? `${n} ${noun} has` : `${n} ${plural} have`} an agent working: quitting stops ${n === 1 ? "it" : "them"}`;
}

/** Where a working chat lives, as the window's tabs (and Coda) sort it. */
export type WorkingConcept = "music" | "wish" | "chat" | "coda";
export const WORKING_CONCEPTS: WorkingConcept[] = ["music", "wish", "chat", "coda"];

/** A chat at work, described for "⏳ Restarts when idle · N agents working": which song, which chat. */
export type WorkingChat = {
  chatId: string;
  featureId: string;
  concept: WorkingConcept;
  /** The song shown (a Coda run: the feature it learns from). */
  song: string;
  title?: string;
  /** The repo of a repo chat (the window labels it). */
  repo?: string;
  /** A repo's lessons chat. */
  lessons?: true;
  /** Which chat: "<repo>'s chat", "<repo> lessons" (a repo's lessons chat) or "central". */
  chat: string;
  /** No turn running, only messages waiting. */
  queued?: boolean;
};

type WorkingFeature = { id: string; name: string; title?: string; kind?: string; wish?: unknown; codaFor?: { name: string; title?: string } };
type WorkingChatRef = { id: string; featureId: string; repo?: string; lessons?: true };

/**
 * The working chats (main's list: running or queued, Coda runs and lessons chats included), one entry each,
 * by concept (as `paneOf` sorts: chats, then Coda runs, wishes, the rest music) and song. Chats whose
 * feature is gone are left out.
 */
export function describeWorking(working: { chatId: string; queued?: boolean }[], state: { features: WorkingFeature[]; chats: WorkingChatRef[] }): WorkingChat[] {
  const out: WorkingChat[] = [];
  for (const w of working) {
    const chat = state.chats.find((c) => c.id === w.chatId);
    const f = chat && state.features.find((x) => x.id === chat.featureId);
    if (!chat || !f) continue;
    const concept: WorkingConcept = f.kind === "chat" ? "chat" : f.codaFor ? "coda" : f.wish ? "wish" : "music";
    const coda = concept === "coda" ? f.codaFor : undefined;
    const title = coda ? coda.title : f.title;
    out.push({
      chatId: chat.id,
      featureId: f.id,
      concept,
      song: nameLabel(coda ? coda.name : f.name),
      ...(title ? { title } : {}),
      ...(chat.repo ? { repo: chat.repo } : {}),
      ...(chat.lessons ? { lessons: true as const } : {}),
      chat: chat.lessons ? `${chat.repo ?? ""} lessons`.trim() : chat.repo ? `${chat.repo}'s chat` : "central",
      ...(w.queued ? { queued: true } : {}),
    });
  }
  const rank = (c: WorkingConcept) => WORKING_CONCEPTS.indexOf(c);
  return out.sort((a, b) => rank(a.concept) - rank(b.concept) || a.song.localeCompare(b.song));
}
