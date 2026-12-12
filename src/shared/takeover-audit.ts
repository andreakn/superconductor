// When an instance takes a wish over, the issue's record may be ahead of what exists (a stage label of
// "implementing" with no branch anywhere, "pr" with no PR). The audit compares the two and says the latest
// stage the evidence supports. Pure: the gathering (gh, git) is in core/wishes.ts.
import type { WishStage } from "./types.ts";

export type PrState = "none" | "open" | "merged" | "closed";

export type AuditInput = {
  /** The stage the issue's sc:* label says. */
  stage: WishStage;
  /** Whether a "Superconductor's plan" comment is on the issue. */
  hasPlanComment: boolean;
  /** Whether the wish's branch exists locally or on origin. */
  hasBranch: boolean;
  /** The PR linked to the issue. */
  prState: PrState;
  /** Whether a feature or worktree for the wish exists on this machine. */
  localFeature: boolean;
};

export type AuditResult = {
  /** The stage the new run starts at. */
  resumeStage: WishStage;
  /** The issue's stage when it was ahead of the evidence (none: it was not). */
  rolledBackFrom?: WishStage;
  summary: string;
};

const RANK: Partial<Record<WishStage, number>> = { new: 0, triaging: 1, planned: 2, implementing: 3, verifying: 4, pr: 5, merged: 6 };

/** The stage the evidence backs: a merged PR, an open one, a branch, a plan, else triage. */
export function backedStage({ hasPlanComment, hasBranch, prState }: Pick<AuditInput, "hasPlanComment" | "hasBranch" | "prState">): WishStage {
  if (prState === "merged") return "merged";
  if (prState === "open") return "pr";
  if (hasBranch) return "implementing";
  return hasPlanComment ? "planned" : "triaging";
}

export function auditTakeover(a: AuditInput): AuditResult {
  const backed = backedStage(a);
  const issueRank = RANK[a.stage] ?? 0;
  const backedRank = RANK[backed] ?? 0;
  // Stages that claim progress (implementing and on) are held to the evidence: ahead of it, they are rolled back.
  // Labels that claim none (new, triaging, planned, needs-human) start from what is backed, so a plan is reused.
  const claimsProgress = issueRank >= (RANK.implementing ?? 3);
  const ahead = claimsProgress && issueRank > backedRank;
  const resumeStage: WishStage = backed === "merged" ? "merged" : claimsProgress ? (ahead ? backed : a.stage) : backed;
  const found = [
    a.hasPlanComment ? "a plan comment" : "no plan comment",
    a.hasBranch ? "a branch" : "no branch (locally or on origin)",
    a.prState === "none" ? "no PR" : `a ${a.prState} PR`,
    a.localFeature ? "a feature here" : "no feature here",
  ].join(", ");
  const rolledBackFrom = ahead ? a.stage : undefined;
  const summary = rolledBackFrom
    ? `Audit on takeover: the issue said "${rolledBackFrom}", but there is ${found}. Rolled back to "${resumeStage}"${resumeStage === "triaging" ? "" : "; the plan and answers on the issue are reused"}.`
    : `Audit on takeover: the issue says "${a.stage}" and what exists agrees (${found}). Resuming at "${resumeStage}"${a.hasPlanComment && resumeStage !== "triaging" ? "; the plan on the issue is reused" : ""}.`;
  return { resumeStage, ...(rolledBackFrom ? { rolledBackFrom } : {}), summary };
}
