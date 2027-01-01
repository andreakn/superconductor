// Everything paused (core/pause.ts): every agent stopped where it was, and nothing started by the app itself, until all
// of it is resumed or a feature at a time. DOM-free.

/** What the window and the deck know of it. */
export type PauseStatus = {
  on: boolean;
  /** Since when (ISO). */
  since?: string;
  /** The features that carry on meanwhile: resumed one by one. */
  going: string[];
  /** What waits in each of the others: turns cut short, and messages not delivered. */
  held: Record<string, { cut: number; queued: number }>;
};
export const NOT_PAUSED: PauseStatus = { on: false, going: [], held: {} };

/** What a chat that was cut short is sent when it may go on. */
export const PAUSE_RESUME_TEXT =
  "The user paused you to save usage, and now lets you go on. Carry on where you left off and finish what you were doing. Subagents and background commands you had started were stopped: start those again that you still need.";

/** What waits in a feature, in words. */
export function heldText(h: { cut: number; queued: number }): string {
  const parts = [h.cut ? `${h.cut} chat${h.cut === 1 ? "" : "s"} stopped mid-work` : "", h.queued ? `${h.queued} message${h.queued === 1 ? "" : "s"} waiting` : ""].filter(Boolean);
  return parts.join(", ");
}
