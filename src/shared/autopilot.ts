// Whether a feature may go on autopilot (core/autopilot.ts): every repo in it must allow it, each by
// its own setting, else by its orchestra's. And how far along a feature is, as autopilot and its ✈️ menu see it.
import type { FeatureRepoPr, PrDetails } from "./github.ts";
import type { AutopilotState, AutoStep, RepoEntry } from "./types.ts";

export function autopilotAllowed(
  repos: { name: string }[],
  entries: Pick<RepoEntry, "name" | "autopilot">[],
  lines: Record<string, { autopilot?: boolean }> | undefined,
  line: string | undefined,
): boolean {
  const orchestra = Boolean(line && lines?.[line]?.autopilot);
  return repos.length > 0 && repos.every((r) => entries.find((e) => e.name === r.name)?.autopilot ?? orchestra);
}

/**
 * Whether to offer 🥊 Fight beside a PR's Copilot icon: the PR is open (or a draft), Copilot has something to
 * say on it (unanswered comments, or a verdict short of 🟢 on its latest commit), and the feature is neither on
 * autopilot nor fighting already. Allowed in every repo, whatever its autopilot setting.
 */
export function fightOffered(pr: Pick<PrDetails, "state" | "threads" | "copilot">, feature: { autopilot?: AutopilotState; archived?: boolean }): boolean {
  if (feature.autopilot || feature.archived) return false;
  if (pr.state !== "OPEN" && pr.state !== "DRAFT") return false;
  const unanswered = pr.threads.some((t) => /copilot/i.test(t.author) && t.replies === 0 && !t.outdated);
  return unanswered || Boolean(pr.copilot?.current && pr.copilot.verdict !== "approve");
}

/**
 * Where autopilot would take a feature on from, when it is not on and Create PRs is not offered (that start asks
 * for the PRs right away): "prs", every repo with work has its PR open (it sees them through to merge); "work",
 * the work is going on (it asks for the PRs once every chat is done, then sees them through). null: nothing left
 * for it (all merged, or no work and no chat at it).
 */
export function autopilotStage(repos: FeatureRepoPr[], working: boolean): "prs" | "work" | null {
  if (repos.some((r) => r.pr === undefined && hasWork(r))) return null; // not on GitHub (or not known yet)
  const open = repos.filter(prOpen);
  const missing = repos.filter((r) => hasWork(r) && !prOpen(r) && r.pr?.state !== "MERGED");
  if (missing.length || (working && !open.length && !repos.some((r) => r.pr?.state === "MERGED"))) return "work";
  return open.length ? "prs" : null;
}

/**
 * The steps of the ✈️ / 🧞 menu a feature is past, from its PRs (shared/github.ts FeatureRepoPr): turning them
 * on or off no longer changes anything. Create PR once every repo with work has its PR; conflicts, CI,
 * feedback and merging once every PR is merged (and nothing new waits for one); Coda once it ran; Archive once archived.
 */
export function autoStepsPassed(repos: FeatureRepoPr[], f: { coda?: unknown; archived?: boolean }): AutoStep[] {
  const passed: AutoStep[] = [];
  const unopened = repos.some((r) => hasWork(r) && (r.pr === null || r.pr?.state === "CLOSED"));
  const created = !unopened && repos.some((r) => prOpen(r) || r.pr?.state === "MERGED");
  if (created) passed.push("createPr");
  if (created && !repos.some(prOpen)) passed.push("conflicts", "ci", "feedback", "merge");
  if (f.coda) passed.push("coda");
  if (f.archived) passed.push("archive");
  return passed;
}

const hasWork = (r: FeatureRepoPr) => Boolean(r.local && (r.local.uncommitted > 0 || r.local.aheadBase > 0));
const prOpen = (r: FeatureRepoPr) => r.pr?.state === "OPEN" || r.pr?.state === "DRAFT";
