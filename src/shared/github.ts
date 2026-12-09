// GitHub state of a workspace, and the messages that hand PR work to Claude.

export type CheckState = "pending" | "success" | "failure" | "skipped";
export type Check = { name: string; state: CheckState; url?: string };

export type PullRequest = {
  number: number;
  url: string;
  title: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: boolean;
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
  reviewDecision: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | "";
  baseRefName: string;
  checks: Check[];
};

export type BranchStatus = {
  /** The branch checked out now (an agent or you may have switched it); absent when detached. */
  head?: string;
  /** Changed or untracked files not committed yet. */
  uncommitted: number;
  /** The upstream branch, once pushed. */
  upstream?: string;
  /** Commits not pushed yet (all of them if there is no upstream). */
  ahead: number;
  /** Commits on the upstream not pulled. */
  behind: number;
  /** Commits on this branch that its base does not have (what a PR would bring). */
  aheadBase?: number;
  /** Commits on the base ref the branch does not have. */
  behindBase: number;
};

export type GitHubStatus =
  | { available: false; reason: string; branch: BranchStatus }
  | { available: true; branch: BranchStatus; pr: PullRequest | null };

export type MergeMethod = "squash" | "merge" | "rebase";

/** The method to merge with: the one last used if the repo allows it, else the first the repo allows (squash when unknown). */
export function pickMergeMethod(preferred: MergeMethod | null, allowed: MergeMethod[] | undefined): MergeMethod {
  if (!allowed?.length) return preferred ?? "squash";
  return preferred && allowed.includes(preferred) ? preferred : allowed[0];
}

/** A feature's repo as the feature-level PR buttons see it (from the overview). */
export type FeatureRepoPr = {
  name: string;
  /** null: on GitHub, no PR on the branch; undefined: not on GitHub (or not known yet). */
  pr: Pick<PrDetails, "number" | "state" | "mergeState" | "mergeable" | "mergeMethods"> | null | undefined;
  local?: { uncommitted: number; aheadBase: number };
};

const hasWork = (r: FeatureRepoPr) => Boolean(r.local && (r.local.uncommitted > 0 || r.local.aheadBase > 0));

/**
 * A repo with nothing to put in a PR: its local state is known, it has no work, and no live or merged PR
 * (a context-only repo, say). The feature-level "Create PRs" ignores it; a repo not loaded yet still counts.
 */
const idle = (r: FeatureRepoPr) => Boolean(r.local) && !hasWork(r) && (r.pr == null || r.pr.state === "CLOSED");

/**
 * The repos a feature-level "Create PRs" covers, when every repo of the feature can create one (work, and no
 * open PR); else null. Repos with nothing to put in a PR are ignored.
 */
export function allCanCreatePr(repos: FeatureRepoPr[]): string[] | null {
  const rest = repos.filter((r) => !idle(r));
  const can = (r: FeatureRepoPr) => hasWork(r) && (r.pr === null || r.pr?.state === "CLOSED");
  return rest.length > 0 && rest.every(can) ? rest.map((r) => r.name) : null;
}

/**
 * The repos the feature header's "Create PRs" (and ✈ Autopilot) covers, on the desktop and the phone alike: every
 * repo, when each can create a PR; else those still without one, once each of them reported "ready" and has work.
 * Repos with nothing to put in a PR are ignored.
 */
export function prsToCreate(repos: (FeatureRepoPr & { reported?: string })[]): string[] | null {
  const all = allCanCreatePr(repos);
  if (all) return all;
  const noPrYet = repos.filter((r) => !idle(r) && (!r.pr || r.pr.state === "CLOSED"));
  const ready = (r: FeatureRepoPr & { reported?: string }) => r.reported === "ready" && hasWork(r) && (r.pr === null || r.pr?.state === "CLOSED");
  return noPrYet.length > 0 && noPrYet.every(ready) ? noPrYet.map((r) => r.name) : null;
}

/**
 * The repos a feature-level "Merge PRs" merges, when every repo still to merge has an open PR GitHub
 * would merge now (CLEAN: checks and reviews done, nothing conflicting); else null. Repos already merged,
 * or with nothing to do, do not count; one with work but no PR, or a PR not cleared, blocks it.
 */
