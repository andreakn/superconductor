// Revisions: a feature's PRs revised by their repos' agents without the user asking, for the repos
// that allow it (RepoEntry.autoCopilot / autoCi), at most `revisions` rounds each:
// - Copilot left review comments nobody has answered: the repo's chat answers them (the
//   /copilot-review skill: fix what is right, reply on each thread), and once it has pushed,
//   Copilot is asked to review again; until no comment is left unanswered, or the rounds run out.
// - CI fails on a commit not handed over yet: the repo's chat is asked to fix it.
// - Others' review comments nobody has answered (only for features on autopilot, core/autopilot.ts):
//   the repo's chat answers them like Copilot's, each thread handed over once.
// Never while the repo's chat works or waits for the user, never twice for the same review or
// commit, and never on a PR a person signed off for its latest commit (shared/github.ts SIGN_OFF). This module only decides; core/index carries the steps out and keeps the state.
import { type PrDetails, type PrThread, signedOff } from "../../shared/github.ts";
import { copilotPending, DEFAULT_REVISIONS, type Feature, type FeatureOverview, type RevisionState } from "../../shared/types.ts";

export type RevisionStep =
  | { kind: "copilot"; repo: string; pr: number; comments: PrThread[] }
  | { kind: "askCopilot"; repo: string; pr: number }
  | { kind: "ci"; repo: string; pr: number; checks: { name: string; url?: string }[] }
  | { kind: "reviews"; repo: string; pr: number; comments: PrThread[] }
  | { kind: "usedUp"; repo: string; what: "copilot" | "ci" | "reviews"; rounds: number };

/** Copilot's comments that nobody has answered (on lines still in the PR). */
export const unansweredCopilot = (pr: PrDetails) => pr.threads.filter((t) => /copilot/i.test(t.author) && t.replies === 0 && !t.outdated);
/** Anyone else's review comments that nobody has answered (on lines still in the PR). */
export const unansweredOthers = (pr: PrDetails) => pr.threads.filter((t) => !/copilot/i.test(t.author) && t.replies === 0 && !t.outdated);

/**
 * What to do now, and each repo's state after it: at most one step per repo (CI first: a broken
 * build makes the rest moot), none for a repo whose chat is busy.
 */
