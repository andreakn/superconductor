// A workspace's branch and PR status, and the GitHub actions Superconductor runs
// itself, through the git and gh command lines (gh owns the GitHub login).
import { actionsRunOf, type BranchStatus, type Check, type CheckState, type GitHubStatus, isMachine, latestRuns, logTail, type MergeMethod, type MergeOutcome, type PullRequest, type ReviewerEntity, type SyncWay } from "../../shared/github.ts";
import { git, gitLong, LONG_RUN_TIMEOUT_MS, run } from "./run.ts";

export type Runner = (file: string, args: string[], cwd: string) => Promise<string>;

const PR_FIELDS = "number,url,title,state,isDraft,mergeable,reviewDecision,baseRefName,statusCheckRollup";

export class GitHub {
  private run: Runner;
  private ghChecked?: Promise<string | null>;
  /** When each worktree last fetched origin (worktrees of one repo share the refs, so this is per path, approximately). */
  private fetchedAt = new Map<string, number>();

  constructor(runner: Runner = (f, a, cwd) => run(f, a, cwd)) {
    this.run = runner;
  }

  async status(wsPath: string, branch: string, baseRef: string): Promise<GitHubStatus> {
    const branchStatus = await this.branchStatus(wsPath, baseRef);
    const reason = await this.unavailable(wsPath);
    if (reason) return { available: false, reason, branch: branchStatus };
    return { available: true, branch: branchStatus, pr: await this.pr(wsPath, branchStatus.head ?? branch) };
  }

  async branchStatus(wsPath: string, baseRef: string, fetch = true): Promise<BranchStatus> {
    if (fetch) await this.fetchSometimes(wsPath);
    const out = await git(wsPath, "status", "--porcelain=v2", "--branch");
    const lines = out.split("\n");
    const upstream = lines.find((l) => l.startsWith("# branch.upstream "))?.slice(18);
    const head = lines.find((l) => l.startsWith("# branch.head "))?.slice(14);
    const ab = /# branch\.ab \+(\d+) -(\d+)/.exec(out);
    const uncommitted = lines.filter((l) => l && !l.startsWith("#")).length;
    const count = (range: string) =>
      git(wsPath, "rev-list", "--count", range)
        .then(Number)
        .catch(() => 0);
    return {
      ...(head && head !== "(detached)" ? { head } : {}),
      uncommitted,
      upstream,
      ahead: ab ? Number(ab[1]) : await count(`${baseRef}..HEAD`),
      behind: ab ? Number(ab[2]) : 0,
      behindBase: await count(`HEAD..${baseRef}`),
      aheadBase: await count(`${baseRef}..HEAD`),
    };
  }

  /** The newest PR whose head is this branch (by the name it was pushed under), or null. */
  async pr(wsPath: string, branch: string): Promise<PullRequest | null> {
    const head = await pushedName(wsPath, branch);
    const out = await this.run("gh", ["pr", "list", "--head", head, "--state", "all", "--limit", "1", "--json", PR_FIELDS], wsPath);
    const list = JSON.parse(out) as RawPr[];
    return list[0] ? normalizePr(list[0]) : null;
  }

  /**
   * Fetches origin at most every 2 minutes, so "behind" counts are current.
   * Never prompts (no terminal to answer in) and gives up after 20 s; a
   * failed fetch just leaves the counts as they were.
   */
  private async fetchSometimes(wsPath: string, force = false): Promise<void> {
    if (!force && Date.now() - (this.fetchedAt.get(wsPath) ?? 0) < 120_000) return;
    this.fetchedAt.set(wsPath, Date.now());
    const fetch = run("git", ["fetch", "--quiet", "origin"], wsPath, undefined, LONG_RUN_TIMEOUT_MS).catch(() => "");
    await Promise.race([fetch, new Promise((r) => setTimeout(r, 20_000))]);
  }

  /** Pulls the branch's upstream: fast-forward when it can, else a merge. */
  async pull(wsPath: string): Promise<MergeOutcome> {
    await this.fetchSometimes(wsPath, true);
    try {
      await git(wsPath, "merge", "--ff-only", "@{u}");
      return { conflicts: [] };
    } catch {
      return this.mergeRef(wsPath, "@{u}");
    }
  }

