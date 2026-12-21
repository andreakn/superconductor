// Hand-overs: work Superconductor gives a repo's chat on its own (a revision: Copilot's comments, failing CI, a
// reviewer's comments; autopilot's merge-conflict, requested-changes and verifier fixes), without the central chat
// or the user asking. The repo chat may commit, push and reply on PR threads; the central chat saw none of it and
// found the commit on disk by accident. So the head of the repo's worktree is remembered at the hand-over, and when
// the repo chat's turn ends the central chat is told what came of it (commits, pushed or not, its last reply).
import { git } from "./run.ts";

export type Handover = {
  chatId: string;
  featureId: string;
  repo: string;
  /** The repo's worktree and branch. */
  path: string;
  branch: string;
  /** What the chat was asked to do, for the notice: "answer Copilot's comment on PR #741". */
  what: string;
  /** HEAD of the worktree when it was handed over ("" when it could not be read). */
  head: string;
};

export type Outcome = {
  commits: { sha: string; subject: string }[];
  /** How many of the new commits no remote branch has yet. */
  unpushed: number;
  /** The repo chat's last reply. */
  lastReply?: string;
};

/**
 * The hand-overs whose repo chat has not finished its turn yet, by chat. `save` is told the open ones whenever they
 * change, so they outlive a quit (Chats keeps them in each hall's pending.json); `load` puts them back on start.
 */
export class Handovers {
  private open = new Map<string, Handover>();

  private save?: (open: Handover[]) => void;

  constructor(save?: (open: Handover[]) => void) {
    this.save = save;
  }

  /** Remembers where the repo's worktree stands; call before the message goes to the chat. */
  async track(h: Omit<Handover, "head">): Promise<void> {
    const head = await git(h.path, "rev-parse", "HEAD").catch(() => "");
    this.open.set(h.chatId, { ...h, head });
    this.save?.(this.toJSON());
  }

  /** The hand-over of a chat whose turn ended (it is forgotten: one notice per hand-over). */
  finish(chatId: string): Handover | undefined {
    const h = this.open.get(chatId);
    if (!this.open.delete(chatId)) return undefined;
    this.save?.(this.toJSON());
    return h;
  }

  /** Puts back hand-overs that were open when Superconductor quit (one already open for the chat wins). */
  load(list: Handover[]): void {
    for (const h of list) if (h?.chatId && !this.open.has(h.chatId)) this.open.set(h.chatId, h);
    this.save?.(this.toJSON());
  }

  /** The open hand-overs, as saved. */
  toJSON(): Handover[] {
    return [...this.open.values()];
  }

  has(chatId: string): boolean {
    return this.open.has(chatId);
  }
}

const MAX_COMMITS = 5;

/** The commits the worktree got since the hand-over. */
export async function outcomeOf(h: Handover, lastReply?: string): Promise<Outcome> {
  if (!h.head) return { commits: [], unpushed: 0, ...(lastReply ? { lastReply } : {}) };
  const out = await git(h.path, "log", `--max-count=${MAX_COMMITS}`, "--format=%h%x1f%s", `${h.head}..HEAD`).catch(() => "");
  const commits = out
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [sha, subject = ""] = l.split("\x1f");
      return { sha, subject };
    });
  const unpushed = commits.length ? (await git(h.path, "rev-list", "--count", `${h.head}..HEAD`, "--not", "--remotes").catch(() => "")) : "0";
  return { commits, unpushed: Number(unpushed) || 0, ...(lastReply ? { lastReply } : {}) };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** What the central chat is told when a repo chat has finished a hand-over: short, with where to read more. */
/** `cutShort`: the repo chat's turn ended because Superconductor quit, not because it was done (told after the restart). */
export function handoverNotice(h: Handover, o: Outcome, tools: { getRepoChat: string; messageRepoChat: string }, opts: { cutShort?: boolean } = {}): string {
  const changed = o.commits.length
    ? `${o.commits.length === MAX_COMMITS ? `${MAX_COMMITS}+` : o.commits.length} new commit${o.commits.length === 1 ? "" : "s"} on ${h.branch} (${o.unpushed ? `${o.unpushed} not pushed yet` : "pushed"}): ${o.commits.map((c) => `${c.sha} ${clip(c.subject, 80)}`).join("; ")}`
    : "no new commits";
  const reply = o.lastReply?.trim().split("\n").find((l) => l.trim());
  return [
    opts.cutShort
      ? `Superconductor: the ${h.repo} chat was working on a task Superconductor gave it on its own, not you or the user: ${h.what}; its turn was cut short when Superconductor quit, so it may not have finished it.`
      : `Superconductor: the ${h.repo} chat has finished a task Superconductor gave it on its own, not you or the user: ${h.what}.`,
    `Result: ${changed}.${reply ? ` Its last reply: "${clip(reply.trim(), 240)}"` : ""}`,
    `It may also have replied on PR threads. Read the whole of it with ${tools.getRepoChat} (repo "${h.repo}"); steer it with ${tools.messageRepoChat}. If this is not what you or the user wanted, say so before building on it.`,
  ].join("\n");
}
