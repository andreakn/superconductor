// Everything about a feature's pull requests in one GitHub GraphQL call (via
// `gh api graphql`): per repo the newest PR on its branch, with review threads,
// reviews, checks, merge state and size. Cached 60 s; refresh bypasses it.
import { createHash } from "node:crypto";
import { type CopilotReview, copilotVerdict, humanReview, isCopilotLogin, latestRuns, type MergeMethod, type PrDetails, type PrNote, type PrThread, SIGN_OFF, type Trust } from "../../shared/github.ts";
import { git, run } from "./run.ts";
import { sameLogin } from "./trust.ts";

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
  baseRef { branchProtectionRule { requiresLinearHistory } rules(first: 50) { nodes { type parameters { ... on PullRequestParameters { allowedMergeMethods } } } } }
  reviewThreads(first: 100) { nodes { id isResolved isOutdated path line diffSide originalLine comments(first: 1) { totalCount nodes { author { __typename login } editor { login } body url } } } }
  latestReviews(first: 30) { nodes { state url author { __typename login } editor { login } body submittedAt commit { oid } } }
  comments(last: 30) { nodes { author { __typename login } editor { login } body url createdAt } }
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

/**
 * The merge methods the PR may be merged with: the repo's settings (squash, merge commit, rebase, in that order) narrowed
 * by the rules of the base branch, which GitHub's UI honours and `gh pr merge` does not: linear history (a branch
 * protection or a ruleset) forbids merge commits, and a ruleset's pull request rule may name the methods it allows.
 * Rules that leave nothing at all fall back to the settings: GitHub then says no itself.
 */
export function allowedMergeMethods(r: Raw, baseRef?: Raw | null): MergeMethod[] {
  const settings: MergeMethod[] = [];
  if (r.squashMergeAllowed) settings.push("squash");
  if (r.mergeCommitAllowed) settings.push("merge");
  if (r.rebaseMergeAllowed) settings.push("rebase");
  const rules: Raw[] = baseRef?.rules?.nodes ?? [];
  let allowed = settings;
  if (baseRef?.branchProtectionRule?.requiresLinearHistory || rules.some((x) => x.type === "REQUIRED_LINEAR_HISTORY")) allowed = allowed.filter((m) => m !== "merge");
  for (const x of rules) {
    const named: unknown = x.type === "PULL_REQUEST" ? x.parameters?.allowedMergeMethods : undefined;
    if (Array.isArray(named)) allowed = allowed.filter((m) => named.map((n) => String(n).toLowerCase()).includes(m));
  }
  return allowed.length ? allowed : settings;
}

/** The first 16 hex digits of the sha-256 of a comment's whole text: what a blessing is for (an edited comment is blessed anew). */
export const textHash = (body: string): string => createHash("sha256").update(body).digest("hex").slice(0, 16);

/** Whether a GraphQL author is Copilot's account: a bot of its name (the name alone only where GitHub did not say what kind of account it is). */
const copilotAuthor = (a: Raw | null | undefined): boolean => Boolean(a?.login) && isCopilotLogin(String(a!.login), a!.__typename === undefined ? undefined : a!.__typename === "Bot");

/** How much of a comment is kept to be shown (and read, blessed, sent); the hash covers all of it. */
const OTHERS_BODY = 4000;

/**
 * Whose a piece of text is (shared/github.ts Trust): Copilot's (a bot of its name), the trusted login's (`me`), or someone
 * else's. Whoever wrote it, text last edited by anyone but its author or the trusted login is someone else's: write access
 * is enough to edit another person's comment. `me` unknown: only Copilot's is trusted.
 */
export function trustOfText(me: string | undefined, author: Raw | null | undefined, editor: Raw | null | undefined): { trust: Trust; bot?: boolean; editedBy?: string } {
  const login = String(author?.login ?? "");
  const bot = author?.__typename === undefined ? undefined : author.__typename === "Bot";
  const edited = editor?.login ? String(editor.login) : undefined;
  const editedBy = edited && !sameLogin(edited, login) && !sameLogin(edited, me) ? edited : undefined;
  if (editedBy) return { trust: "other", bot, editedBy };
  if (login && copilotAuthor(author)) return { trust: "copilot", bot };
  if (login && sameLogin(login, me) && (!edited || sameLogin(edited, me))) return { trust: "me", bot };
  return { trust: "other", bot };
}