export function allCanMerge(repos: FeatureRepoPr[]): string[] | null {
  const pending = repos.filter((r) => r.pr?.state === "OPEN" || r.pr?.state === "DRAFT" || (hasWork(r) && r.pr?.state !== "MERGED"));
  const cleared = (r: FeatureRepoPr) => r.pr?.state === "OPEN" && r.pr.mergeable !== "CONFLICTING" && (r.pr.mergeState === "CLEAN" || r.pr.mergeState === "HAS_HOOKS");
  return pending.length > 0 && pending.every(cleared) ? pending.map((r) => r.name) : null;
}

/** An unresolved review thread on a PR. */
/** An unresolved review thread: its first comment, and how many replies it has. `id`: the thread's node id (to resolve it). */
export type PrThread = { id?: string; path: string; line: number | null; outdated: boolean; author: string; body: string; url: string; replies: number };

/** Everything the overview shows about one PR. */
export type PrDetails = {
  repo: string;
  number: number;
  title: string;
  url: string;
  state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED";
  reviewDecision: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | null;
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
  /** GitHub's merge state: CLEAN, BLOCKED, BEHIND, DIRTY (conflicts), UNSTABLE, DRAFT… */
  mergeState: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  head: string;
  base: string;
  author: string;
  updatedAt: string;
  threads: PrThread[];
  approvals: string[];
  changesRequested: string[];
  requested: string[];
  /** `stalled`: cancelled, or queued for long with no runner; neither failing nor pending (prdetails.ts). */
  checks: { state: "none" | "passing" | "pending" | "failing"; total: number; passed: number; failed: { name: string; url?: string }[]; pending: number; stalled?: { name: string; url?: string }[]; signedOff?: string[]; awaitingSignOff?: string[] };
  /** The commit at the head of the PR's branch now. */
  headOid?: string;
  /** The commit a merged PR became on its base (a merge or squash commit). */
  mergeCommit?: string;
  /** The merge methods the repo allows (squash, merge commit, rebase); unknown when absent. */
  mergeMethods?: MergeMethod[];
  /** Copilot's latest review, if it has reviewed. */
  copilot?: CopilotReview;
  /** Where the people (not Copilot, not bots) stand on the PR. */
  human?: HumanReview;
};

/**
 * The human side of a PR's review, by the first that holds: someone asked for
 * changes, someone approved, someone only commented, someone is asked and has
 * not reviewed yet, nobody is asked. `current`: the review that decides it is on
 * the PR's latest commit (else newer commits are not reviewed by anyone yet).
 */
export type HumanReview = {
  state: "none" | "requested" | "approved" | "changes" | "commented";
  current: boolean;
  /** Who is asked and has not reviewed yet (people by login, teams by name). */
  requested: string[];
  /** The people (not teams) among them, by login: whom a nudge on Slack can reach. */
  people: string[];
  reviewers: { login: string; state: string; current: boolean }[];
};

/** A login that is Copilot or a bot, not a person. */
export const isMachine = (login: string, bot = false) => bot || /copilot/i.test(login) || /\[bot\]$/i.test(login);

/**
 * Where the people stand on a PR: each one's latest review (Copilot and bots
 * left out; drafts and dismissed reviews do not count), and the requests still
 * open. `headOid`: the PR's latest commit, to tell a review on an older one.
 */
export function humanReview(
  reviews: { login: string; state: string; bot?: boolean; commit?: string }[],
  requested: { login: string; bot?: boolean; team?: boolean }[],
  headOid?: string,
): HumanReview {
  const reviewers = reviews
    .filter((r) => r.login && !isMachine(r.login, r.bot) && ["APPROVED", "CHANGES_REQUESTED", "COMMENTED"].includes(r.state))
    .map((r) => ({ login: r.login, state: r.state, current: !headOid || !r.commit || r.commit === headOid }));
  const asked = requested.filter((r) => r.login && !isMachine(r.login, r.bot));
  const waiting = asked.map((r) => r.login);
  const people = asked.filter((r) => !r.team).map((r) => r.login);
  const by = (state: string) => reviewers.filter((r) => r.state === state);
  const decided = (state: HumanReview["state"], rs: typeof reviewers): HumanReview => ({ state, current: rs.some((r) => r.current), requested: waiting, people, reviewers });
  if (by("CHANGES_REQUESTED").length) return decided("changes", by("CHANGES_REQUESTED"));
  if (by("APPROVED").length) return decided("approved", by("APPROVED"));
  if (by("COMMENTED").length) return decided("commented", by("COMMENTED"));
  return { state: waiting.length ? "requested" : "none", current: true, requested: waiting, people, reviewers };
}

