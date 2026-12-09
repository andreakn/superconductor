// Wishlists: each repo's own GitHub issues with the orchestra's wish label (default "wish"). Where a
// wish stands is kept on the issue as one sc:* label (WISH_STAGE_LABELS), and what Superconductor
// decided (its plan, its questions, a verification) as comments, so it is all visible on GitHub and
// survives restarts. Everything goes through `gh` in the repo's checkout.
import { EFFORTS } from "../../shared/chat.ts";
import { CLAIM_LABEL_PREFIX, type Claim, claimBody, cleanName, commentIdOf, holderOf, NEEDS_LABEL_PREFIX, parseClaim } from "../../shared/claims.ts";
import { type AgentPick, type LineSettings, type RepoEntry, type Wish, WISH_AGENT_ROLES, WISH_STAGE_LABELS, type WishAgents, type WishStage } from "../../shared/types.ts";
import { run as runCommand } from "./run.ts";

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

type RawComment = { url?: string; body?: string };
type RawIssue = { number: number; title: string; body: string; url: string; createdAt: string; author?: { login?: string }; labels?: { name: string }[]; comments?: RawComment[] };

/** The claims an issue's comments make (comments/ids from gh's JSON). */
export function claimsIn(comments: RawComment[] | undefined): Claim[] {
  const out: Claim[] = [];
  for (const c of comments ?? []) {
    const id = commentIdOf(c.url ?? "");
    const claim = id ? parseClaim(id, c.body ?? "") : undefined;
    if (claim) out.push(claim);
  }
  return out;
}

export class Wishes {
  private run: Runner;
  private ensured = new Set<string>();

  constructor(run: Runner = (f, a, cwd) => runCommand(f, a, cwd)) {
    this.run = run;
  }

  /** A repo's open wishes, oldest first. */
  async list(repo: string, cwd: string, label: string): Promise<Wish[]> {
    const out = await this.run("gh", ["issue", "list", "--label", label, "--state", "open", "--limit", "100", "--json", "number,title,body,url,createdAt,author,labels,comments"], cwd);
    return (JSON.parse(out) as RawIssue[])
      .map((i) => {
        const labels = (i.labels ?? []).map((l) => l.name);
        const { agents, body } = parseWishAgents(i.body ?? "");
        const claim = holderOf(claimsIn(i.comments));
        return { repo, number: i.number, title: i.title, body, url: i.url, labels, createdAt: i.createdAt, author: i.author?.login ?? "", stage: stageOf(labels), ...(agents ? { agents } : {}), ...(claim ? { claim } : {}) };
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** A wish as it is now: its title, description and comments (oldest first: answers to questions, too), and the agents it names. */
  async view(cwd: string, n: number): Promise<{ title: string; body: string; agents?: WishAgents; comments: { author: string; body: string; at: string }[] }> {
    const out = await this.run("gh", ["issue", "view", String(n), "--json", "title,body,comments"], cwd);
    const i = JSON.parse(out) as { title: string; body?: string; comments?: { author?: { login?: string }; body: string; createdAt: string }[] };
    const { agents, body } = parseWishAgents(i.body ?? "");
    // Claims are for instances, not for the agents reading the wish.
    const comments = (i.comments ?? []).filter((x) => !parseClaim(1, x.body ?? ""));
    return { title: i.title, body, ...(agents ? { agents } : {}), comments: comments.map((x) => ({ author: x.author?.login ?? "", body: x.body, at: x.createdAt })) };
  }

  /** Makes sure the repo has a label (created once per run of the app). */
  private async ensureLabel(cwd: string, name: string, color: string, description: string): Promise<void> {
    const key = `${cwd}\n${name}`;
    if (this.ensured.has(key)) return;
    await this.run("gh", ["label", "create", name, "--color", color, "--description", description, "--force"], cwd).catch(() => "");
    this.ensured.add(key);
  }

  /** A new wish: an issue with the wish label (the agents it names, and sc:on:* for the tags it needs, if any). Its number and URL. */
  async create(cwd: string, label: string, title: string, body: string, agents?: WishAgents, needs: string[] = []): Promise<{ number: number; url: string }> {
    if (!title.trim()) throw new Error("A wish needs a title.");
    await this.ensureLabel(cwd, label, "0e8a16", "A wish for Superconductor to work on");
    const tags = [...new Set(needs.map(cleanName).filter(Boolean))];
    await this.ensureNeedsLabels(cwd, tags);
    const labels = [label, ...tags.map((t) => `${NEEDS_LABEL_PREFIX}${t}`)].flatMap((l) => ["--label", l]);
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
    const out = await this.run("gh", ["issue", "view", String(n), "--json", "comments"], cwd);
    return claimsIn((JSON.parse(out) as { comments?: RawComment[] }).comments).sort((a, b) => a.id - b.id);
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
