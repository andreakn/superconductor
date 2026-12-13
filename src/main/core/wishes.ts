// Wishlists: each repo's own GitHub issues with the orchestra's wish label (default "wish"). Where a
// wish stands is kept on the issue as one sc:* label (WISH_STAGE_LABELS), and what Superconductor
// decided (its plan, its questions, a verification) as comments, so it is all visible on GitHub and
// survives restarts. Everything goes through `gh` in the repo's checkout.
import { EFFORTS } from "../../shared/chat.ts";
import { CLAIM_LABEL_PREFIX, type Claim, claimBody, cleanName, commentIdOf, holderOf, NEEDS_LABEL_PREFIX, notByLabel, parseClaim } from "../../shared/claims.ts";
import { type AgentPick, type LineSettings, type RepoEntry, type Wish, WISH_AGENT_ROLES, WISH_STAGE_LABELS, type WishAgents, type WishStage } from "../../shared/types.ts";
import type { PrState } from "../../shared/takeover-audit.ts";
import { visibleWishRepos } from "../../shared/wishpick.ts";
import { run as runCommand } from "./run.ts";
import { isMine, sameLogin, TrustedLogin } from "./trust.ts";

export type Runner = (file: string, args: string[], cwd: string) => Promise<string>;

/** The stage an issue's labels say (the first sc:* label found; none: new). */
export function stageOf(labels: string[]): WishStage {
  for (const [stage, l] of Object.entries(WISH_STAGE_LABELS)) if (labels.includes(l.label)) return stage as WishStage;
  return "new";
}

/**
 * The repos a wish can be added to (wishes not turned off, on GitHub: `onGitHub[i]` for `repos[i]`),
 * in order, each with whether its orchestra works its wishlist unsupervised.
 */
export function wishRepoChoices(repos: RepoEntry[], lines: Record<string, LineSettings>, onGitHub: boolean[]): { name: string; unsupervised: boolean }[] {
  return repos
    .filter((r, i) => !r.wishes?.off && onGitHub[i])
    .map((r) => ({ name: r.name, unsupervised: Boolean(r.line && lines[r.line]?.unsupervised?.enabled) }));
}

/** The repo names the remote page offers: the desktop dialog's default list (unsupervised orchestras only). */
export const listedWishRepos = (repos: RepoEntry[], lines: Record<string, LineSettings>, onGitHub: boolean[]): string[] =>
  visibleWishRepos(wishRepoChoices(repos, lines, onGitHub), false);

// Who triages and verifies a wish, when the wish says (the Add-a-wish dialog, the remote page): kept at the
// end of its issue's body as a hidden comment, so it lives with the wish on GitHub (on any machine, across
// restarts). It is taken out of the body everywhere the body is read, so no agent sees it.
const MARKER = /\n*<!-- superconductor:agents (\{.*?\}) -->\s*$/;

/** An agent pick as it may be written (a known kind of agent, model and effort strings); else undefined. */
export function cleanPick(v: unknown): AgentPick | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  if (typeof p.agent !== "string" || !/^(claude|copilot|local:.+)$/.test(p.agent)) return undefined;
  if (p.model !== undefined && typeof p.model !== "string") return undefined;
  if (p.effort !== undefined && !(EFFORTS as unknown[]).includes(p.effort)) return undefined;
  return { agent: p.agent as AgentPick["agent"], ...(p.model ? { model: p.model } : {}), ...(p.effort ? { effort: p.effort as AgentPick["effort"] } : {}) };
}

/** Only the known roles with a well-formed pick; undefined when none is left. */
export function cleanWishAgents(v: unknown): WishAgents | undefined {
  if (!v || typeof v !== "object") return undefined;
  const out: WishAgents = {};
  for (const role of WISH_AGENT_ROLES) {
    const p = cleanPick((v as Record<string, unknown>)[role]);
    if (p) out[role] = p;
  }
  return Object.keys(out).length ? out : undefined;
}

