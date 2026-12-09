// Superconductor's own update, as every window shows it: the desktop's "New version" button, the same button
// while a peer on the radio is shown, and the phone page.
import type { UpdateInfo, UpdateRun } from "./types.ts";

/**
 * How many commits an update brings. Commits the checkout already has that the running app does not (pulled
 * or committed since it started) always count; upstream's count only when the checkout can fast-forward to it
 * (no uncommitted changes, no local commits). 0: no "New version" button.
 */
export function updateCount(info: UpdateInfo): number {
  return info.newer.length + (info.dirty || info.ahead > 0 ? 0 : info.behind);
}

/** Why upstream's commits do not count, when there are some: the checkout must be updated by hand. */
export function updateBlocked(info: UpdateInfo): string | undefined {
  if (info.behind === 0) return undefined;
  if (info.dirty) return `Upstream has ${info.behind} new commit${info.behind === 1 ? "" : "s"}, but the checkout has uncommitted changes: update it by hand.`;
  if (info.ahead > 0) return `Upstream has ${info.behind} new commit${info.behind === 1 ? "" : "s"}, but the checkout has local commits: update it by hand.`;
  return undefined;
}

/**
 * The sidebar's quiet line when upstream has commits but the checkout must be updated by hand (updateBlocked) and
 * nothing else makes an update: no button, the reason as its tooltip. Undefined: the usual hint, or none.
 */
export function updateBlockedHint(info: UpdateInfo): { label: string; reason: string } | undefined {
  const reason = updateBlocked(info);
  if (!reason || updateCount(info) > 0) return undefined;
  return { label: `⬆ ${info.behind} new upstream commit${info.behind === 1 ? "" : "s"} · update by hand`, reason };
}

/**
 * What this window's "New version" button offers: restart now when no agent is working, restart when idle while
 * one is (running or queued), and the wait itself (with cancel) once that has started.
 */
export function updateHintMode(run: UpdateRun | null, working: number): "restart" | "whenIdle" | "waiting" {
  if (run?.state === "waiting") return "waiting";
  return working > 0 ? "whenIdle" : "restart";
}
