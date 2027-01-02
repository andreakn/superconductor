// A wish feature's chats while the wish waits for the user (decision 280): what the user types there is
// their answer, posted on the issue by Superconductor (Supervisor.answer), so the wish carries on. Pure:
// the window uses it for the banner and the composer, the main process to decide where a message goes.
import type { Feature, WishRun } from "./types.ts";

/**
 * The titles of a wish's own step chats (triage, each verification, the verification of a conflict resolution,
 * a re-verification of what was pushed after one, the reproduction of a verifier's findings; "(fresh)": started
 * again after one ended without a verdict): none of them is the implementer.
 */
export const WISH_CHAT_TITLE = /^(Triage|Verify \d+|Verify merge \d+|Re-verify \d+|Reproduce \d+)( \(fresh\))?$/;

/** A run this instance still holds the wish for (in flight, or waiting for the user). */
export const isHeld = (r: WishRun) => !r.handedOff && r.stage !== "merged";

/** A run whose next step gives its feature a chat, if it has none yet (triage's, or the implementer's). */
export const startsChat = (r: WishRun) => !r.handedOff && (r.stage === "triaging" || r.stage === "planned" || r.stage === "implementing");

/** Where a wish feature's wish stands, as its chats see it. */
export type WishMode =
  /** Not a wish feature (or archived, or its wish is done, or there is no run): a chat like any other. */
  | { kind: "none" }
  /** Held here and waiting for the user: a reply in the chat answers it on the issue. */
  | { kind: "waiting"; run: WishRun }
  /**
   * Held here and waiting on one of its chats' own question or permission request (`askingChatId`): answered
   * in that chat, it carries on where it was (decision 275), so nothing is posted on the issue from here.
   */
  | { kind: "asked"; run: WishRun; chatId: string }
  /** Held here and being worked unsupervised. */
  | { kind: "working"; run: WishRun }
  /** Another instance holds it (or it was let go): answered there or on GitHub. */
  | { kind: "elsewhere"; run: WishRun };

export function wishModeOf(f: Pick<Feature, "id" | "wish" | "archived"> | undefined, runs: WishRun[]): WishMode {
  if (!f?.wish || f.archived) return { kind: "none" };
  const mine = runs.filter((r) => r.featureId === f.id && r.stage !== "merged");
  const run = mine.find(isHeld) ?? mine.find((r) => r.handedOff);
  if (!run) return { kind: "none" };
  if (run.handedOff) return { kind: "elsewhere", run };
  if (run.stage !== "needs-human") return { kind: "working", run };
  return run.askingChatId ? { kind: "asked", run, chatId: run.askingChatId } : { kind: "waiting", run };
}

/** A slash command (`/review`, `/model …`): for the agent, never an answer on the issue. */
export const isSlashCommand = (text: string) => /^\/\S/.test(text.trimStart());

/**
 * Where a message typed in a chat goes. `intent` is what the composer offered: "answer" (Answer wish, shown
 * while the wish waits) or "chat" (Send, or Send to chat only). An answer the wish no longer waits for is an
 * error, never quietly a chat message: the user must not think it was posted when it was not.
 */
export function routeMessage(
  f: Pick<Feature, "id" | "wish" | "archived"> | undefined,
  runs: WishRun[],
  text: string,
  intent: "answer" | "chat",
): { to: "chat" } | { to: "wish"; key: string } | { to: "error"; error: string } {
  if (intent === "chat" || isSlashCommand(text)) return { to: "chat" };
  const mode = wishModeOf(f, runs);
  switch (mode.kind) {
    case "waiting":
      return { to: "wish", key: mode.run.key };
    case "working":
      return { to: "error", error: `Already answered: ${mode.run.key} is being worked (${mode.run.stage}). Send it to the chat only, if it is for the agent.` };
    case "elsewhere":
      return { to: "error", error: heldElsewhere(mode.run) };
    case "asked":
      return { to: "error", error: "This wish waits on a chat's own question: answer it in that chat, and it carries on where it was." };
    default:
      return { to: "error", error: "This wish is not waiting for you here. Send it to the chat only." };
  }
}

/** Why a wish handed off is not answered here, in words. */
export const heldElsewhere = (r: WishRun) =>
  r.handedOff?.to
    ? `This wish is held by another Superconductor (${r.handedOff.to}). Answer there or on GitHub.`
    : r.handedOff?.released
      ? "This wish was let go from here: another Superconductor may take it. Answer on GitHub."
      : "This wish is no longer held here. Answer on GitHub.";

/**
 * The answer as it goes on the issue: the text, and the files attached in the chat (the issue cannot have
 * them). A file under the feature's .context/attachments/ is named by that path, which the wish's chats
 * (working in the feature folder) can open; any other by its name.
 */
export function wishAnswerText(text: string, attached: string[]): string {
  const names = attached.map((p) => {
    const parts = p.split(/[\\/]/);
    const at = parts.lastIndexOf("attachments");
    return at > 0 && parts[at - 1] === ".context" ? parts.slice(at - 1).join("/") : (parts.pop() ?? p);
  });
  return [text.trim(), names.length ? `(attached in the chat: ${names.join(", ")})` : ""].filter(Boolean).join("\n\n");
}

/** The note on the chat's copy of an answer. */
export const POSTED_NOTE = "(posted on the issue)";

/** The messages Superconductor itself sends a wish's chats (as the user): never the user's reply. */
const FROM_SUPERCONDUCTOR = /^(Triage a wish for unsupervised work|Give your verdict with|You are working on wish #|Verify the work on wish|Verification passed\.|The verification found problems|Open a (draft )?pull request for each)/;

/**
 * The user's most recent reply among a chat's user messages (oldest first), for "Send my last reply to the
 * issue": Superconductor's own prompts are skipped, and one already posted ends the search (nothing to send).
 */
export function lastReply(userTexts: string[]): string | undefined {
  for (const t of [...userTexts].reverse()) {
    const text = t.trim();
    if (!text || FROM_SUPERCONDUCTOR.test(text)) continue;
    if (text.endsWith(POSTED_NOTE)) return undefined;
    return text;
  }
  return undefined;
}
