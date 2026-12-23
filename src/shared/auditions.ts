// Auditions: agent reviews of the PRs whose review is requested of the user or one of their teams. A PR auditions
// before it joins the orchestra; the agent is the panel. It never changes code: it reads, then drafts line comments
// and a verdict (approve when nothing of note was found, else comment), which reach GitHub as the user's review,
// posted by itself or after the user looked (per repo). Main process: core/auditions.ts; view: Auditions.tsx.
import { parsePatch } from "./diff.ts";
import { muteFor, muteInForce } from "./tuning.ts";
import type { RepoEntry } from "./types.ts";

/** One open PR whose review is requested of the user, or of a team they are in. */
export type AuditionRequest = {
  /** owner/name on GitHub. */
  slug: string;
  /** The configured repo it is in (its name). */
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string;
  draft: boolean;
  createdAt: string;
  updatedAt: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  head: string;
  headSha: string;
  base: string;
  /** Requested of the user by name. */
  direct: boolean;
  /** `direct` is a guess: GitHub named neither the user nor a team (a team this login may not read, say). */
  assumed?: true;
  /** The teams it is requested of ("org/slug"). */
  teams: string[];
};

/** The review requests as last read from GitHub. */
export type AuditionList = {
  /** The signed-in GitHub login. */
  me?: string;
  /** Those in configured repos, newest first. */
  requests: AuditionRequest[];
  /** How many are in repos not set up here (they cannot be auditioned: there is no checkout to read). */
  elsewhere: number;
  checkedAt: string;
  error?: string;
};

export type AuditionVerdict = "approve" | "comment";

/** A line comment the agent drafted: on `line` (and from `startLine`) of the PR's head (RIGHT) or base (LEFT). */
export type AuditionComment = {
  id: string;
  path: string;
  line: number;
  side: "RIGHT" | "LEFT";
  startLine?: number;
  body: string;
  /** The line's text, to show the comment beside its code. */
  lineText?: string;
  /** The Coda lesson of the PR's repo it applies (its id): its reactions and replies are counted for that lesson. */
  lesson?: string;
};

/** The review as drafted (in the run folder, audition.json). */
export type AuditionDraft = {
  verdict?: AuditionVerdict;
  /** The general comment (the review's body). */
  body: string;
  comments: AuditionComment[];
  /** When the verdict was given. */
  at?: string;
};

export const emptyDraft = (): AuditionDraft => ({ body: "", comments: [] });

/** Whether a repo's reviews go to GitHub as soon as the agent is done ("auto") or wait for the user ("draft"). */
export type AuditionPosting = "draft" | "auto";

/** A repo's own audition settings (Configure → repo → auditions). */
export type RepoAuditions = {
  post?: AuditionPosting;
  /** "requested": an audition starts by itself when the user's review is requested by name. Absent: on click only. */
  start?: "requested";
  /** Its own review instructions; they replace the default unless `keepDefault`. */
  instructions?: string;
  keepDefault?: boolean;
};

export const postingOf = (r: Pick<RepoEntry, "auditions"> | undefined): AuditionPosting => r?.auditions?.post ?? "draft";
/** Whether a repo's auditions start by themselves when the user's review is requested by name (whatever its posting). */
export const startsItself = (r: Pick<RepoEntry, "auditions"> | undefined): boolean => r?.auditions?.start === "requested";

/** How an audition stands, for the view. */
export type AuditionStage = "auditioning" | "ready" | "failed" | "posting";

/** A live audition (a hidden run): its PR, where it works, its draft and how it stands. */
export type AuditionRun = {
  /** The run's host (a hidden standalone chat). */
  id: string;
  chatId?: string;
  repo: string;
  slug: string;
  number: number;
  title: string;
  url: string;
  author: string;
  headSha: string;
  startedAt: string;
  post: AuditionPosting;
  stage: AuditionStage;
  draft: AuditionDraft;
  error?: string;
  /** Where its instructions came from, most specific last ("built-in", "Configure", ".devtools/review.md", "the repo's own"). */
  instructionsFrom: string[];
};

/**
 * A review posted (kept for the view: the last ones, and to not count a PR again at the same commit). `repo` (the
 * configured repo) and `author` (the PR's) are absent on posts kept before they were noted.
 */
