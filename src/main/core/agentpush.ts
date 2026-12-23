// Pushes and pull requests Superconductor makes for an agent whose own shell cannot (Claude Code's sandbox hides the
// SSH keys, the network or the certificate store from it): the tools Push and CreatePr. They run in this process, so
// outside that sandbox, with the user's own git and gh logins. That goes around a security control, so: off unless
// the user turned it on (`agentPushes`), approved by the user in the chat whatever its permission mode, only the
// worktree's own branch, never the branch PRs go into, and nothing the agent writes becomes an option to git or gh.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Chat } from "../../shared/chat.ts";
import type { Feature, FeatureRepo } from "../../shared/types.ts";
import type { PermissionAnswer } from "./agents/types.ts";
import { appendLog } from "./docs.ts";
import { defaultBaseRef, refExists } from "./git.ts";
import { type GitHub, pushedName } from "./github.ts";
import { git, gitLong } from "./run.ts";

/** What the approval card shows: `description` in one line, `details` in full. `once`: no "Always allow" on it. */
export type PushAsk = { tool: "Push" | "CreatePr"; input: { description: string; details: string }; reason: string; once: boolean };

export type AgentPushDeps = {
  /** The setting, read live: turning it off counts for sessions already running. */
  enabled: () => boolean;
  github: Pick<GitHub, "pr" | "createPr">;
  /** Asks the user in the chat; "deny" when nobody can be asked. */
  ask: (chatId: string, ask: PushAsk, signal?: AbortSignal) => Promise<PermissionAnswer>;
};

export type PushArgs = { force?: boolean };
export type CreatePrArgs = { title: string; body: string; base?: string; draft?: boolean };

/** What a push would do, as read from the worktree now. */
type Plan = {
  /** The branch checked out, its commit, and its name on origin. */
  branch: string;
  head: string;
  remote: string;
  /** The branch tracks `remote`, so its PR can be looked up by it. */
  tracks: boolean;
  /** Where origin pushes to, without any login in it. */
  url: string;
  /** The commit origin's branch is at, as last fetched (undefined: not pushed yet). */
  theirs?: string;
  /** Commits origin does not have, and commits only origin has (a force-push drops them), newest first. */
  ours: string[];
  dropped: string[];
  /** Files changed but not committed: they are not pushed. */
  uncommitted: number;
  /** The pre-push hook that git would run, if there is one. */
  hook?: string;
};

export const PUSHES_OFF = "Superconductor does not push for agents here: the user can turn it on in Configure → Agents (“Let agents push through Superconductor”). Until then, ask them to use the repo's Push or Create PR button.";
const DENIED = "The user said no, so nothing was pushed. Do not try again, or another way, unless they ask you to.";
const MAX_LISTED = 20;

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const short = (ref: string) => ref.replace(/^origin\//, "");
const listed = (commits: string[]) => [...commits.slice(0, MAX_LISTED).map((c) => `  ${c}`), ...(commits.length > MAX_LISTED ? [`  … and ${commits.length - MAX_LISTED} more`] : [])];

/** A remote's URL without the user name and password it may carry. */
export const withoutLogin = (url: string): string => url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, "$1");

export class AgentPush {
  private d: AgentPushDeps;
  /** "Always allow", per feature, repo and destination. In memory only: a file could be written by the agent it holds back. */
  private always = new Set<string>();

  constructor(deps: AgentPushDeps) {
    this.d = deps;
  }

  enabled(): boolean {
    return this.d.enabled();
  }