/** A body with the wish's agents in its hidden marker (none given: the body as it is). */
export function encodeWishAgents(body: string, agents: WishAgents | undefined): string {
  const a = cleanWishAgents(agents);
  const bare = parseWishAgents(body).body;
  return a ? `${bare}\n\n<!-- superconductor:agents ${JSON.stringify(a).replace(/-->/g, "--\\u003e")} -->` : bare;
}

/** The agents a body's marker names (a missing or malformed one: none), and the body without it. */
export function parseWishAgents(body: string): { agents?: WishAgents; body: string } {
  const m = MARKER.exec(body);
  if (!m) return { body };
  let agents: WishAgents | undefined;
  try {
    agents = cleanWishAgents(JSON.parse(m[1]));
  } catch {
    agents = undefined;
  }
  return { ...(agents ? { agents } : {}), body: body.slice(0, m.index) };
}

type RawActor = { login?: string } | null;
type RawComment = { url?: string; body?: string; createdAt?: string; author?: RawActor; editor?: RawActor };
type RawIssue = {
  number: number;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  author?: RawActor;
  editor?: RawActor;
  labels?: { nodes?: { name: string }[] };
  comments?: { nodes?: RawComment[] };
};

// What GitHub is asked for an issue. `gh issue list/view --json` cannot say who last edited a text, which
// decides whether it is still its author's (core/trust.ts), so the wishes are read with GraphQL.
const ISSUE_FIELDS = `number title body url createdAt author { login } editor { login } labels(first: 50) { nodes { name } } comments(last: 100) { nodes { url body createdAt author { login } editor { login } } }`;
const LIST_QUERY = `query($owner: String!, $name: String!, $label: String!) { repository(owner: $owner, name: $name) { issues(first: 100, states: OPEN, labels: [$label], orderBy: { field: CREATED_AT, direction: ASC }) { nodes { ${ISSUE_FIELDS} } } } }`;
const ONE_QUERY = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { issue(number: $number) { ${ISSUE_FIELDS} } } }`;

/** Why a text is not trusted (undefined: it is). Unknown trusted login: nothing is (fail closed). */
export function untrustedWhy(me: string | undefined, author: string | undefined, editor?: string | null): string | undefined {
  if (!me) return "cannot tell who you are on GitHub (gh api user failed)";
  if (!sameLogin(me, author)) return `written by ${author || "someone else"}`;
  if (!isMine(me, author, editor)) return `edited by ${editor}`;
  return undefined;
}

/**
 * The claims an issue's comments make (comments/ids from GitHub's JSON). Only the trusted login's own, unedited
 * comments claim anything: a stranger's claim comment must not hold a wish (`me` unknown: no claim counts).
 */
export function claimsIn(comments: RawComment[] | undefined, me?: string): Claim[] {
  const out: Claim[] = [];
  for (const c of comments ?? []) {
    if (untrustedWhy(me, c.author?.login, c.editor?.login)) continue;
    const id = commentIdOf(c.url ?? "");
    const claim = id ? parseClaim(id, c.body ?? "") : undefined;
    if (claim) out.push(claim);
  }
  return out;
}

/** The start of the plan comment Superconductor makes on an issue (core/supervisor.ts). */
export const PLAN_HEADING = "🎼 **Superconductor's plan:**";

/** What the issue and GitHub/git say about a wish, for the takeover audit (shared/takeover-audit.ts). */
export type TakeoverEvidence = { stage: WishStage; hasPlanComment: boolean; plan?: string; hasBranch: boolean; prState: PrState };

/** The PR state among `gh pr list --json number,state,body,headRefName` that closes issue n (merged beats open beats closed). */
export function prStateFor(n: number, prs: { state?: string; body?: string }[]): PrState {
  const closes = new RegExp(String.raw`\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#${n}\b`, "i");
  const mine = prs.filter((p) => closes.test(p.body ?? ""));
  if (mine.some((p) => p.state === "MERGED")) return "merged";
  if (mine.some((p) => p.state === "OPEN")) return "open";
  return mine.length ? "closed" : "none";
}

