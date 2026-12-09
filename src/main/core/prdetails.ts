// Everything about a feature's pull requests in one GitHub GraphQL call (via
// `gh api graphql`): per repo the newest PR on its branch, with review threads,
// reviews, checks, merge state and size. Cached 60 s; refresh bypasses it.
import { type CopilotReview, copilotVerdict, humanReview, latestRuns, type MergeMethod, type PrDetails, type PrThread, SIGN_OFF } from "../../shared/github.ts";
import { git, run } from "./run.ts";

export type Runner = (file: string, args: string[], cwd?: string) => Promise<string>;
export type PrQuery = { repo: string; slug: string; branch: string };

const FAILED = ["FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "STALE"];
const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];
/** A check run no runner has started yet. */
const QUEUED = ["QUEUED", "REQUESTED", "PENDING", "WAITING"];
/** How long a check may sit queued before it counts as stalled (no runner for its label, say). */
export const STALLED_MS = 30 * 60_000;

/**
 * Stalled: cancelled (superseded, or given up on), or queued with no runner for longer than STALLED_MS.
 * Nothing a chat can fix, and nothing to wait for: such a check is neither failing nor pending, as long as
 * another check passed. A required one still blocks the merge: GitHub then says BLOCKED.
 */
function stalled(c: { result: string; at?: string; run: boolean }, now: number): boolean {
  if (c.result === "CANCELLED") return true;
  const at = c.at ? Date.parse(c.at) : NaN;
  return c.run && QUEUED.includes(c.result) && !Number.isNaN(at) && now - at > STALLED_MS;
}

