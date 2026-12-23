// Following the work with a Jira issue's status, in an orchestra with manual Jira status (its Jira has no workflow that
// follows GitHub): which of the moves Jira offers takes the issue towards where the work is. Statuses are named by
// people, so an issue is placed by its status category and, within "in progress", by whether its name says review.
// Only forward, never out of a status somebody else picked in Jira.
import type { JiraMove, JiraStage, JiraStatus } from "../../shared/types.ts";

/** How far along: to do 0, in progress 1, in review 2, done 3. */
export const STAGE_RANK: Record<JiraStage, number> = { active: 1, review: 2, done: 3 };

const REVIEW = /review|pull request|\bPR\b|gjennomgang/i;
const WORKING = /progress|doing|develop|implement|under arbeid|pågår/i;
const FINISHED = /done|complete|resolved|merged|closed|ferdig/i;
/** Ends of work that was not done: never picked. */
const DROPPED = /won'?t|cancel|reject|declin|obsolete|abandon|duplicate|invalid/i;
/** In progress by category, but not where work that just started goes. */
const PARKED = /block|hold|wait|paus|impediment|test|\bqa\b|verif|accept|deploy|release/i;

type Placed = Pick<JiraStatus, "status" | "category">;

export const rankOf = (s: Placed): number => (s.category === "done" ? 3 : REVIEW.test(s.status) ? 2 : s.category === "indeterminate" ? 1 : 0);

/**
 * Whether Superconductor may move an issue on from where it is: not started, plainly in progress or in review, or
 * where Superconductor (or the user, who gave it back) left it (`last`). Any other status, "In Test" say, was picked
 * by someone in Jira, and stays.
 */
export const mayMoveFrom = (s: Placed, last?: string): boolean => s.category === "new" || s.status === last || REVIEW.test(s.status) || (WORKING.test(s.status) && !PARKED.test(s.status));

/** The move that takes an issue furthest towards `target`, forward only and never past it; undefined: Jira offers none. */
export function pickForward(moves: JiraMove[], from: Placed, target: number): JiraMove | undefined {
  const fits = moves.filter((m) => {
    const r = rankOf(m);
    if (r <= rankOf(from) || r > target) return false;
    return r === 3 ? !DROPPED.test(m.status) && !DROPPED.test(m.name) : r === 1 ? !PARKED.test(m.status) : true;
  });
  const best = Math.max(...fits.map(rankOf));
  const there = fits.filter((m) => rankOf(m) === best);
  return there.find((m) => (best === 3 ? FINISHED : best === 1 ? WORKING : REVIEW).test(m.status)) ?? there[0];
}