  /**
   * Catches the branch up with its base (origin/main): a fast-forward, a rebase onto it, or a merge of it.
   * Uncommitted changes are stashed and put back. On conflicts nothing changes: the rebase or merge is
   * aborted and the files are named. A rebase of a pushed branch is pushed with --force-with-lease
   * (only when `forcePush`: the window asks first), so its upstream does not diverge.
   */
  async syncBase(wsPath: string, baseRef: string, how: SyncWay, forcePush = false): Promise<MergeOutcome> {
    await this.fetchSometimes(wsPath, true);
    if (how === "ff") {
      await git(wsPath, "merge", "--ff-only", "--autostash", baseRef);
      return { conflicts: [] };
    }
    if (how === "merge") return this.mergeRef(wsPath, baseRef);
    try {
      await gitLong(wsPath, "rebase", "--autostash", baseRef);
    } catch (e) {
      const conflicts = (await git(wsPath, "diff", "--name-only", "--diff-filter=U").catch(() => "")).split("\n").filter(Boolean);
      await git(wsPath, "rebase", "--abort").catch(() => "");
      if (!conflicts.length) throw e;
      return { conflicts };
    }
    if (forcePush) await gitLong(wsPath, "push", "--force-with-lease");
    return { conflicts: [] };
  }

  private async mergeRef(wsPath: string, ref: string): Promise<MergeOutcome> {
    try {
      await git(wsPath, "merge", "--no-edit", "--autostash", ref);
      return { conflicts: [] };
    } catch (e) {
      const conflicts = (await git(wsPath, "diff", "--name-only", "--diff-filter=U").catch(() => "")).split("\n").filter(Boolean);
      if (!conflicts.length) throw e; // e.g. uncommitted changes in the way: git's own message says so
      await git(wsPath, "merge", "--abort");
      return { conflicts };
    }
  }

  /** Pushes to the branch's name on origin: its own, or the one it was first pushed under. */
  async push(wsPath: string, branch: string): Promise<void> {
    const remote = await pushedName(wsPath, branch);
    await gitLong(wsPath, "push", "-u", "origin", remote === branch ? branch : `${branch}:${remote}`);
  }

  /** Merges on GitHub. The branch is kept: the worktree still has it checked out. */
  async merge(wsPath: string, pr: number, method: MergeMethod): Promise<void> {
    await this.run("gh", ["pr", "merge", String(pr), `--${method}`], wsPath);
    this.fetchedAt.delete(wsPath); // the base just moved
  }

  /** Marks a draft PR ready for review. */
  async markReady(wsPath: string, pr: number): Promise<void> {
    await this.run("gh", ["pr", "ready", String(pr)], wsPath);
  }

  /** Resolves a review thread (by its node id), as a reviewer would once it is settled. */
  async resolveThread(wsPath: string, threadId: string): Promise<void> {
    await this.run("gh", ["api", "graphql", "-f", "query=mutation($id: ID!) { resolveReviewThread(input: { threadId: $id }) { thread { isResolved } } }", "-f", `id=${threadId}`], wsPath);
  }

  /** Closes a PR without merging (its branch is left to the caller), with a comment if given. */
  async closePr(wsPath: string, pr: number, comment?: string): Promise<void> {
    await this.run("gh", ["pr", "close", String(pr), ...(comment ? ["--comment", comment] : [])], wsPath);
  }