/** "owner/name" from a GitHub remote URL, or null. */
export function githubSlug(url: string): string | null {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

const slugs = new Map<string, Promise<string | null>>();
/** The GitHub slug of a checkout's origin (cached per checkout). */
export function slugOf(checkout: string): Promise<string | null> {
  let p = slugs.get(checkout);
  if (!p) {
    p = git(checkout, "remote", "get-url", "origin").then(githubSlug, () => null);
    slugs.set(checkout, p);
  }
  return p;
}

const FIELDS = `number title url state isDraft reviewDecision mergeable mergeStateStatus additions deletions changedFiles
  headRefName headRefOid baseRefName updatedAt author { login } mergeCommit { oid }
  reviewThreads(first: 100) { nodes { id isResolved isOutdated path line comments(first: 1) { totalCount nodes { author { login } body url } } } }
  latestReviews(first: 30) { nodes { state author { __typename login } body submittedAt commit { oid } } }
  reviewRequests(first: 20) { nodes { requestedReviewer { __typename ... on User { login } ... on Bot { login } ... on Team { name slug } } } }
  commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { nodes {
    __typename
    ... on CheckRun { name conclusion status detailsUrl startedAt checkSuite { workflowRun { workflow { name } } } }
    ... on StatusContext { context state targetUrl createdAt } } } } } } }`;

export function buildQuery(qs: PrQuery[]): string {
  const parts = qs.map((q, i) => {
    const [owner, name] = q.slug.split("/");
    return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
      squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed
      pullRequests(headRefName: ${JSON.stringify(q.branch)}, first: 1, states: [OPEN, MERGED, CLOSED], orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ${FIELDS} } } }`;
  });
  return `query {\n${parts.join("\n")}\n}`;
}

type Raw = Record<string, any>;

/** The merge methods the repo's settings allow, in the order squash, merge commit, rebase. */
function allowedMergeMethods(r: Raw): MergeMethod[] {
  const out: MergeMethod[] = [];
  if (r.squashMergeAllowed) out.push("squash");
  if (r.mergeCommitAllowed) out.push("merge");
  if (r.rebaseMergeAllowed) out.push("rebase");
  return out;
}

export function shape(repo: string, pr: Raw, repository?: Raw, now = Date.now()): PrDetails {
  const threads: PrThread[] = (pr.reviewThreads?.nodes ?? [])
    .filter((t: Raw) => !t.isResolved)
    .map((t: Raw) => {
      const c = t.comments?.nodes?.[0] ?? {};
      return { ...(t.id ? { id: String(t.id) } : {}), path: t.path, line: t.line ?? null, outdated: Boolean(t.isOutdated), author: c.author?.login ?? "", body: String(c.body ?? "").slice(0, 500), url: c.url ?? pr.url, replies: Math.max(0, (t.comments?.totalCount ?? 1) - 1) };
    });
  const contexts: Raw[] = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes ?? [];
  const allRuns = contexts.map((c) =>
    c.__typename === "CheckRun"
      ? { name: c.checkSuite?.workflowRun?.workflow?.name ? `${c.checkSuite.workflowRun.workflow.name} / ${c.name}` : c.name, url: c.detailsUrl ?? undefined, result: String(c.conclusion || c.status || ""), at: c.startedAt as string | undefined, run: true }
      : { name: c.context, url: c.targetUrl ?? undefined, result: String(c.state ?? ""), at: c.createdAt as string | undefined, run: false },
  );
  // A check run again (a PR title fixed, a job re-run): only its latest run counts.
  const checks = latestRuns(allRuns, (c) => c.name, (c) => c.at);
  const failed = checks.filter((c) => FAILED.includes(c.result));
  const stuck = checks.filter((c) => !FAILED.includes(c.result) && stalled(c, now));
  const passed = checks.filter((c) => PASSED.includes(c.result));
  // Only stalled checks and nothing passed: nothing proves the PR builds, so they are still waited for.
  const ignored = passed.length ? stuck : [];
  const pending = checks.filter((c) => !FAILED.includes(c.result) && !PASSED.includes(c.result) && !ignored.includes(c));
  const reviews = (pr.latestReviews?.nodes ?? []).map((r: Raw) => ({ state: r.state as string, author: r.author?.login as string }));
  // Copilot's latest review: its verdict heading, and whether it saw the latest commit.
  const byCopilot = (pr.latestReviews?.nodes ?? []).filter((r: Raw) => /copilot/i.test(r.author?.login ?? "")).at(-1);
  const copilot: CopilotReview | undefined = byCopilot
    ? { ...copilotVerdict(String(byCopilot.body ?? "")), at: byCopilot.submittedAt ?? "", current: !pr.headRefOid || byCopilot.commit?.oid === pr.headRefOid }
    : undefined;
  const human = humanReview(
    (pr.latestReviews?.nodes ?? []).map((r: Raw) => ({ login: r.author?.login ?? "", state: r.state, bot: r.author?.__typename === "Bot", commit: r.commit?.oid })),
    (pr.reviewRequests?.nodes ?? []).map((n: Raw) => ({ login: n.requestedReviewer?.login ?? n.requestedReviewer?.name ?? "", bot: n.requestedReviewer?.__typename === "Bot", team: n.requestedReviewer?.__typename === "Team" || (!n.requestedReviewer?.login && !!n.requestedReviewer?.name) })),
    pr.headRefOid,
  );
  return {
    repo,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.isDraft && pr.state === "OPEN" ? "DRAFT" : pr.state,
    reviewDecision: pr.reviewDecision ?? null,
    mergeable: pr.mergeable,
    mergeState: pr.mergeStateStatus,
    additions: pr.additions ?? 0,
    deletions: pr.deletions ?? 0,
    changedFiles: pr.changedFiles ?? 0,
    head: pr.headRefName,
    base: pr.baseRefName,
    author: pr.author?.login ?? "",
    updatedAt: pr.updatedAt,
    threads,
    approvals: reviews.filter((r: { state: string }) => r.state === "APPROVED").map((r: { author: string }) => r.author),
    changesRequested: reviews.filter((r: { state: string }) => r.state === "CHANGES_REQUESTED").map((r: { author: string }) => r.author),
    // People and bots by login, teams by name ("Shop Developers").
    requested: (pr.reviewRequests?.nodes ?? []).map((n: Raw) => n.requestedReviewer?.login ?? n.requestedReviewer?.name).filter(Boolean),
    ...(pr.mergeCommit?.oid ? { mergeCommit: pr.mergeCommit.oid as string } : {}),
    ...(pr.headRefOid ? { headOid: pr.headRefOid as string } : {}),
    ...(copilot ? { copilot } : {}),
    human,
    ...(repository ? { mergeMethods: allowedMergeMethods(repository) } : {}),
    checks: {
      state: !checks.length ? "none" : failed.length ? "failing" : pending.length ? "pending" : "passing",
      total: checks.length,
      passed: passed.length,
      failed: failed.map(({ name, url }) => ({ name, url })),
      pending: pending.length,
      ...(ignored.length ? { stalled: ignored.map(({ name, url }) => ({ name, url })) } : {}),
      ...(passed.some((c) => SIGN_OFF.test(c.name)) ? { signedOff: passed.filter((c) => SIGN_OFF.test(c.name)).map((c) => c.name) } : {}),
      ...(pending.some((c) => SIGN_OFF.test(c.name)) ? { awaitingSignOff: pending.filter((c) => SIGN_OFF.test(c.name)).map((c) => c.name) } : {}),
    },
  };
}

export class PrDetailsCache {
  private run: Runner;
  private cache = new Map<string, { at: number; value: Promise<{ prs: Record<string, PrDetails | null>; error?: string }> }>();

  constructor(runner: Runner = (f, a, cwd) => run(f, a, cwd)) {
    this.run = runner;
  }

  /** Drops what is cached, after Superconductor changed a PR itself. */
  forget(): void {
    this.cache.clear();
  }

  /** PR per repo name (null = no PR on that branch). One GraphQL call; 60 s cache. */
  get(qs: PrQuery[], fresh = false): Promise<{ prs: Record<string, PrDetails | null>; error?: string }> {
    const key = qs.map((q) => `${q.repo}=${q.slug}#${q.branch}`).join(",");
    const hit = this.cache.get(key);
    if (hit && !fresh && Date.now() - hit.at < 60_000) return hit.value;
    const value = this.fetch(qs);
    this.cache.set(key, { at: Date.now(), value });
    value.catch(() => this.cache.delete(key));
    return value;
  }

  private async fetch(qs: PrQuery[]): Promise<{ prs: Record<string, PrDetails | null>; error?: string }> {
    if (!qs.length) return { prs: {} };
    let body: Raw;
    try {
      body = JSON.parse(await this.run("gh", ["api", "graphql", "-f", `query=${buildQuery(qs)}`]));
    } catch (e) {
      // gh exits non-zero when some repositories fail but still prints data
      const out = String((e as { stderr?: string }).stderr ?? (e as Error).message);
      return { prs: {}, error: out.split("\n")[0].slice(0, 300) };
    }
    const prs: Record<string, PrDetails | null> = {};
    qs.forEach((q, i) => {
      const repository = body.data?.[`r${i}`];
      const pr = repository?.pullRequests?.nodes?.[0];
      prs[q.repo] = pr ? shape(q.repo, pr, repository) : null;
    });
    return { prs, error: body.errors?.[0]?.message };
  }
}
