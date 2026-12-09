// What the user writes in a chat's composer (and only there: programmatic sends use chat:send and never
// reach a wish's issue). In a wish feature whose wish waits for the user, "Answer wish" posts it on the
// issue (Supervisor.answer) and then only notes it in the chat: the agent gets no turn on it, as the
// resumed triage reads it from the issue's comments (sending it as well made the agent answer twice).
// Anything else goes to the chat as it always did. Decisions 280 and 294.
import { withAttachments } from "../../shared/chat.ts";
import type { Feature, Result, WishRun } from "../../shared/types.ts";
import { POSTED_NOTE, routeMessage, wishAnswerText } from "../../shared/wishchat.ts";

export type ComposerMessage = {
  text: string;
  /** Files attached in the composer (their paths in the feature). */
  attached: string[];
  /** What the composer offered: Answer wish, or Send / Send to chat only. */
  intent: "answer" | "chat";
  /** Answer wish's Fully answered (ticked by default). */
  fullyAnswered?: boolean;
};

export type ComposerDeps = {
  featureOfChat(chatId: string): Feature | undefined;
  runs(): WishRun[];
  send(chatId: string, text: string): Result<void>;
  /** Chats.note: shown in the chat as the user's message, never sent to the agent. */
  note(chatId: string, text: string): Result<void>;
  /** Supervisor.answer, from the chat. */
  answer(key: string, text: string, fullyAnswered: boolean): Promise<Result<string>>;
  /** A message went to the chat as it is (Supervisor.chatAnswered: a reply typed to a chat's question that paused a wish carries it on). */
  sentToChat?(chatId: string): void;
};

/** Sends a composer message: the outcome of answering the wish (in words) when it was one. Nothing reaches the chat when posting fails; an answer posted is only noted in the chat. */
export async function sendFromComposer(d: ComposerDeps, chatId: string, m: ComposerMessage): Promise<Result<{ answered?: string }>> {
  const text = m.text.trim() || (m.attached.length ? "(see the attached files)" : "");
  const route = routeMessage(d.featureOfChat(chatId), d.runs(), text, m.intent);
  if (route.to === "error") return { ok: false, error: route.error };
  if (route.to === "chat") {
    const r = d.send(chatId, withAttachments(text, m.attached));
    if (r.ok) d.sentToChat?.(chatId);
    return r.ok ? { ok: true, value: {} } : r;
  }
  const posted = await d.answer(route.key, wishAnswerText(m.text, m.attached), m.fullyAnswered !== false).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!posted.ok) return posted;
  if (!text) return { ok: true, value: { answered: posted.value } };
  const noted = d.note(chatId, withAttachments(`${text}\n\n${POSTED_NOTE}`, m.attached));
  return { ok: true, value: { answered: noted.ok ? posted.value : `${posted.value} (Not added to the chat: ${noted.error})` } };
}
