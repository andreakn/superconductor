// Adding a wish doesn't block: the Add-a-wish dialog closes at once and the issue is created in the
// background. What happens when gh answers: a short notice (and the Wishlist reloads, and a Todo item
// it came from is checked off), or the dialog opens again with what was entered and the error.
// A failure that comes back while the dialog is open for another wish waits until that one closes.
import type { Result, WishAgents } from "./types.ts";

/** Everything the dialog holds, so a failed wish reopens as it was submitted. */
export type WishForm = {
  repo: string;
  /** The orchestra shown: undefined = all, "" = repos in none. */
  line?: string;
  title: string;
  body: string;
  agents?: WishAgents;
  needs?: string[];
  /** Who works it: "me" (claimed for this instance at once), "others" (labelled sc:not-by:<this instance>). */
  by?: "me" | "others";
};

/** A failed wish, to reopen: its form, the error, and the Todo item it came from (if any). */
export type FailedWish<From> = { form: WishForm; error: string; from: From | null };

/** What to do once createWish has answered (or thrown). */
export type WishAfter<From> =
  | { kind: "added"; notice: string; reload: true; url: string; number: number; from: From | null }
  | { kind: "failed"; failed: FailedWish<From> };

/** `label`: the repo as the window names it (default: its name). */
export function afterWish<From>(
  form: WishForm,
  from: From | null,
  outcome: Result<{ number: number; url: string }> | { thrown: unknown },
  label = form.repo,
): WishAfter<From> {
  if ("thrown" in outcome) {
    const t = outcome.thrown;
    return { kind: "failed", failed: { form, error: t instanceof Error ? t.message : String(t), from } };
  }
  if (!outcome.ok) return { kind: "failed", failed: { form, error: outcome.error, from } };
  const { number, url } = outcome.value;
  return { kind: "added", notice: `Added wish #${number} to ${label}`, reload: true, url, number, from };
}

/** A failure came back: reopen it now if no dialog is open, else queue it behind the open one. */
export function wishFailed<From>(open: boolean, queue: readonly FailedWish<From>[], failed: FailedWish<From>): { reopen: FailedWish<From> | null; queue: FailedWish<From>[] } {
  return open ? { reopen: null, queue: [...queue, failed] } : { reopen: failed, queue: [...queue] };
}

/** The dialog closed (cancelled or submitted): the first queued failure opens next. */
export function wishClosed<From>(queue: readonly FailedWish<From>[]): { reopen: FailedWish<From> | null; queue: FailedWish<From>[] } {
  const [first, ...rest] = queue;
  return { reopen: first ?? null, queue: rest };
}
