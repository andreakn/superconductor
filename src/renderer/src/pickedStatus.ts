// The status the user just picked for a Jira issue, for its chip (JiraSetStatus.tsx useMovedIssues).
import type { JiraMove, JiraStatus } from "../../shared/types.ts";

/** `until`: after this the overview is right, whatever it says (well past the lag of Jira's search). */
export type Picked = { to: JiraMove; until: number };
export const PICK_SHOWN_MS = 60_000;

/**
 * The picks still to show instead of the overview's status: until the overview has the picked one, or the time is up.
 * Any other status there may be an old one, also one the chip never showed (Superconductor had moved the issue in between).
 */
export function stillPicked(picks: Record<string, Picked>, issues: readonly (JiraStatus | { key: string } | undefined)[], now: number): Record<string, Picked> {
  const left = Object.entries(picks).filter(([key, p]) => now < p.until && !issues.some((j) => j?.key === key && "status" in j && j.status === p.to.status));
  return left.length === Object.keys(picks).length ? picks : Object.fromEntries(left);
}