  /**
   * What it takes to open the same PR again on another branch (title, body, base, draft state,
   * labels, assignees), and the first human reviewer: a requested person or team, or the author of
   * a submitted review, Copilot and bots left out (`isMachine`). null: no human reviews it.
   */
  async prForMove(wsPath: string, pr: number): Promise<PrForMove> {
    const out = await this.run("gh", ["pr", "view", String(pr), "--json", "number,url,title,body,baseRefName,isDraft,labels,assignees,reviewRequests,reviews"], wsPath);
    const p = JSON.parse(out) as Raw;
    const requested = (p.reviewRequests ?? []).flatMap((r: Raw): string[] => {
      if (r.__typename === "Team" || (!r.login && (r.slug || r.name))) return [`team ${r.slug ?? r.name}`];
      if (r.__typename === "Bot" || !r.login || isMachine(r.login)) return [];
      return [r.login];
    });
    const reviewed = (p.reviews ?? [])
      .map((r: Raw) => r.author ?? {})
      .filter((a: Raw) => a.login && !isMachine(a.login, Boolean(a.is_bot)))
      .map((a: Raw) => String(a.login));
    return {
      number: p.number ?? pr,
      url: p.url ?? "",
      title: p.title ?? "",
      body: p.body ?? "",
      base: p.baseRefName ?? "",
      draft: Boolean(p.isDraft),
      labels: (p.labels ?? []).map((l: Raw) => l.name).filter(Boolean),
      assignees: (p.assignees ?? []).map((a: Raw) => a.login).filter(Boolean),
      humanReviewer: requested[0] ?? reviewed[0] ?? null,
    };
  }

  /** Opens a PR from a pushed branch; its number and URL. */
  async createPr(wsPath: string, pr: NewPr): Promise<{ number: number; url: string }> {
    const args = ["pr", "create", "--head", pr.head, "--base", pr.base, "--title", pr.title, "--body", pr.body];
    if (pr.draft) args.push("--draft");
    for (const l of pr.labels ?? []) args.push("--label", l);
    for (const a of pr.assignees ?? []) args.push("--assignee", a);
    const out = await this.run("gh", args, wsPath);
    const url = out.trim().split("\n").reverse().find((l) => /\/pull\/\d+/.test(l))?.trim() ?? "";
    const n = Number(/\/pull\/(\d+)/.exec(url)?.[1]);
    if (!n) throw new Error(`gh pr create did not say which PR it opened: ${out.trim().slice(0, 200)}`);
    return { number: n, url };
  }

  /** Deletes a branch on origin. */
  async deleteRemoteBranch(wsPath: string, name: string): Promise<void> {
    await gitLong(wsPath, "push", "origin", "--delete", name);
  }

  /**
   * Where to approve a release's deploy: the workflow run waiting for approval
   * that the release's tag started, else the repo's Actions list of waiting
   * runs (another service's waiting run is not this release's).
   */
  async approvalUrl(wsPath: string, slug: string, tags: string[]): Promise<string> {
    const list = `https://github.com/${slug}/actions?query=${encodeURIComponent("is:waiting")}`;
    try {
      const out = await this.run("gh", ["run", "list", "--status", "waiting", "--limit", "30", "--json", "url,headBranch,createdAt"], wsPath);
      const runs = JSON.parse(out) as { url: string; headBranch: string; createdAt: string }[];
      const mine = runs.filter((r) => tags.includes(r.headBranch));
      return mine[0]?.url ?? list;
    } catch {
      return list;
    }
  }

  /** Asks Copilot to review the PR (again, if it already has: it then reviews what is new). */
  async requestCopilotReview(wsPath: string, pr: number): Promise<void> {
    await this.run("gh", ["pr", "edit", String(pr), "--add-reviewer", "@copilot"], wsPath);
  }