export type WishView = {
  title: string;
  body: string;
  agents?: WishAgents;
  /** Only the trusted login's own, unedited comments: the rest never reaches an agent. */
  comments: { author: string; body: string; at: string }[];
  /** How many comments were left out for that. */
  hiddenComments: number;
  /** Whether the title and description are the trusted login's own and unedited by others; if not, `body` is empty and nothing of it may reach an agent. */
  trusted: boolean;
  untrustedWhy?: string;
};

export class Wishes {
  private run: Runner;
  private me: () => Promise<string | undefined>;
  private ensured = new Set<string>();

  /** `me`: the trusted login (default: `gh api user`, cached). */
  constructor(run: Runner = (f, a, cwd) => runCommand(f, a, cwd), me?: () => Promise<string | undefined>) {
    this.run = run;
    const own = new TrustedLogin((f, a) => run(f, a, process.cwd()));
    this.me = me ?? (() => own.login());
  }

  private async graphql(cwd: string, query: string, vars: string[]): Promise<{ repository?: { issues?: { nodes?: RawIssue[] }; issue?: RawIssue | null } | null }> {
    const out = await this.run("gh", ["api", "graphql", "-F", "owner={owner}", "-F", "name={repo}", ...vars, "-f", `query=${query}`], cwd);
    const body = JSON.parse(out) as { data?: { repository?: { issues?: { nodes?: RawIssue[] }; issue?: RawIssue | null } | null }; errors?: { message?: string }[] };
    if (!body.data?.repository) throw new Error(body.errors?.[0]?.message ?? "GitHub did not answer for this repository.");
    return body.data;
  }