export type PostedAudition = {
  slug: string;
  number: number;
  title: string;
  url: string;
  headSha: string;
  verdict: AuditionVerdict;
  comments: number;
  postedAt: string;
  by: "you" | "itself";
  repo?: string;
  author?: string;
  /** The PR's state now, when GitHub could be asked (absent: unknown, shown as open). Not kept in the file. */
  state?: PrState;
  /** The line comments that applied a Coda lesson: how GitHub received them is read at the Auditions poll. */
  lessonComments?: PostedComment[];
  /** The review's GraphQL node id, when GitHub answered the post. */
  reviewId?: string;
  /** When the PR was first seen merged or closed: its comments are read for SIGNALS_AFTER_CLOSE_MS more. */
  closedSeenAt?: string;
};

/** How a posted comment was received, not counting the user's own reactions and replies. */
export type CommentSignals = { up: number; down: number; replied: number; resolved: boolean };

/** A posted line comment that applied a lesson, and how it was received on GitHub. */
export type PostedComment = {
  lesson: string;
  path: string;
  line: number;
  body: string;
  /** The review comment's GraphQL node id (filled in at posting, else from the threads when first read). */
  id?: string;
  signals?: CommentSignals;
  /** When the signals were last read. */
  readAt?: string;
};

export type PrState = "OPEN" | "MERGED" | "CLOSED";

/** A PR state from GitHub's answer; anything else is unknown. */
export const asPrState = (s: string | undefined): PrState | undefined => (s === "OPEN" || s === "MERGED" || s === "CLOSED" ? s : undefined);

/** Whether a posted PR is done (merged or closed); unknown counts as open. */
export const postedDone = (p: Pick<PostedAudition, "state">): boolean => p.state === "MERGED" || p.state === "CLOSED";

/** The posted entries with their PR's state from `states` (by auditionKey); unknown ones are left as they are. */
export function withPrStates(posted: PostedAudition[], states: Record<string, string>): PostedAudition[] {
  return posted.map((p) => {
    const state = asPrState(states[auditionKey(p)]);
    return state ? { ...p, state } : p;
  });
}

/** Open (or unknown) PRs first, merged and closed after; each group keeps its order (newest first). */
export function sortPosted(posted: PostedAudition[]): PostedAudition[] {
  return [...posted.filter((p) => !postedDone(p)), ...posted.filter(postedDone)];
}

/** The posted entry for a run's review (shared by Post and posting by itself). */
export function postedOf(
  a: Pick<AuditionRun, "slug" | "number" | "title" | "url" | "headSha" | "repo" | "author">,
  draft: AuditionDraft,
  by: PostedAudition["by"],
  now: Date = new Date(),
): PostedAudition {
  return {
    slug: a.slug,
    number: a.number,
    title: a.title,
    url: a.url,
    headSha: a.headSha,
    verdict: draft.verdict ?? "comment",
    comments: draft.comments.length,
    postedAt: now.toISOString(),
    by,
    repo: a.repo,
    author: a.author,
    ...lessonCommentsOf(draft),
  };
}

/** The draft's comments that applied a lesson, as kept with the posted review (nothing when none did). */
function lessonCommentsOf(draft: AuditionDraft): Pick<PostedAudition, "lessonComments"> {
  const list = draft.comments.flatMap((c): PostedComment[] => (c.lesson ? [{ lesson: c.lesson, path: c.path, line: c.line, body: c.body }] : []));
  return list.length ? { lessonComments: list } : {};
}

/** Why ✈ Autopilot is offered for an approved PR (AuditionsOverview.autopilot): its repo allows autopilot, or its author is a customer. */
export type AuditionAutopilot = { why: "repo" | "customer"; author?: string };

/** A query for the state of each PR (aliases p0, p1…), for the approved ones posted lately. Slugs and numbers are checked first. */
export function prStatesQuery(prs: { slug: string; number: number }[]): string | null {
  const ok = prs.filter((p) => /^[\w.-]+\/[\w.-]+$/.test(p.slug) && Number.isInteger(p.number) && p.number > 0);
  if (!ok.length) return null;
  const parts = prs.map((p, i) => {
    if (!ok.includes(p)) return "";
    const [owner, name] = p.slug.split("/");
    return `p${i}: repository(owner: "${owner}", name: "${name}") { pullRequest(number: ${p.number}) { state } }`;
  });
  return `query { ${parts.filter(Boolean).join(" ")} }`;
}