export function revisionSteps(
  f: Feature,
  ov: FeatureOverview,
  allowed: (repo: string) => { copilot: boolean; ci: boolean; reviews?: boolean },
  busy: (repo: string) => boolean,
): { steps: RevisionStep[]; state: Record<string, RevisionState> } {
  const max = f.revisions ?? DEFAULT_REVISIONS;
  const steps: RevisionStep[] = [];
  const state: Record<string, RevisionState> = { ...(f.revision ?? {}) };
  if (max <= 0 || f.archived) return { steps, state };
  for (const r of ov.repos) {
    const pr = r.pr;
    const may = allowed(r.name);
    if (!pr || (pr.state !== "OPEN" && pr.state !== "DRAFT") || (!may.copilot && !may.ci && !may.reviews) || busy(r.name)) continue;
    // A person signed off its latest commit: a revision's push would ask them again, so that is the user's call.
    if (signedOff(pr).length) continue;
    const st: RevisionState = state[r.name] ? { ...state[r.name] } : { copilot: 0, ci: 0 };
    const usedUp = (what: "copilot" | "ci" | "reviews", rounds: number) => {
      if (!st.usedUp?.includes(what)) {
        steps.push({ kind: "usedUp", repo: r.name, what, rounds });
        st.usedUp = [...(st.usedUp ?? []), what];
      }
    };
    let acted = false;

    // CI failing on a commit not handed over yet.
    if (may.ci && pr.checks.state === "failing" && pr.headOid && pr.headOid !== st.ciHead) {
      if (st.ci >= max) usedUp("ci", st.ci);
      else {
        steps.push({ kind: "ci", repo: r.name, pr: pr.number, checks: pr.checks.failed });
        st.ci++;
        st.usedUp = st.usedUp?.filter((w) => w !== "ci");
        acted = true;
      }
      st.ciHead = pr.headOid;
    }

    if (may.copilot && !acted) {
      // The chat answered Copilot's last comments and pushed: ask Copilot to look again.
      if (st.askAgainFrom && pr.headOid && pr.headOid !== st.askAgainFrom && !copilotPending(pr) && !pr.copilot?.current) {
        steps.push({ kind: "askCopilot", repo: r.name, pr: pr.number });
        st.askAgainFrom = undefined;
        acted = true;
      } else {
        // A Copilot review (not handled yet) with comments nobody has answered.
        const open = unansweredCopilot(pr);
        if (open.length && pr.copilot && pr.copilot.at !== st.copilotReview && !copilotPending(pr)) {
          if (st.copilot >= max) usedUp("copilot", st.copilot);
          else {
            steps.push({ kind: "copilot", repo: r.name, pr: pr.number, comments: open });
            st.copilot++;
            st.usedUp = st.usedUp?.filter((w) => w !== "copilot");
            if (pr.headOid) st.askAgainFrom = pr.headOid;
          }
          st.copilotReview = pr.copilot.at;
          acted = true;
        }
      }
    }

    // Others' comments not handed over yet (each thread once).
    if (may.reviews && !acted) {
      const fresh = unansweredOthers(pr).filter((t) => !st.reviewed?.includes(t.url));
      if (fresh.length) {
        if ((st.reviews ?? 0) >= max) usedUp("reviews", st.reviews ?? 0);
        else {
          steps.push({ kind: "reviews", repo: r.name, pr: pr.number, comments: fresh });
          st.reviews = (st.reviews ?? 0) + 1;
          st.reviewed = [...(st.reviewed ?? []), ...fresh.map((t) => t.url)];
          st.usedUp = st.usedUp?.filter((w) => w !== "reviews");
        }
      }
    }
    state[r.name] = st;
  }
  return { steps, state };
}

/**
 * The state for a fresh start (✈ Autopilot or 🥊 Fight switched on): every repo gets its full
 * `revisions` rounds again. What a run-out round never handed over (the failing CI's commit, the
 * Copilot review) is forgotten too, so it is handed over now; what was handed over stays marked.
 */
export function freshRevisions(state: Record<string, RevisionState>): Record<string, RevisionState> {
  const out: Record<string, RevisionState> = {};
  for (const [repo, st] of Object.entries(state)) {
    const { usedUp, ciHead, copilotReview, ...rest } = st;
    out[repo] = {
      ...rest,
      copilot: 0,
      ci: 0,
      ...(rest.reviews !== undefined ? { reviews: 0 } : {}),
      ...(ciHead && !usedUp?.includes("ci") ? { ciHead } : {}),
      ...(copilotReview && !usedUp?.includes("copilot") ? { copilotReview } : {}),
    };
  }
  return out;
}

/** For an agent without the /copilot-review skill (and for others' comments, `who`): the same work, spelled out. */
export function copilotCommentsMessage(pr: number, comments: PrThread[], who = "Copilot"): string {
  return [
    `${who} reviewed PR #${pr} and left ${comments.length === 1 ? "a comment" : `${comments.length} comments`} nobody has answered yet:`,
    ...comments.map((c) => `- ${c.path}${c.line ? `:${c.line}` : ""}: ${c.body.split("\n")[0].slice(0, 200)} (${c.url})`),
    "",
    "For each: decide whether it is right. Fix what is (and only that), then commit and push.",
    "Make all the fixes, then push once: every push starts CI again (and, in some repos, a new review by Copilot).",
    `Then reply on each comment's thread, saying what you changed or why you did not (\`gh api repos/{owner}/{repo}/pulls/${pr}/comments/<comment id>/replies -f body=...\`). Leave Copilot's threads open (Superconductor resolves them once answered); resolve a person's thread only when your change does what they asked, and always with a reply.`,
  ].join("\n");
}