  /** Pushes the worktree's branch, once the user agrees: what the agent is told. */
  async push(f: Feature, r: FeatureRepo, chat: Chat | undefined, args: PushArgs = {}, signal?: AbortSignal): Promise<string> {
    if (!this.d.enabled()) return PUSHES_OFF;
    if (!chat) return "Nobody can be asked from here, so nothing was pushed.";
    // What a force-push drops must be what is on origin now, not at the last fetch.
    if (args.force) await gitLong(r.path, "fetch", "--quiet", "origin");
    const p = await this.plan(r);
    if (typeof p === "string") return p;
    if (!p.ours.length && !p.dropped.length && p.theirs) return `Nothing to push: origin/${p.remote} already has ${p.branch}.${uncommittedNote(p)}`;
    if (p.dropped.length && !args.force) return diverged(p);
    const force = Boolean(args.force && p.dropped.length);
    const key = [f.id, r.name, p.url, p.remote].join("\0");
    const once = force || Boolean(p.hook);
    if (once || !this.always.has(key)) {
      const answer = await this.d.ask(
        chat.id,
        {
          tool: "Push",
          input: {
            description: force ? `Force-push ${r.name} to origin/${p.remote}, dropping ${plural(p.dropped.length, "commit")} there` : `Push ${plural(p.ours.length, "commit")} of ${r.name} to ${p.theirs ? "" : "a new branch, "}origin/${p.remote}`,
            details: planText(p, force),
          },
          reason: why(p, once ? undefined : `“Always allow” covers later pushes of this branch to the same place, until Superconductor restarts.`),
          once,
        },
        signal,
      );
      if (answer === "deny") return DENIED;
      if (answer === "always" && !once) this.always.add(key);
    }
    const moved = await this.changed(r, p);
    if (moved) return moved;
    await this.send(r, p, force);
    this.log(f, chat, `${force ? "Force-pushed" : "Pushed"} ${r.name}'s ${p.branch} to origin/${p.remote} at ${p.head.slice(0, 9)} (asked by the agent).`);
    return `${force ? "Force-pushed" : "Pushed"} ${p.branch} to origin/${p.remote} (${p.head.slice(0, 9)}).${uncommittedNote(p)}`;
  }

  /** Opens a pull request from the worktree's branch, pushing what origin lacks first: one approval for both. */
  async createPr(f: Feature, r: FeatureRepo, chat: Chat | undefined, args: CreatePrArgs, signal?: AbortSignal): Promise<string> {
    if (!this.d.enabled()) return PUSHES_OFF;
    if (!chat) return "Nobody can be asked from here, so no pull request was opened.";
    const title = args.title?.trim();
    if (!title || /[\r\n]/.test(title)) return "Give the pull request a title, on one line.";
    const base = short((args.base ?? r.baseRef).trim());
    if (!(await refExists(r.path, `refs/remotes/origin/${base}`))) return `There is no branch "${base}" on origin to open the pull request into.`;
    const p = await this.plan(r);
    if (typeof p === "string") return p;
    if (p.remote === base) return `The pull request would go from ${base} into itself. Commit on a branch of its own first.`;
    if (p.dropped.length) return diverged(p);
    if (!(await git(r.path, "rev-list", "--max-count=1", `origin/${base}..${p.head}`))) return `${p.branch} has no commits that ${base} lacks: there is nothing to open a pull request for.${uncommittedNote(p)}`;
    const open = p.theirs && p.tracks ? await this.d.github.pr(r.path, p.branch) : null;
    if (open?.state === "OPEN") return `${r.name} already has an open pull request from this branch: ${open.url}. Use Push to add commits to it.`;
    const pushes = !p.theirs || p.ours.length > 0;
    const answer = await this.d.ask(
      chat.id,
      {
        tool: "CreatePr",
        input: {
          description: `${pushes ? `Push ${p.remote} and open` : "Open"} a ${args.draft ? "draft " : ""}pull request in ${r.name} into ${base}: ${title}`,
          details: [...(pushes ? [planText(p, false), ""] : []), `Pull request: ${p.remote} into ${base}${args.draft ? " (draft)" : ""}`, `Title: ${title}`, "", args.body.trim()].join("\n"),
        },
        reason: why(pushes ? p : { ...p, hook: undefined }),
        once: true,
      },
      signal,
    );
    if (answer === "deny") return DENIED.replace("nothing was pushed", "nothing was pushed or opened");
    const moved = await this.changed(r, p);
    if (moved) return moved;
    if (pushes) await this.send(r, p, false);
    let pr: { number: number; url: string };
    try {
      pr = await this.d.github.createPr(r.path, { head: p.remote, base, title, body: args.body, ...(args.draft ? { draft: true } : {}) });
    } catch (e) {
      return `${pushes ? `Pushed ${p.branch} to origin/${p.remote}, but the` : "The"} pull request could not be opened: ${(e as Error).message}`;
    }
    this.log(f, chat, `Opened ${args.draft ? "draft " : ""}PR #${pr.number} in ${r.name} from ${p.remote} into ${base} (asked by the agent): ${pr.url}`);
    return `Opened pull request #${pr.number}: ${pr.url}${uncommittedNote(p)}`;
  }