  /**
   * GitHub's suggested reviewers for the PR (from CODEOWNERS and who wrote the
   * lines it changes), and who is asked already. Copilot and bots left out.
   */
  async suggestedReviewers(wsPath: string, slug: string, pr: number): Promise<{ suggested: ReviewerEntity[]; requested: ReviewerEntity[] }> {
    const [owner, name] = slug.split("/");
    const query = `query($owner: String!, $name: String!, $n: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $n) {
      author { login }
      suggestedReviewers { reviewer { login name } }
      reviewRequests(first: 30) { nodes { requestedReviewer { __typename ... on User { login name } ... on Team { slug name } } } } } } }`;
    const out = await this.run("gh", ["api", "graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `n=${pr}`], wsPath);
    const p = (JSON.parse(out) as Raw).data?.repository?.pullRequest ?? {};
    const requested: ReviewerEntity[] = (p.reviewRequests?.nodes ?? []).flatMap((n: Raw): ReviewerEntity[] => {
      const r = n.requestedReviewer ?? {};
      if (r.__typename === "Team" && r.slug) return [{ kind: "team", slug: r.slug, ...(r.name ? { name: r.name } : {}) }];
      if (r.__typename === "User" && r.login && !isMachine(r.login)) return [{ kind: "user", login: r.login, ...(r.name ? { name: r.name } : {}) }];
      return [];
    });
    const suggested: ReviewerEntity[] = (p.suggestedReviewers ?? [])
      .map((s: Raw) => s.reviewer)
      .filter((r: Raw) => r?.login && !isMachine(r.login) && r.login !== p.author?.login)
      .map((r: Raw): ReviewerEntity => ({ kind: "user", login: r.login, ...(r.name ? { name: r.name } : {}) }));
    return { suggested, requested };
  }

  /**
   * People who can be asked to review in this repo (its assignable users), and,
   * when an organization owns it, its teams. Teams need the gh token to read the
   * organization (read:org); without it the search finds people only.
   */
  async searchReviewers(wsPath: string, slug: string, text: string): Promise<ReviewerEntity[]> {
    const [owner, name] = slug.split("/");
    const users = `query($owner: String!, $name: String!, $q: String!) { repository(owner: $owner, name: $name) {
      owner { __typename } assignableUsers(first: 10, query: $q) { nodes { login name } } } }`;
    const repo = (JSON.parse(await this.run("gh", ["api", "graphql", "-f", `query=${users}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-f", `q=${text}`], wsPath)) as Raw).data?.repository ?? {};
    const people: ReviewerEntity[] = (repo.assignableUsers?.nodes ?? [])
      .filter((u: Raw) => u?.login && !isMachine(u.login))
      .map((u: Raw): ReviewerEntity => ({ kind: "user", login: u.login, ...(u.name ? { name: u.name } : {}) }));
    if (repo.owner?.__typename !== "Organization") return people;
    const teams = `query($owner: String!, $q: String!) { organization(login: $owner) { teams(first: 10, query: $q) { nodes { slug name } } } }`;
    try {
      const org = (JSON.parse(await this.run("gh", ["api", "graphql", "-f", `query=${teams}`, "-f", `owner=${owner}`, "-f", `q=${text}`], wsPath)) as Raw).data?.organization;
      return [...people, ...(org?.teams?.nodes ?? []).filter((t: Raw) => t?.slug).map((t: Raw): ReviewerEntity => ({ kind: "team", slug: t.slug, ...(t.name ? { name: t.name } : {}) }))];
    } catch {
      return people;
    }
  }

  /** Asks these people and teams (of the repo's organization `org`) to review the PR. */
  async requestReviewers(wsPath: string, pr: number, org: string, who: ReviewerEntity[]): Promise<void> {
    await this.run("gh", reviewerArgs(pr, org, who), wsPath);
  }

  /** A PR's title, state and description by its repo ("owner/name"), for the liner notes. */
  async prText(slug: string, pr: number, cwd: string): Promise<{ title: string; state: string; body: string }> {
    const out = await this.run("gh", ["pr", "view", String(pr), "--repo", slug, "--json", "title,state,body"], cwd);
    const p = JSON.parse(out) as { title?: string; state?: string; body?: string };
    return { title: p.title ?? "", state: p.state ?? "", body: p.body ?? "" };
  }

  /**
   * The end of a failing check's failed log (logTail), for Fix this: only a GitHub Actions check has one gh can read;
   * undefined for any other check, or when gh cannot read it (the run is gone, no access).
   */
  async failedCheckLog(slug: string, url: string | undefined, cwd: string): Promise<string | undefined> {
    const at = actionsRunOf(url);
    if (!at) return undefined;
    const args = at.job ? ["run", "view", "--job", at.job, "--log-failed", "-R", slug] : ["run", "view", at.run, "--log-failed", "-R", slug];
    try {
      return logTail(await this.run("gh", args, cwd)) || undefined;
    } catch {
      return undefined;
    }
  }

  /** An issue's description (a wish's), for the liner notes. */
  async issueBody(slug: string, n: number, cwd: string): Promise<string> {
    const out = await this.run("gh", ["issue", "view", String(n), "--repo", slug, "--json", "body"], cwd);
    return (JSON.parse(out) as { body?: string }).body ?? "";
  }

  async renameBranch(wsPath: string, from: string, to: string): Promise<void> {
    await git(wsPath, "check-ref-format", "--branch", to);
    await git(wsPath, "branch", "-m", from, to);
  }

  /** Why the GitHub part is off for this repo, or null when it is on. */
  private async unavailable(wsPath: string): Promise<string | null> {
    const url = await git(wsPath, "remote", "get-url", "origin").catch(() => "");
    if (!/github\.com[:/]/.test(url)) return "This repository's origin is not on GitHub.";
    this.ghChecked ??= this.run("gh", ["auth", "status"], wsPath).then(
      () => null,
      (e: Error) =>
        /ENOENT|not found|not recognized/i.test(e.message)
          ? "Install the GitHub CLI (gh) to see and create PRs."
          : "Log in to the GitHub CLI: run `gh auth login`.",
    );
    const reason = await this.ghChecked;
    if (reason) this.ghChecked = undefined; // check again next time
    return reason;
  }
}

type Raw = Record<string, any>;

/** A PR as `prForMove` reads it. */
export type PrForMove = { number: number; url: string; title: string; body: string; base: string; draft: boolean; labels: string[]; assignees: string[]; humanReviewer: string | null };
/** A PR for `createPr`. */
export type NewPr = { head: string; base: string; title: string; body: string; draft?: boolean; labels?: string[]; assignees?: string[] };

/** gh's arguments to ask people and teams to review a PR: one --add-reviewer list, teams as "org/slug". */
export function reviewerArgs(pr: number, org: string, who: ReviewerEntity[]): string[] {
  const names = who.map((e) => (e.kind === "user" ? e.login : `${org}/${e.slug}`));
  if (!names.length) throw new Error("Pick someone to ask.");
  return ["pr", "edit", String(pr), "--add-reviewer", names.join(",")];
}

type RawCheck = {
  __typename?: string;
  name?: string;
  context?: string;
  status?: string;
  conclusion?: string;
  state?: string;
  detailsUrl?: string;
  targetUrl?: string;
  workflowName?: string;
  startedAt?: string;
};
type RawPr = Omit<PullRequest, "checks"> & { statusCheckRollup?: RawCheck[] };

export function normalizePr(raw: RawPr): PullRequest {
  const { statusCheckRollup, ...pr } = raw;
  const runs = latestRuns(statusCheckRollup ?? [], (c) => normalizeCheck(c).name, (c) => c.startedAt);
  return { ...pr, checks: runs.map(normalizeCheck) };
}

function normalizeCheck(c: RawCheck): Check {
  const name = c.name ? (c.workflowName ? `${c.workflowName} / ${c.name}` : c.name) : (c.context ?? "check");
  return { name, state: checkState(c), url: c.detailsUrl || c.targetUrl || undefined };
}

function checkState(c: RawCheck): CheckState {
  if (c.__typename === "StatusContext" || (c.state && !c.status)) {
    return c.state === "SUCCESS" ? "success" : c.state === "PENDING" || c.state === "EXPECTED" ? "pending" : "failure";
  }
  if (c.status !== "COMPLETED") return "pending";
  switch (c.conclusion) {
    case "SUCCESS":
      return "success";
    case "SKIPPED":
    case "NEUTRAL":
    case "CANCELLED": // superseded or given up on: nothing for a chat to fix (prdetails.ts: stalled)
      return "skipped";
    default:
      return "failure"; // FAILURE, TIMED_OUT, ACTION_REQUIRED, STARTUP_FAILURE, STALE
  }
}

/**
 * The branch's name on origin, which is what a PR's head is: a branch can be
 * pushed under another name (git push origin superconductor/x:ABC-1_Thing, so the
 * remote name carries a Jira key), and then its upstream says so. The local
 * name when it tracks nothing on origin.
 */
export async function pushedName(wsPath: string, branch: string): Promise<string> {
  const upstream = await git(wsPath, "rev-parse", "--abbrev-ref", `${branch}@{upstream}`).catch(() => "");
  return remoteBranch(upstream) ?? branch;
}

/** "origin/ABC-1_Thing" -> "ABC-1_Thing"; null for another remote or none. */
export const remoteBranch = (upstream: string | undefined) => (upstream?.startsWith("origin/") ? upstream.slice("origin/".length) || null : null);