/** The states from prStatesQuery's answer, by auditionKey ("OPEN", "CLOSED", "MERGED"); PRs not answered are left out. */
export function parsePrStates(json: string, prs: { slug: string; number: number }[]): Record<string, string> {
  const v = JSON.parse(json) as { data?: Record<string, { pullRequest?: { state?: string } | null } | null> };
  const out: Record<string, string> = {};
  prs.forEach((p, i) => {
    const state = v.data?.[`p${i}`]?.pullRequest?.state;
    if (state) out[auditionKey(p)] = state;
  });
  return out;
}

/** Whether a PR is over (merged or closed) by its state from prStatesQuery; a PR whose state is unknown is not. */
export const prOver = (states: Record<string, string>, r: { slug: string; number: number }): boolean => {
  const s = states[auditionKey(r)];
  return s === "MERGED" || s === "CLOSED";
};

// --- how the comments that applied a lesson were received (read at the Auditions poll, counted per lesson)

const DAY_MS = 24 * 60 * 60_000;
/** A posted review's lesson comments are read for this long after posting… */
export const SIGNALS_MAX_AGE_MS = 90 * DAY_MS;
/** …and no longer than this after its PR was first seen merged or closed. */
export const SIGNALS_AFTER_CLOSE_MS = 7 * DAY_MS;

/** Whether a posted review's lesson comments are still read at `now`: posted within 90 days, its PR open (or unknown) or closed under 7 days ago. */
export function signalsTracked(p: Pick<PostedAudition, "lessonComments" | "postedAt" | "closedSeenAt">, now: number): boolean {
  if (!p.lessonComments?.length) return false;
  const posted = Date.parse(p.postedAt);
  if (!Number.isFinite(posted) || now - posted > SIGNALS_MAX_AGE_MS) return false;
  return !p.closedSeenAt || now - Date.parse(p.closedSeenAt) <= SIGNALS_AFTER_CLOSE_MS;
}

/** The entry with when its PR was first seen closed, from its state now (a reopened PR is tracked again). */
export function withClosedSeen(p: PostedAudition, state: string | undefined, now: number): PostedAudition {
  const s = asPrState(state);
  if (s === "OPEN" && p.closedSeenAt) {
    const { closedSeenAt: _, ...rest } = p;
    return rest;
  }
  if ((s === "MERGED" || s === "CLOSED") && !p.closedSeenAt) return { ...p, closedSeenAt: new Date(now).toISOString() };
  return p;
}

/** The PRs of some posted entries, each once, in order (the aliases p0, p1… of postedSignalsQuery). */
const signalPrs = (entries: { slug: string; number: number }[]) => [...new Map(entries.map((e) => [auditionKey(e), { slug: e.slug, number: e.number }])).values()];
const validPr = (p: { slug: string; number: number }) => /^[\w.-]+\/[\w.-]+$/.test(p.slug) && Number.isInteger(p.number) && p.number > 0;

/** One query for the review threads of the entries' PRs (aliases p0, p1…, one per PR) and the signed-in login. Slugs and numbers are checked first. */
export function postedSignalsQuery(entries: { slug: string; number: number }[]): string | null {
  const prs = signalPrs(entries);
  const parts = prs.map((p, i) => {
    if (!validPr(p)) return "";
    const [owner, name] = p.slug.split("/");
    return `p${i}: repository(owner: "${owner}", name: "${name}") { pullRequest(number: ${p.number}) { reviewThreads(first: 100) { nodes { isResolved path line originalLine comments(first: 50) { nodes { id body author { login } reactionGroups { content viewerHasReacted reactors { totalCount } } } } } } } }`;
  });
  if (!parts.some(Boolean)) return null;
  return `query { viewer { login } ${parts.filter(Boolean).join(" ")} }`;
}

type RawThreadComment = { id?: string; body?: string; author?: { login?: string } | null; reactionGroups?: { content?: string; viewerHasReacted?: boolean; reactors?: { totalCount?: number } }[] };
type RawThread = { isResolved?: boolean; path?: string; line?: number | null; originalLine?: number | null; comments?: { nodes?: RawThreadComment[] } };