  /**
   * A repo's open wishes, oldest first. Anybody's wish is listed, but only the trusted login's own (and not
   * edited by anyone else) is `trusted`: the others are shown and never worked on.
   */
  async list(repo: string, cwd: string, label: string): Promise<Wish[]> {
    const [data, me] = await Promise.all([this.graphql(cwd, LIST_QUERY, ["-f", `label=${label}`]), this.me()]);
    return (data.repository?.issues?.nodes ?? [])
      .map((i) => {
        const labels = (i.labels?.nodes ?? []).map((l) => l.name);
        const { agents, body } = parseWishAgents(i.body ?? "");
        const claim = holderOf(claimsIn(i.comments?.nodes, me));
        const why = untrustedWhy(me, i.author?.login, i.editor?.login);
        return {
          repo,
          number: i.number,
          title: i.title,
          body,
          url: i.url,
          labels,
          createdAt: i.createdAt,
          author: i.author?.login ?? "",
          stage: stageOf(labels),
          trusted: !why,
          ...(why ? { untrustedWhy: why } : {}),
          ...(agents && !why ? { agents } : {}),
          ...(claim ? { claim } : {}),
        };
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /**
   * A wish as it is now: its title, description and comments (oldest first: answers to questions, too), and the
   * agents it names. Only what the trusted login wrote (and nobody else edited) is returned as text: this is what
   * agents read. A description someone else wrote or edited comes back empty, with `trusted: false`.
   */
  async view(cwd: string, n: number): Promise<WishView> {
    const [data, me] = await Promise.all([this.graphql(cwd, ONE_QUERY, ["-F", `number=${n}`]), this.me()]);
    const i = data.repository?.issue;
    if (!i) throw new Error(`#${n} is not an issue here.`);
    const why = untrustedWhy(me, i.author?.login, i.editor?.login);
    const all = (i.comments?.nodes ?? []).filter((x) => !parseClaim(1, x.body ?? "")); // Claims are for instances, not for the agents reading the wish.
    const mine = all.filter((x) => !untrustedWhy(me, x.author?.login, x.editor?.login));
    const comments = mine.map((x) => ({ author: x.author?.login ?? "", body: x.body ?? "", at: x.createdAt ?? "" }));
    if (why) return { title: "", body: "", comments, hiddenComments: all.length - mine.length, trusted: false, untrustedWhy: why };
    const { agents, body } = parseWishAgents(i.body ?? "");
    return { title: i.title, body, ...(agents ? { agents } : {}), comments, hiddenComments: all.length - mine.length, trusted: true };
  }

  /**
   * Gathers the evidence for the takeover audit: the stage label, the plan comment (the trusted login's own),
   * whether one of `branches` exists locally or on origin (or a PR's branch does), and the PR linked to the issue.
   */
  async evidence(cwd: string, n: number, branches: string[] = []): Promise<TakeoverEvidence> {
    const [data, me, labels] = await Promise.all([this.graphql(cwd, ONE_QUERY, ["-F", `number=${n}`]), this.me(), this.labels(cwd, n)]);
    const plans = (data.repository?.issue?.comments?.nodes ?? []).filter((c) => !untrustedWhy(me, c.author?.login, c.editor?.login) && (c.body ?? "").startsWith(PLAN_HEADING));
    const plan = plans.at(-1)?.body?.slice(PLAN_HEADING.length).trim();
    let prs: { state?: string; body?: string; headRefName?: string }[] = [];
    try {
      prs = JSON.parse(await this.run("gh", ["pr", "list", "--state", "all", "--search", `${n}`, "--json", "number,state,body,headRefName", "--limit", "30"], cwd)) as typeof prs;
    } catch {
      prs = [];
    }
    const prState = prStateFor(n, prs);
    const closes = prs.filter((p) => prStateFor(n, [p]) !== "none").map((p) => p.headRefName ?? "").filter(Boolean);
    let hasBranch = false;
    for (const b of [...new Set([...branches, ...closes])]) {
      const local = await this.run("git", ["branch", "--list", b], cwd).catch(() => "");
      const remote = await this.run("git", ["ls-remote", "--heads", "origin", b], cwd).catch(() => "");
      if (local.trim() || remote.trim()) hasBranch = true;
    }
    return { stage: stageOf(labels), hasPlanComment: plans.length > 0, ...(plan ? { plan } : {}), hasBranch, prState };
  }

  /** Makes sure the repo has a label (created once per run of the app). */
  private async ensureLabel(cwd: string, name: string, color: string, description: string): Promise<void> {
    const key = `${cwd}\n${name}`;
    if (this.ensured.has(key)) return;
    await this.run("gh", ["label", "create", name, "--color", color, "--description", description, "--force"], cwd).catch(() => "");
    this.ensured.add(key);
  }

  /** A new wish: an issue with the wish label (the agents it names, sc:on:* for the tags it needs, and
   *  sc:not-by:<notBy> for an instance that should rather not work it, if any). Its number and URL. */
  async create(cwd: string, label: string, title: string, body: string, agents?: WishAgents, needs: string[] = [], notBy?: string): Promise<{ number: number; url: string }> {
    if (!title.trim()) throw new Error("A wish needs a title.");
    await this.ensureLabel(cwd, label, "0e8a16", "A wish for Superconductor to work on");
    const tags = [...new Set(needs.map(cleanName).filter(Boolean))];
    await this.ensureNeedsLabels(cwd, tags);
    const avoid = notBy && cleanName(notBy) ? notByLabel(notBy) : undefined;
    if (avoid) await this.ensureLabel(cwd, avoid, "d4d4d4", `Preferably not handled by Superconductor on ${cleanName(notBy!)}`);
    const labels = [label, ...tags.map((t) => `${NEEDS_LABEL_PREFIX}${t}`), ...(avoid ? [avoid] : [])].flatMap((l) => ["--label", l]);
    const url = (await this.run("gh", ["issue", "create", "--title", title.trim(), "--body", encodeWishAgents(body.trim() || "(no description)", agents), ...labels], cwd)).trim().split("\n").at(-1)!;
    const number = Number(/\/issues\/(\d+)/.exec(url)?.[1]);
    if (!number) throw new Error(`gh did not say which issue it made: ${url}`);
    return { number, url };
  }

  async comment(cwd: string, n: number, body: string): Promise<void> {
    await this.run("gh", ["issue", "comment", String(n), "--body", body], cwd);
  }

  /** Moves a wish to a stage: its sc:* label replaced by the stage's (none for "new"). */
  async setStage(cwd: string, n: number, stage: WishStage, labels: string[]): Promise<void> {
    const ours = Object.values(WISH_STAGE_LABELS).map((l) => l.label);
    const remove = labels.filter((l) => ours.includes(l) && (stage === "new" || l !== WISH_STAGE_LABELS[stage].label));
    const args = ["issue", "edit", String(n)];
    if (stage !== "new") {
      const l = WISH_STAGE_LABELS[stage];
      await this.ensureLabel(cwd, l.label, l.color, l.description);
      args.push("--add-label", l.label);
    }
    for (const r of remove) args.push("--remove-label", r);
    if (args.length > 3) await this.run("gh", args, cwd);
  }

  /** Whether an issue is still open. */
  async isOpen(cwd: string, n: number): Promise<boolean> {
    const out = await this.run("gh", ["issue", "view", String(n), "--json", "state"], cwd);
    return (JSON.parse(out) as { state?: string }).state !== "CLOSED";
  }

  /** The labels an issue has now. */
  async labels(cwd: string, n: number): Promise<string[]> {
    const out = await this.run("gh", ["issue", "view", String(n), "--json", "labels,state"], cwd);
    return ((JSON.parse(out) as { labels?: { name: string }[] }).labels ?? []).map((l) => l.name);
  }

  /** The claims on an issue now, in the order they were made. */
  async claims(cwd: string, n: number): Promise<Claim[]> {
    const [data, me] = await Promise.all([this.graphql(cwd, ONE_QUERY, ["-F", `number=${n}`]), this.me()]);
    return claimsIn(data.repository?.issue?.comments?.nodes, me).sort((a, b) => a.id - b.id);
  }

  /** Claims a wish (a comment with the claim's marker). The comment's id. */
  async claim(cwd: string, n: number, c: Omit<Claim, "id">): Promise<number> {
    const url = (await this.run("gh", ["issue", "comment", String(n), "--body", claimBody(c)], cwd)).trim().split("\n").at(-1) ?? "";
    const id = commentIdOf(url);
    if (!id) throw new Error(`gh did not say which comment it made: ${url}`);
    return id;
  }

  /** Says a claim is still alive (its comment edited: watchers get no notification). */
  async beat(cwd: string, id: number, c: Omit<Claim, "id">): Promise<void> {
    await this.run("gh", ["api", "-X", "PATCH", `repos/{owner}/{repo}/issues/comments/${id}`, "-f", `body=${claimBody(c)}`], cwd);
  }

  /** Takes a claim back (its comment deleted). */
  async unclaim(cwd: string, id: number): Promise<void> {
    await this.run("gh", ["api", "-X", "DELETE", `repos/{owner}/{repo}/issues/comments/${id}`], cwd);
  }

  /** The sc:by:* label says who holds the wish (`by`), or nobody: the others removed. */
  async setHolder(cwd: string, n: number, by: string | undefined, labels: string[]): Promise<void> {
    const mine = by ? `${CLAIM_LABEL_PREFIX}${by}` : undefined;
    const args = ["issue", "edit", String(n)];
    if (mine && !labels.includes(mine)) {
      await this.ensureLabel(cwd, mine, "ededed", `Superconductor on ${by} is working on it`);
      args.push("--add-label", mine);
    }
    for (const l of labels) if (l.startsWith(CLAIM_LABEL_PREFIX) && l !== mine) args.push("--remove-label", l);
    if (args.length > 3) await this.run("gh", args, cwd);
  }

  /** Adds sc:on:* labels for tags a wish needs (triage found it can only be done on such a machine). */
  async addNeeds(cwd: string, n: number, tags: string[]): Promise<void> {
    const clean = [...new Set(tags.map(cleanName).filter(Boolean))];
    if (!clean.length) return;
    await this.ensureNeedsLabels(cwd, clean);
    await this.run("gh", ["issue", "edit", String(n), ...clean.flatMap((t) => ["--add-label", `${NEEDS_LABEL_PREFIX}${t}`])], cwd);
  }

  /** Makes sure the sc:on:* labels exist (so they can be picked on GitHub too). */
  async ensureNeedsLabels(cwd: string, tags: string[]): Promise<void> {
    for (const t of tags) await this.ensureLabel(cwd, `${NEEDS_LABEL_PREFIX}${t}`, "bfd4f2", `Only a Superconductor with the tag "${t}" works on it`);
  }
}