/** A person or a team that can be asked to review (a team by its slug, in the repo's own organization). */
export type ReviewerEntity = { kind: "user"; login: string; name?: string } | { kind: "team"; slug: string; name?: string };

export const reviewerKey = (e: ReviewerEntity) => `${e.kind}:${(e.kind === "user" ? e.login : e.slug).toLowerCase()}`;

/** The reviewers a repo last asked: `entry` first, no one twice, at most `max`. */
export function pushRecentReviewer(list: ReviewerEntity[], entry: ReviewerEntity, max = 3): ReviewerEntity[] {
  const key = reviewerKey(entry);
  return [entry, ...list.filter((e) => reviewerKey(e) !== key)].slice(0, max);
}

/**
 * Copilot's latest review of a PR. Copilot only comments (it never approves
 * in GitHub's sense), so its verdict is the heading of its review: 🟢
 * "Approval recommended", or something to look at. `current`: it reviewed
 * the PR's latest commit (else there are newer commits it has not seen).
 */
export type CopilotReview = { verdict: "approve" | "comments" | "changes" | "reviewed"; summary: string; at: string; current: boolean };

/** The verdict and its words from the heading of Copilot's review ("### 🟢 Approval recommended"). */
export function copilotVerdict(body: string): { verdict: CopilotReview["verdict"]; summary: string } {
  const heading = body.split("\n").find((l) => /^#{1,4}\s/.test(l.trim()))?.replace(/^#+\s*/, "").trim() ?? "";
  const summary = heading.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, "").trim() || "Reviewed";
  if (/🟢|✅/.test(heading) || /approv/i.test(summary)) return { verdict: "approve", summary };
  if (/🔴|❌/.test(heading) || /change|block/i.test(summary)) return { verdict: "changes", summary };
  if (/🟡|🟠|⚠/.test(heading) || /comment|issue|suggest/i.test(summary)) return { verdict: "comments", summary };
  return { verdict: "reviewed", summary };
}

/**
 * A check a person passes for one commit (a tester's verification in Jira, a QA sign-off): a push sets it back,
 * so the person has to do it again. Its name says so ("tester-verification/SHOP-1", "qa-approval").
 */
export const SIGN_OFF = /\b(tester[-_ ]?verification|manual[-_ ]?verification|qa[-_ ]?(approval|sign[-_ ]?off|verified))\b/i;

/** The sign-off checks a PR has passed on its latest commit, if any: pushing now would ask for them again. */
export const signedOff = (pr: PrDetails): string[] => pr.checks.signedOff ?? [];

/** Whether the only checks still pending are people's sign-offs (a tester's verification): CI itself is done. */
export const onlySignOffsPending = (pr: PrDetails): boolean => pr.checks.pending > 0 && (pr.checks.awaitingSignOff?.length ?? 0) >= pr.checks.pending;

/** Copilot's threads Superconductor resolves by itself: answered, or on code that has changed since. */
export const settledCopilotThreads = (pr: PrDetails): PrThread[] => pr.threads.filter((t) => t.id && /copilot/i.test(t.author) && (t.replies > 0 || t.outdated));