const sameText = (a: string, b: string) => a.replace(/\r\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").trim();

/**
 * The entries with their lesson comments' signals from postedSignalsQuery's answer: each comment is found by the
 * node id of its thread's first comment, else (no id yet) by path, line and body among the user's own threads. 👍 and
 * 👎 on it and later replies in its thread are counted without the user's own. PRs not answered are left as they were.
 */
export function parsePostedSignals(json: string, entries: PostedAudition[], now: Date = new Date()): PostedAudition[] {
  const v = JSON.parse(json) as { data?: Record<string, { login?: string } | { pullRequest?: { reviewThreads?: { nodes?: RawThread[] } } | null } | null> };
  const viewer = (v.data?.viewer as { login?: string } | undefined)?.login?.toLowerCase();
  const prs = signalPrs(entries);
  const threadsOf = new Map<string, RawThread[]>();
  prs.forEach((p, i) => {
    const pr = (v.data?.[`p${i}`] as { pullRequest?: { reviewThreads?: { nodes?: RawThread[] } } | null } | null | undefined)?.pullRequest;
    if (pr?.reviewThreads) threadsOf.set(auditionKey(p), pr.reviewThreads.nodes ?? []);
  });
  const mine = (login: string | undefined) => Boolean(viewer && login?.toLowerCase() === viewer);
  const used = new Set<RawThread>();
  return entries.map((e) => {
    const threads = threadsOf.get(auditionKey(e));
    if (!threads || !e.lessonComments?.length) return e;
    const lessonComments = e.lessonComments.map((c) => {
      const first = (t: RawThread) => t.comments?.nodes?.[0];
      const t = c.id
        ? threads.find((x) => first(x)?.id === c.id)
        : threads.find((x) => {
            const f = first(x);
            return !used.has(x) && f && (!viewer || mine(f.author?.login)) && x.path === c.path && (x.line === c.line || x.originalLine === c.line) && sameText(f.body ?? "", c.body);
          });
      const head = t && first(t);
      if (!t || !head?.id) return c;
      used.add(t);
      const count = (content: string) => {
        const g = head.reactionGroups?.find((r) => r.content === content);
        return Math.max(0, (g?.reactors?.totalCount ?? 0) - (g?.viewerHasReacted ? 1 : 0));
      };
      const replied = (t.comments?.nodes ?? []).slice(1).filter((x) => !mine(x.author?.login)).length;
      return { ...c, id: head.id, signals: { up: count("THUMBS_UP"), down: count("THUMBS_DOWN"), replied, resolved: Boolean(t.isResolved) }, readAt: now.toISOString() };
    });
    return { ...e, lessonComments };
  });
}

/** A review comment as `GET repos/{slug}/pulls/{n}/reviews/{id}/comments` lists it. */
type RestReviewComment = { node_id?: string; path?: string; line?: number | null; original_line?: number | null; body?: string };

/** The lesson comments with their node ids from the posted review's comments, matched by path, line and body. */
export function matchCommentIds(comments: PostedComment[], rest: RestReviewComment[]): PostedComment[] {
  const used = new Set<RestReviewComment>();
  return comments.map((c) => {
    if (c.id) return c;
    const r = rest.find((x) => !used.has(x) && x.node_id && x.path === c.path && (x.line === c.line || x.original_line === c.line) && sameText(x.body ?? "", c.body));
    if (!r) return c;
    used.add(r);
    return { ...c, id: r.node_id };
  });
}

/** How a lesson's audition comments were received, summed over the posted reviews: comments, 👍, 👎, how many were resolved and how many were replied to. */
export type AuditionTally = { comments: number; up: number; down: number; resolved: number; replied: number; prs: string[] };

/** A lesson's tally over the posted reviews (`repo`: only those of that configured repo). */
export function auditionTally(posted: PostedAudition[], lessonId: string, repo?: string): AuditionTally {
  return auditionTallies(posted, repo)[lessonId] ?? { comments: 0, up: 0, down: 0, resolved: 0, replied: 0, prs: [] };
}

/** Every lesson's tally over the posted reviews, by lesson id (`repo`: only those of that configured repo). */
export function auditionTallies(posted: PostedAudition[], repo?: string): Record<string, AuditionTally> {
  const out: Record<string, AuditionTally> = {};
  for (const p of posted) {
    if (repo !== undefined && p.repo !== repo) continue;
    for (const c of p.lessonComments ?? []) {
      const t = (out[c.lesson] ??= { comments: 0, up: 0, down: 0, resolved: 0, replied: 0, prs: [] });
      t.comments++;
      t.up += c.signals?.up ?? 0;
      t.down += c.signals?.down ?? 0;
      if (c.signals?.resolved) t.resolved++;
      if (c.signals?.replied) t.replied++;
      const pr = `${p.slug}#${p.number}`;
      if (!t.prs.includes(pr)) t.prs.push(pr);
    }
  }
  return out;
}

/** "auditions: 5 comments · 3 👍 · 1 👎 · 2 resolved · 1 replied" (parts that are zero left out, but the comments). */
export function tallyLine(t: AuditionTally): string {
  return [
    `auditions: ${t.comments} comment${t.comments === 1 ? "" : "s"}`,
    ...(t.up ? [`${t.up} 👍`] : []),
    ...(t.down ? [`${t.down} 👎`] : []),
    ...(t.resolved ? [`${t.resolved} resolved`] : []),
    ...(t.replied ? [`${t.replied} replied`] : []),
  ].join(" · ");
}

/** A review request put off: until a moment (ISO), or indefinitely (no `until`). Kept in dataDir/auditions-postponed.json. */
export type AuditionPostpone = { slug: string; number: number; title?: string; until?: string };

/** How many days a review request can be postponed for (or indefinitely). */
export const POSTPONE_DAYS = [1, 2, 3, 5];

/** The postpone for `days` days from `now`, or indefinitely (null): a Tuning mute by another name. */
export const postponeFor = (days: number | null, now: number): Pick<AuditionPostpone, "until"> => muteFor(days, now);

/** The postpones still in force at `now` (those run out are dropped: their PRs are back). */
export const postponedNow = (list: AuditionPostpone[], now: number): AuditionPostpone[] => list.filter((p) => muteInForce(p, now));

/** "owner/name#42": a PR's key among requests, runs and postpones. */
export const auditionKey = (r: { slug: string; number: number }) => `${r.slug}#${r.number}`;

/**
 * What the sidebar's count says: PRs waiting for an audition (not drafts, not posted at their head, not postponed)
 * and reviews to post.
 */
export function auditionCount(list: AuditionList | null, runs: AuditionRun[], posted: PostedAudition[], postponed: AuditionPostpone[] = [], now: number = Date.now()): number {
  const live = new Set(runs.map(auditionKey));
  const done = new Set(posted.map((p) => `${auditionKey(p)}@${p.headSha}`));
  const later = new Set(postponedNow(postponed, now).map(auditionKey));
  const waiting = (list?.requests ?? []).filter((r) => !r.draft && !live.has(auditionKey(r)) && !later.has(auditionKey(r)) && !done.has(`${auditionKey(r)}@${r.headSha}`)).length;
  return waiting + runs.filter((r) => r.stage === "ready" || r.stage === "failed").length;
}

// --- auditions that start by themselves (RepoAuditions.start)

/**
 * The requests that will not start by themselves (again), by repo name (auditionKeys): started, live or posted ones,
 * and those that waited already when the repo was turned on. A repo without an entry has not been looked at since.
 * Kept in dataDir/auditions-auto.json.
 */
export type SeenRequests = Record<string, string[]>;

/** Whether a list was cut off at the search's limit: it says nothing about what it leaves out. */
export const cutOff = (list: AuditionList): boolean => list.requests.length + list.elsewhere >= REQUESTS_MAX;

/**
 * Which review requests start by themselves now (the oldest first), and the seen record after this read of the list.
 * Only requests of the user by name count. A repo's first read starts nothing: what waits then is seen (drafts not).
 * Later a request is seen once it is live or posted at its head; drafts and postponed ones wait, unseen. A request
 * that left the list is forgotten, so it starts again when requested anew. A list with an error changes nothing.
 */
export function autoAuditions(d: {
  list: AuditionList;
  /** The repos that start by themselves; the others' entries go. */
  on: string[];
  /** Those of them this list speaks for; the others' entries stay as they are, and nothing starts there. */
  read: string[];
  live: { slug: string; number: number }[];
  posted: Pick<PostedAudition, "slug" | "number" | "headSha">[];
  postponed: AuditionPostpone[];
  seen: SeenRequests;
  now: number;
}): { start: AuditionRequest[]; seen: SeenRequests } {
  if (d.list.error) return { start: [], seen: d.seen };
  const live = new Set(d.live.map(auditionKey));
  const posted = new Set(d.posted.map((p) => `${auditionKey(p)}@${p.headSha}`));
  const later = new Set(postponedNow(d.postponed, d.now).map(auditionKey));
  const whole = !cutOff(d.list);
  const start: AuditionRequest[] = [];
  const seen: SeenRequests = {};
  for (const repo of d.on) {
    const before = d.seen[repo];
    if (!d.read.includes(repo)) {
      if (before) seen[repo] = before;
      continue;
    }
    const listed = d.list.requests.filter((r) => r.repo === repo);
    const named = listed.filter((r) => r.direct && !r.assumed);
    if (!before) {
      seen[repo] = named.filter((r) => !r.draft || live.has(auditionKey(r))).map(auditionKey);
      continue;
    }
    const there = new Set(listed.map(auditionKey));
    const kept = new Set(whole ? before.filter((k) => there.has(k)) : before);
    for (const r of named) {
      const k = auditionKey(r);
      if (kept.has(k)) continue;
      if (live.has(k) || posted.has(`${k}@${r.headSha}`)) kept.add(k);
      else if (!r.draft && !later.has(k)) start.push(r);
    }
    seen[repo] = [...kept];
  }
  start.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { start, seen };
}

// --- reading the requests

/** How many PRs are read at most (GitHub's search gives no more at once). */
export const REQUESTS_MAX = 100;

/** What is searched for: open PRs whose review is requested of the user or a team of theirs. */
export const REQUESTS_SEARCH = "is:pr is:open review-requested:@me archived:false";

export const REQUESTS_QUERY = `query($q: String!) {
  viewer { login }
  search(query: $q, type: ISSUE, first: ${REQUESTS_MAX}) {
    nodes {
      ... on PullRequest {
        number title url isDraft createdAt updatedAt additions deletions changedFiles
        headRefName headRefOid baseRefName
        author { login }
        repository { nameWithOwner }
        reviewRequests(first: 30) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { slug organization { login } } } } }
      }
    }
  }
}`;

type RawRequest = {
  number?: number;
  title?: string;
  url?: string;
  isDraft?: boolean;
  createdAt?: string;
  updatedAt?: string;
  additions?: number;
  deletions?: number;
  changedFiles?: number;
  headRefName?: string;
  headRefOid?: string;
  baseRefName?: string;
  author?: { login?: string } | null;
  repository?: { nameWithOwner?: string };
  reviewRequests?: { nodes?: { requestedReviewer?: { __typename?: string; login?: string; slug?: string; organization?: { login?: string } } | null }[] };
};

/**
 * The review requests from REQUESTS_QUERY's answer: those in configured repos (`repoOf`: the configured repo with
 * that slug), the rest counted.
 */
export function parseRequests(json: string, repoOf: (slug: string) => string | undefined, now: Date = new Date()): AuditionList {
  const v = JSON.parse(json) as { data?: { viewer?: { login?: string }; search?: { nodes?: RawRequest[] } } };
  const me = v.data?.viewer?.login;
  const requests: AuditionRequest[] = [];
  let elsewhere = 0;
  for (const n of v.data?.search?.nodes ?? []) {
    const slug = n.repository?.nameWithOwner;
    if (!slug || typeof n.number !== "number") continue;
    const repo = repoOf(slug.toLowerCase());
    if (!repo) {
      elsewhere++;
      continue;
    }
    const reviewers = (n.reviewRequests?.nodes ?? []).flatMap((x) => (x.requestedReviewer ? [x.requestedReviewer] : []));
    const direct = reviewers.some((r) => r.__typename === "User" && r.login && me && r.login.toLowerCase() === me.toLowerCase());
    const teams = reviewers.flatMap((r) => (r.__typename === "Team" && r.slug ? [`${r.organization?.login ?? slug.split("/")[0]}/${r.slug}`] : []));
    requests.push({
      slug,
      repo,
      number: n.number,
      title: n.title ?? "",
      url: n.url ?? "",
      author: n.author?.login ?? "ghost",
      draft: Boolean(n.isDraft),
      createdAt: n.createdAt ?? "",
      updatedAt: n.updatedAt ?? "",
      additions: n.additions ?? 0,
      deletions: n.deletions ?? 0,
      changedFiles: n.changedFiles ?? 0,
      head: n.headRefName ?? "",
      headSha: n.headRefOid ?? "",
      base: n.baseRefName ?? "",
      // GitHub's search found it for the user: without a request by name, it is one of their teams'.
      direct: direct || !teams.length,
      ...(!direct && !teams.length ? { assumed: true as const } : {}),
      teams,
    });
  }
  requests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { ...(me ? { me } : {}), requests, elsewhere, checkedAt: now.toISOString() };
}

// --- the diff: which lines a comment can be on

/** Per file in the PR's diff: the lines a review comment can be on, per side (GitHub refuses the whole review otherwise). */
export type DiffLines = Map<string, { RIGHT: Map<number, string>; LEFT: Map<number, string> }>;

/** The commentable lines of a multi-file unified diff (`gh pr diff`): added and context lines (RIGHT), deleted and context lines (LEFT). */
export function diffLines(patch: string): DiffLines {
  const out: DiffLines = new Map();
  const files = patch.split(/^(?=diff --git )/m);
  for (const chunk of files) {
    if (!chunk.startsWith("diff --git ")) continue;
    const plus = /^\+\+\+ (?:b\/)?(.+)$/m.exec(chunk)?.[1]?.trim();
    const minus = /^--- (?:a\/)?(.+)$/m.exec(chunk)?.[1]?.trim();
    const header = /^diff --git a\/(.+?) b\/(.+)$/m.exec(chunk);
    const path = plus && plus !== "/dev/null" ? plus : minus && minus !== "/dev/null" ? minus : header?.[2];
    if (!path) continue;
    const sides = { RIGHT: new Map<number, string>(), LEFT: new Map<number, string>() };
    for (const h of parsePatch(chunk)) {
      for (const l of h.lines) {
        if (l.new !== undefined && l.type !== "del") sides.RIGHT.set(l.new, l.text);
        if (l.old !== undefined && l.type !== "add") sides.LEFT.set(l.old, l.text);
      }
    }
    out.set(path, sides);
  }
  return out;
}

/** Why a comment cannot be placed where asked (null: it can). */
export function placementError(lines: DiffLines, c: Pick<AuditionComment, "path" | "line" | "side" | "startLine">): string | null {
  const file = lines.get(c.path);
  if (!file) {
    const near = [...lines.keys()].filter((p) => p.endsWith(`/${c.path.split("/").pop()}`)).slice(0, 3);
    return `${c.path} is not among the files this PR changes${near.length ? ` (did you mean ${near.join(", ")}?)` : ""}. Use the path as in the diff, relative to the repo root.`;
  }
  const side = file[c.side];
  const where = c.side === "RIGHT" ? "the PR's version (added or unchanged lines)" : "the base version (deleted or unchanged lines)";
  if (!side.has(c.line)) return `Line ${c.line} of ${c.path} is not in the diff on ${where}. Comment on a line the diff shows, or say it in the general comment.`;
  if (c.startLine !== undefined) {
    if (c.startLine >= c.line) return "startLine must be before line.";
    for (let n = c.startLine; n <= c.line; n++) if (!side.has(n)) return `Lines ${c.startLine}-${c.line} of ${c.path} are not all in one stretch of the diff: comment on fewer lines.`;
  }
  return null;
}

// --- posting

/** The body of `POST /repos/{owner}/{repo}/pulls/{n}/reviews` for a draft. */
export function reviewPayload(d: AuditionDraft, headSha: string): Record<string, unknown> {
  const verdict = d.verdict ?? "comment";
  const body = d.body.trim() || (verdict === "comment" && !d.comments.length ? "Reviewed: nothing to add." : "");
  return {
    commit_id: headSha,
    event: verdict === "approve" ? "APPROVE" : "COMMENT",
    body,
    comments: d.comments.map((c) => ({
      path: c.path,
      line: c.line,
      side: c.side,
      ...(c.startLine !== undefined ? { start_line: c.startLine, start_side: c.side } : {}),
      body: c.body,
    })),
  };
}

// --- instructions

/** What an audition looks for, unless Configure or the repo says otherwise. */
export const DEFAULT_REVIEW_INSTRUCTIONS = [
  "Review like a senior engineer on the team who wants the change to land safely.",
  "Look for, in this order: bugs (wrong logic, edge cases, off-by-one, null handling, error paths that swallow failures), security (injection, secrets, missing authorization, unsafe input handling), data loss or corruption (migrations, deletes, concurrency, races), breaking changes to APIs, contracts or configuration others depend on, and risky logic without tests.",
  "Then, only where it clearly matters: performance problems on hot paths, and code that will be hard to change safely later.",
  "Leave out what linters and formatters catch, matters of taste, and anything the PR did not change.",
  "Each comment: what is wrong, why it matters (a concrete input or scenario), and what would fix it, in a few sentences. A GitHub ```suggestion block is fine for a small, certain fix.",
  "Few, high-signal comments beat many: at most about 10. Be kind and direct; no praise padding.",
].join("\n");

/** The review instructions an audition gets, and where they came from (most specific last). */
export function reviewInstructions(opts: { global?: string; repoFile?: string; repo?: RepoAuditions }): { text: string; from: string[] } {
  const base = opts.global?.trim() ? { text: opts.global.trim(), from: "Configure (default)" } : { text: DEFAULT_REVIEW_INSTRUCTIONS, from: "built-in" };
  const own = opts.repo?.instructions?.trim() ? { text: opts.repo.instructions.trim(), from: "the repo's own (Configure)" } : opts.repoFile?.trim() ? { text: opts.repoFile.trim(), from: ".devtools/review.md" } : null;
  if (!own) return { text: base.text, from: [base.from] };
  if (opts.repo?.keepDefault) return { text: `${base.text}\n\nFor this repo in particular:\n${own.text}`, from: [base.from, own.from] };
  return { text: own.text, from: [own.from] };
}

/** The first message of an audition. */
export function auditionMessage(r: { repo: string; number: number; title: string; author: string; url: string }, files: { pr: string; diff: string; checkout: string }): string {
  return [
    `Audition PR #${r.number} in ${r.repo}: "${r.title}" by ${r.author} (${r.url}).`,
    `The PR's description and the discussion so far are in ${files.pr}; its diff against the base in ${files.diff}; a checkout of its head (read-only for you) in ${files.checkout}, to read the code around the changes.`,
    "Review it as your instructions say, record each line comment with the comment tool, then give your verdict once. End with a two-line summary.",
  ].join("\n\n");
}

/** Sent when Superconductor was restarted while an audition was under way. */
export const AUDITION_RESUME = "Superconductor was restarted while you reviewed. Carry on where you left off: check your draft, then give your verdict.";

/** "#42 in api: Fix login" for headings and notifications. */
export const auditionLabel = (r: { number: number; repo: string; title: string }) => `#${r.number} in ${r.repo}: ${r.title}`;

/** The title of the sketch ✈ Autopilot makes for an approved PR. */
export const auditionAutopilotTitle = (r: { number: number; repo: string; title: string }) => `Autopilot #${r.number} in ${r.repo}: ${r.title}`;

/** The first message of that sketch's central chat: nothing to implement, see the PR through to merge. */
export function auditionAutopilotPrompt(r: { repo: string; number: number; title: string; author: string; url: string }): string {
  return [
    `PR #${r.number} in ${r.repo} by ${r.author} (${r.url}) was approved in an audition: an agent reviewed it and the approval was posted as the user's review. Its title, as its author wrote it: "${r.title}".`,
    "This feature took over the PR's branch so autopilot can see it through to merge. There is nothing to implement: do not change what the PR does.",
    "Only what merging takes: keep the branch free of conflicts with its base, fix failing CI, and answer review comments if any come. End with a one-line summary.",
  ].join("\n\n");
}