  /** What a push of the worktree would do, or why there can be none. */
  private async plan(r: FeatureRepo): Promise<Plan | string> {
    const branch = await git(r.path, "branch", "--show-current");
    if (!branch) return `${r.name} has no branch checked out (a detached HEAD, or a rebase under way), so there is nothing to push.`;
    const kept = await protectedBranches(r);
    if (kept.has(branch)) return `${branch} is a branch that pull requests go into: agents may not push to it. Commit on the feature's own branch (${r.branch}).`;
    // A branch cut from origin/main tracks it: such a push goes to the branch's own name, never to main.
    const tracked = await pushedName(r.path, branch);
    const remote = kept.has(tracked) ? branch : tracked;
    const url = await git(r.path, "remote", "get-url", "--push", "origin").catch(() => "");
    if (!url) return `${r.name} has no remote called origin to push to.`;
    const head = await git(r.path, "rev-parse", "HEAD");
    const theirs = (await git(r.path, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${remote}`).catch(() => "")) || undefined;
    const commits = async (...range: string[]) => (await git(r.path, "log", "--format=%h %s (%an)", ...range)).split("\n").filter(Boolean);
    const hook = resolve(r.path, await git(r.path, "rev-parse", "--git-path", "hooks/pre-push"));
    return {
      branch,
      head,
      remote,
      tracks: tracked === remote,
      url: withoutLogin(url),
      ...(theirs ? { theirs } : {}),
      // Not on origin yet: what none of origin's branches has.
      ours: theirs ? await commits(`${theirs}..${head}`) : await commits(head, "--not", "--remotes=origin"),
      dropped: theirs ? await commits(`${head}..${theirs}`) : [],
      uncommitted: (await git(r.path, "status", "--porcelain")).split("\n").filter(Boolean).length,
      ...(existsSync(hook) ? { hook } : {}),
    };
  }

  /** While the user was reading, the agent (or a subagent) may have moved the branch: what they allowed is what goes out. */
  private async changed(r: FeatureRepo, p: Plan): Promise<string | undefined> {
    const now = await this.plan(r);
    if (typeof now === "string") return now;
    const same = now.head === p.head && now.branch === p.branch && now.remote === p.remote && now.url === p.url && (now.hook ?? "") === (p.hook ?? "");
    return same ? undefined : `${r.name} changed while the user was asked (it was ${p.branch} at ${p.head.slice(0, 9)}), so nothing was pushed. Call the tool again when you are done changing it.`;
  }

  private async send(r: FeatureRepo, p: Plan, force: boolean): Promise<void> {
    // The lease names the commit the user saw being dropped: a background fetch cannot quietly renew it.
    if (force) await gitLong(r.path, "push", "-u", `--force-with-lease=refs/heads/${p.remote}:${p.theirs}`, "origin", `refs/heads/${p.branch}:refs/heads/${p.remote}`);
    else await gitLong(r.path, "push", "-u", "origin", `refs/heads/${p.branch}:refs/heads/${p.remote}`);
  }

  private log(f: Feature, chat: Chat, text: string): void {
    appendLog(f.folder, { from: chat.repo ?? "feature", text });
  }
}

/** The branches PRs go into, by name: never pushed to. */
async function protectedBranches(r: FeatureRepo): Promise<Set<string>> {
  const def = await defaultBaseRef(r.path).catch(() => "");
  return new Set(["main", "master", short(r.baseRef), ...(def.startsWith("origin/") ? [short(def)] : []), ...(r.fromTag ? [r.fromTag.target, short(r.fromTag.defaultBase)] : [])]);
}

const uncommittedNote = (p: Plan) => (p.uncommitted ? ` ${plural(p.uncommitted, "uncommitted file")} in the worktree ${p.uncommitted === 1 ? "is" : "are"} not part of it.` : "");

const diverged = (p: Plan) =>
  `origin/${p.remote} has ${plural(p.dropped.length, "commit")} that ${p.branch} lacks:\n${listed(p.dropped).join("\n")}\nNothing was pushed. Merge or rebase onto them; or, if you rewrote the branch on purpose (a rebase), call Push with force: the user sees which commits it drops.`;

const why = (p: Plan, always?: string) =>
  [
    "Superconductor would do this with your own git and gh logins, outside the agent's sandbox.",
    p.hook ? `The repo's pre-push hook (${p.hook}) runs too, also outside the sandbox, so it asks every time.` : "",
    always ?? "",
  ]
    .filter(Boolean)
    .join(" ");

function planText(p: Plan, force: boolean): string {
  return [
    `${force ? "Force-push" : "Push"} ${p.branch} at ${p.head.slice(0, 9)}`,
    `to ${p.remote} on ${p.url}${p.theirs ? "" : " (a new branch)"}`,
    ...(p.ours.length ? ["", `${plural(p.ours.length, "commit")}:`, ...listed(p.ours)] : []),
    ...(force ? ["", `Dropped from origin (${plural(p.dropped.length, "commit")}):`, ...listed(p.dropped)] : []),
  ].join("\n");
}