/**
 * The clip of a comment kept, whoever wrote it: someone else's is what the user blesses, and any thread may be sent to a
 * chat from the Changes view, quoted as kept.
 */
const clip = (body: string): string => body.slice(0, OTHERS_BODY);

/**
 * `me`: the trusted login (gh's own), absent when gh could not say. Review threads, review bodies and comments of anyone
 * else are marked `other` (core/blessings.ts and `applyBlessings` decide whether the user blessed them).
 */
export function shape(repo: string, pr: Raw, repository?: Raw, now = Date.now(), me?: string): PrDetails {
  const threads: PrThread[] = (pr.reviewThreads?.nodes ?? [])
    .filter((t: Raw) => !t.isResolved)
    .map((t: Raw) => {
      const c = t.comments?.nodes?.[0] ?? {};
      const full = String(c.body ?? "");
      const who = trustOfText(me, c.author, c.editor);
      return {
        ...(t.id ? { id: String(t.id) } : {}),
        path: t.path,
        line: t.line ?? null,
        ...(t.diffSide === "LEFT" ? { side: "old" as const } : t.diffSide === "RIGHT" ? { side: "new" as const } : {}),
        ...(typeof t.originalLine === "number" ? { originalLine: t.originalLine } : {}),
        outdated: Boolean(t.isOutdated),
        author: c.author?.login ?? "",
        body: clip(full),
        ...(full.length > OTHERS_BODY ? { clipped: true } : {}),
        url: c.url ?? pr.url,
        replies: Math.max(0, (t.comments?.totalCount ?? 1) - 1),
        ...(who.bot !== undefined ? { bot: who.bot } : {}),
        trust: who.trust,
        hash: textHash(full),
        ...(who.editedBy ? { editedBy: who.editedBy } : {}),
      };
    });
  // Review bodies and comments of anyone but Copilot and the trusted login: offered to be blessed (never handed over before).
  const notes: PrNote[] = [
    ...(pr.latestReviews?.nodes ?? []).map((r: Raw) => ({ kind: "review" as const, node: r, state: String(r.state ?? ""), at: r.submittedAt as string | undefined })),
    ...(pr.comments?.nodes ?? []).map((c: Raw) => ({ kind: "comment" as const, node: c, state: undefined, at: c.createdAt as string | undefined })),
  ].flatMap(({ kind, node, state, at }) => {
    const full = String(node.body ?? "");
    if (!full.trim() || !node.url) return [];
    const who = trustOfText(me, node.author, node.editor);
    if (who.trust !== "other") return [];
    return [{ kind, url: String(node.url), author: node.author?.login ?? "", body: clip(full), ...(at ? { at } : {}), ...(state ? { state } : {}), ...(who.bot !== undefined ? { bot: who.bot } : {}), trust: who.trust, hash: textHash(full), ...(who.editedBy ? { editedBy: who.editedBy } : {}) }];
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
  // Only a commit status can be a person's sign-off: a check run is an automation run (the "Tester Verification" job
  // that posts the real gate passes on every push), so it never counts, whatever its name.
  const isSignOff = (c: { name: string; run: boolean }) => !c.run && SIGN_OFF.test(c.name);
  const reviews = (pr.latestReviews?.nodes ?? []).map((r: Raw) => ({ state: r.state as string, author: r.author?.login as string }));
  // Copilot's latest review: its verdict heading, and whether it saw the latest commit.
  const byCopilot = (pr.latestReviews?.nodes ?? []).filter((r: Raw) => copilotAuthor(r.author) && !trustOfText(me, r.author, r.editor).editedBy).at(-1);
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
    ...(notes.length ? { notes } : {}),
    ...(me ? { me } : {}),
    approvals: reviews.filter((r: { state: string }) => r.state === "APPROVED").map((r: { author: string }) => r.author),
    changesRequested: reviews.filter((r: { state: string }) => r.state === "CHANGES_REQUESTED").map((r: { author: string }) => r.author),
    // People and bots by login, teams by name ("Shop Developers").
    requested: (pr.reviewRequests?.nodes ?? []).map((n: Raw) => n.requestedReviewer?.login ?? n.requestedReviewer?.name).filter(Boolean),
    ...(pr.mergeCommit?.oid ? { mergeCommit: pr.mergeCommit.oid as string } : {}),
    ...(pr.headRefOid ? { headOid: pr.headRefOid as string } : {}),
    ...(copilot ? { copilot } : {}),
    human,
    ...(repository ? { mergeMethods: allowedMergeMethods(repository, pr.baseRef) } : {}),
    checks: {
      state: !checks.length ? "none" : failed.length ? "failing" : pending.length ? "pending" : "passing",
      total: checks.length,
      passed: passed.length,
      failed: failed.map(({ name, url }) => ({ name, url })),
      pending: pending.length,
      ...(ignored.length ? { stalled: ignored.map(({ name, url }) => ({ name, url })) } : {}),
      ...(passed.some(isSignOff) ? { signedOff: passed.filter(isSignOff).map((c) => c.name) } : {}),
      ...(pending.some(isSignOff) ? { awaitingSignOff: pending.filter(isSignOff).map((c) => c.name) } : {}),
    },
  };
}

/** What the user decided about a comment of someone else's, as it read then (core/blessings.ts). */
export type BlessLookup = (url: string, hash: string) => "blessed" | "dismissed" | undefined;

/**
 * The PR with the user's blessings applied: someone else's threads and notes the user blessed (or dismissed) as they
 * read now become `blessed` (`dismissed`); an edited one has another hash and stays `other` until it is blessed anew.
 */
export function applyBlessings(pr: PrDetails, lookup: BlessLookup): PrDetails {
  const decide = <T extends { url: string; hash?: string; trust?: Trust }>(x: T): T => {
    if (x.trust !== "other" && x.trust !== undefined) return x;
    const d = x.hash ? lookup(x.url, x.hash) : undefined;
    return d ? { ...x, trust: d } : x;
  };
  return { ...pr, threads: pr.threads.map(decide), ...(pr.notes ? { notes: pr.notes.map(decide) } : {}) };
}

export type PrDetailsOptions = {
  /** The login to trust (core/trust.ts); absent or unknown: only Copilot is trusted. */
  trusted?: () => Promise<string | undefined>;
  /** The user's blessings, looked up each time PRs are asked for (a blessing takes effect at once). */
  blessing?: BlessLookup;
};

type Fetched = { prs: Record<string, PrDetails | null>; error?: string };

export class PrDetailsCache {
  private run: Runner;
  private opts: PrDetailsOptions;
  private cache = new Map<string, { at: number; value: Promise<Fetched> }>();

  constructor(runner: Runner = (f, a, cwd) => run(f, a, cwd), opts: PrDetailsOptions = {}) {
    this.run = runner;
    this.opts = opts;
  }

  /** Drops what is cached, after Superconductor changed a PR itself. */
  forget(): void {
    this.cache.clear();
  }

  /** PR per repo name (null = no PR on that branch). One GraphQL call; 60 s cache. */
  get(qs: PrQuery[], fresh = false): Promise<Fetched> {
    const key = qs.map((q) => `${q.repo}=${q.slug}#${q.branch}`).join(",");
    const hit = this.cache.get(key);
    if (hit && !fresh && Date.now() - hit.at < 60_000) return this.blessed(hit.value);
    const value = this.fetch(qs);
    this.cache.set(key, { at: Date.now(), value });
    value.catch(() => this.cache.delete(key));
    return this.blessed(value);
  }

  /** The cached PRs with the blessings as they are now. */
  private async blessed(value: Promise<Fetched>): Promise<Fetched> {
    const r = await value;
    const lookup = this.opts.blessing;
    if (!lookup) return r;
    return { ...r, prs: Object.fromEntries(Object.entries(r.prs).map(([repo, pr]) => [repo, pr ? applyBlessings(pr, lookup) : pr])) };
  }

  private async fetch(qs: PrQuery[]): Promise<Fetched> {
    if (!qs.length) return { prs: {} };
    // Unknown (gh cannot say): nobody is trusted but Copilot.
    const me = await this.opts.trusted?.().catch(() => undefined);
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
      prs[q.repo] = pr ? shape(q.repo, pr, repository, Date.now(), me) : null;
    });
    return { prs, error: body.errors?.[0]?.message };
  }
}