/** "origin/main" → "main" */
export function baseBranch(baseRef: string): string {
  return baseRef.replace(/^origin\//, "");
}

/**
 * The user's PR instructions, below the repo's own rules: a repo whose CI checks branch and title names
 * (or whose PR skill or template says otherwise) wins, since a PR that fails its checks gets nowhere.
 */
export function howIWantPrs(instructions?: string): string {
  return instructions?.trim()
    ? `How I want PRs written, where the repo's own rules do not say otherwise (its CI's naming checks, PR template, PR skill, AGENTS.md/CLAUDE.md win over this):\n${instructions.trim()}`
    : "";
}

/** Before the first push: a PR's head branch cannot be renamed, so a branch the repo's CI rejects costs a closed PR. */
export const NAMING_CHECK =
  "Before the first push, check the branch name and the PR title against the repo's naming check if it has one (a workflow in .github/workflows testing the branch or title against a pattern): a PR's branch cannot be renamed once it is open. If the repo wants a ticket key in them and none is linked yet, ask me which issue it is (and link it) before pushing.";

export function createPrMessage(
  repo: string,
  branch: string,
  baseRef: string,
  draft: boolean,
  jiraKey?: string,
  instructions?: string,
): string {
  return [
    `Open a ${draft ? "draft " : ""}pull request for the ${repo} repo of this feature (its worktree is the ${repo}/ folder; run git and gh there):`,
    "1. Commit the uncommitted changes in it that belong in the PR, in small logical commits with clear messages (leave out scratch files).",
    `2. ${NAMING_CHECK} Push with \`git push -u origin ${branch}\`.`,
    `3. Create it with \`gh pr create --base ${baseBranch(baseRef)}${draft ? " --draft" : ""}\`, with a clear title and a description of what changed and why. Follow the repo's conventions (CLAUDE.md, PR templates, commit style).`,
    jiraKey
      ? `The PR belongs to Jira issue ${jiraKey} (the branch name carries the key, which is what links it); mention ${jiraKey} in the description.`
      : "",
    howIWantPrs(instructions),
    "Reply with the PR's URL.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * A repo started from a tag whose PR went into a support branch (`target`, e.g. hotfix/v1.0): the PR
 * that merges that branch into the default one. On conflicts, a merge branch is PR'd instead, so the
 * support branch is never rewritten.
 */
export function mergeBackMessage(repo: string, target: string, defaultBranch: string, instructions?: string): string {
  const merge = `merge/${target}-into-${defaultBranch}`;
  return [
    `The ${repo} repo's work went into ${target} (started from a tag). Merge ${target} into ${defaultBranch} with a pull request (the worktree is the ${repo}/ folder; run git and gh there):`,
    "1. `git fetch origin`.",
    `2. If \`git merge-base --is-ancestor origin/${target} origin/${defaultBranch}\` succeeds, ${target} is already in ${defaultBranch}: say so and stop.`,
    `3. Else, if there is no open PR from ${target} into ${defaultBranch} yet, create it with \`gh pr create --base ${defaultBranch} --head ${target} --title "Merge ${target} into ${defaultBranch}"\`, with a description of what ${target} brings.`,
    `4. If that PR conflicts: branch \`${merge}\` from origin/${target}, merge origin/${defaultBranch} into it, resolve the conflicts carefully, run the tests, push it, and open the PR from \`${merge}\` into ${defaultBranch} instead (close the conflicting one, saying why).`,
    `Never delete ${target} and never force-push it.`,
    howIWantPrs(instructions),
    "Reply with the PR's URL.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** One message for the feature's chat: a PR for each of these repos, the same way as for one. */
export function createPrsMessage(
  repos: { repo: string; branch: string; baseRef: string; jiraKey?: string }[],
  draft: boolean,
  instructions?: string,
): string {
  return [
    `Open a ${draft ? "draft " : ""}pull request for each of these repos of the feature (each worktree is the repo's folder; run git and gh there):`,
    ...repos.map((r) => `- ${r.repo}: branch ${r.branch}, base ${baseBranch(r.baseRef)}${r.jiraKey ? `, Jira ${r.jiraKey}` : ""}`),
    "For each:",
    "1. Commit the uncommitted changes that belong in the PR, in small logical commits with clear messages (leave out scratch files).",
    `2. ${NAMING_CHECK} Push with \`git push -u origin <branch>\`.`,
    `3. Create it with \`gh pr create --base <base>${draft ? " --draft" : ""}\`, with a clear title and a description of what changed and why. Follow that repo's conventions (CLAUDE.md, PR templates, commit style).`,
    "Where a Jira key is given, the PR belongs to that issue (the branch name carries the key, which is what links it); mention it in the description.",
    "Where the PRs depend on each other, say so in their descriptions (and in which order they should be merged).",
    howIWantPrs(instructions),
    "Reply with each PR's URL.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Failing CI on one PR or several: what failed, and how to go about it. */
export function fixCiMessage(failing: { repo: string; pr: number; checks: { name: string; url?: string }[] }[]): string {
  const one = failing.length === 1;
  return [
    one
      ? `CI fails on PR #${failing[0].pr} of the ${failing[0].repo} repo (the ${failing[0].repo}/ folder):`
      : "CI fails on these PRs of the feature (each repo's worktree is its folder):",
    ...failing.flatMap((f) => [
      ...(one ? [] : [`${f.repo}, PR #${f.pr}:`]),
      ...f.checks.map((c) => `${one ? "" : "  "}- ${c.name}${c.url ? ` (${c.url})` : ""}`),
    ]),
    "",
    `${one ? "Find out why" : "For each, find out why"}: \`gh pr checks\`, then \`gh run view <run-id> --log-failed\` in that repo's folder.`,
    "If the change broke it: fix it, run the same thing locally where you can (tests, build, lint), then commit and push.",
    "If it has nothing to do with the change (a flaky test, the runner, an outage): say so, and re-run the failed jobs with `gh run rerun <run-id> --failed` instead of changing code.",
    "Tell me what it was and what you did.",
  ].join("\n");
}

/** A local merge (pull, or the base into the branch): the files that conflicted, if it was aborted. */
export type MergeOutcome = { conflicts: string[] };

/** How a branch catches up with its base: fast-forward (no commits of its own), rebase onto it, or merge it in. */
export type SyncWay = "ff" | "rebase" | "merge";

/**
 * The ways a branch behind its base can catch up, the recommended one first, or null when it is not
 * behind. No commits of its own: a fast-forward is all there is. Not pushed yet: rebase (a straight
 * history, nothing anyone has seen is rewritten). Pushed: merge (rebasing would rewrite what is on
 * GitHub, so it is offered with a force push).
 */
export function syncWays(b: { aheadBase?: number; behindBase: number; upstream?: string }): { ways: SyncWay[]; why: string } | null {
  if (b.behindBase <= 0) return null;
  if (!b.aheadBase) return { ways: ["ff"], why: "It has no commits of its own: fast-forward it to the base." };
  if (!b.upstream) return { ways: ["rebase", "merge"], why: "It is not pushed yet: rebasing puts its commits on top of the base, with no merge commit." };
  return { ways: ["merge", "rebase"], why: "It is pushed: merging the base in changes nothing on GitHub; rebasing rewrites its commits and needs a force push." };
}

export function mergeConflictsMessage(repo: string, from: string, files: string[], how: "merge" | "rebase" = "merge"): string {
  return how === "rebase"
    ? [
        `Rebasing the ${repo} repo's branch (the ${repo}/ folder) onto ${from} conflicts in:`,
        ...files.map((f) => `- ${f}`),
        "",
        `Fetch, rebase this branch onto ${from}, resolve the conflicts carefully commit by commit, run the tests. If the branch was pushed, push with --force-with-lease.`,
      ].join("\n")
    : [
        `Merging ${from} into the ${repo} repo's branch (the ${repo}/ folder) conflicts in:`,
        ...files.map((f) => `- ${f}`),
        "",
        `Fetch, merge ${from} into this branch, resolve the conflicts carefully, run the tests, then commit (and push if the branch is pushed).`,
      ].join("\n");
}

export function resolveConflictsMessage(repo: string, pr: PullRequest): string {
  return `PR #${pr.number} of the ${repo} repo (the ${repo}/ folder) has merge conflicts with ${pr.baseRefName}. Fetch, merge origin/${pr.baseRefName} into this branch (rebase only if this repo clearly prefers it), resolve the conflicts carefully, run the tests, then commit and push.`;
}

export function checksSummary(checks: Check[]): { failed: number; pending: number; passed: number } {
  return {
    failed: checks.filter((c) => c.state === "failure").length,
    pending: checks.filter((c) => c.state === "pending").length,
    passed: checks.filter((c) => c.state === "success").length,
  };
}

/**
 * Only each check's latest run: a check run again on the same commit (a PR
 * title fixed, a job re-run) leaves its earlier run in GitHub's list, and an
 * old failure there is not a failure any more. Runs of the same name are
 * told apart by when they started (else their order in the list).
 */
export function latestRuns<T>(runs: T[], nameOf: (r: T) => string, startedOf: (r: T) => string | undefined): T[] {
  const best = new Map<string, { run: T; at: string; i: number }>();
  runs.forEach((run, i) => {
    const name = nameOf(run);
    const at = startedOf(run) ?? "";
    const prev = best.get(name);
    if (!prev || at > prev.at || (at === prev.at && i > prev.i)) best.set(name, { run, at, i });
  });
  return [...best.values()].sort((a, b) => a.i - b.i).map((x) => x.run);
}
