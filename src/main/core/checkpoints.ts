// Checkpoints: a hidden commit of a worktree at the end of every agent turn, so a chat can be rewound to a turn
// and a feature forked at one. Each is a commit of the worktree as it was (tracked and untracked files, ignored
// ones left out) whose parent is HEAD at that moment, kept on refs/devtools/turns/<chatId>/<n>: never a branch,
// never pushed, never in a PR. Taken through a temporary index (GIT_INDEX_FILE), so the real index, the branch
// and HEAD are never touched. Plain git through execFile (core/run.ts): the same on macOS, Windows and Linux.
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Feature } from "../../shared/types.ts";
import { git, run } from "./run.ts";

/** Where turn checkpoints live in a repo: under refs/, outside refs/heads and refs/tags (no branch, never pushed). */
export const TURN_REFS = "refs/devtools/turns";
export const turnRef = (chatId: string, n: number) => `${TURN_REFS}/${chatId}/${n}`;

/** Who the hidden commits are by: fixed, so a machine without git's user.name/user.email can still take them. */
const IDENTITY = {
  GIT_AUTHOR_NAME: "Turn checkpoint",
  GIT_AUTHOR_EMAIL: "checkpoint@devtools.invalid",
  GIT_COMMITTER_NAME: "Turn checkpoint",
  GIT_COMMITTER_EMAIL: "checkpoint@devtools.invalid",
};

/** One saved turn of a chat in a worktree's repo: `sha` the checkpoint commit, `parent` HEAD at that turn. */
export type Checkpoint = { n: number; sha: string; parent: string; at: string };

/**
 * Saves the worktree as it is now as checkpoint `n` of the chat and returns its commit. The temporary index starts
 * as a copy of the real one (its file stamps spare `git add` from hashing every file again), or from HEAD when the
 * worktree has none yet; either way `git add -A` makes it the worktree's content.
 */
export async function snapshot(worktree: string, chatId: string, n: number): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "turn-"));
  const index = join(dir, "index");
  try {
    const env = { GIT_INDEX_FILE: index, ...IDENTITY };
    const real = await git(worktree, "rev-parse", "--path-format=absolute", "--git-path", "index");
    if (existsSync(real)) copyFileSync(real, index);
    else await run("git", ["read-tree", "HEAD"], worktree, env);
    await run("git", ["add", "-A"], worktree, env);
    const tree = (await run("git", ["write-tree"], worktree, env)).trim();
    const head = await git(worktree, "rev-parse", "HEAD");
    const sha = (await run("git", ["commit-tree", tree, "-p", head, "-m", `turn ${n}`], worktree, env)).trim();
    await git(worktree, "update-ref", turnRef(chatId, n), sha);
    return sha;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The chat's checkpoints in the worktree's repo, by turn. */
export async function list(worktree: string, chatId: string): Promise<Checkpoint[]> {
  const out = await git(worktree, "for-each-ref", "--format=%(refname)%09%(objectname)%09%(parent)%09%(creatordate:iso-strict)", `${TURN_REFS}/${chatId}/`);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [ref, sha, parent, at] = line.split("\t");
      return { n: Number(ref.slice(ref.lastIndexOf("/") + 1)), sha, parent: parent.split(" ")[0], at };
    })
    .filter((c) => Number.isInteger(c.n))
    .sort((a, b) => a.n - b.n);
}

/** Checkpoint `n` of the chat in the worktree's repo, if there is one. */
export async function find(worktree: string, chatId: string, n: number): Promise<Checkpoint | undefined> {
  return (await list(worktree, chatId)).find((c) => c.n === n);
}

/**
 * Why the worktree cannot go back to a checkpoint, or null when it can: going back resets the branch to the
 * checkpoint's parent, so the commits made since would go, and those already pushed (on the branch's upstream,
 * or on origin's branch of the same name) must never be rewritten.
 */
export async function refusal(worktree: string, snap: string): Promise<string | null> {
  const parent = await git(worktree, "rev-parse", `${snap}^`);
  const since = Number(await git(worktree, "rev-list", "--count", `${parent}..HEAD`));
  if (!since) return null;
  const remote = await remoteOf(worktree);
  if (!remote) return null;
  const unpushed = Number(await git(worktree, "rev-list", "--count", `${parent}..HEAD`, `^${remote}`));
  const pushed = since - unpushed;
  return pushed > 0
    ? `${pushed} commit${pushed === 1 ? "" : "s"} made since that turn ${pushed === 1 ? "is" : "are"} already pushed (${remote}): going back would rewrite pushed history.`
    : null;
}

/** The branch's counterpart on its remote: its upstream, else origin's branch of the same name; none if neither. */
async function remoteOf(worktree: string): Promise<string | null> {
  try {
    return await git(worktree, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}");
  } catch {
    const branch = await git(worktree, "branch", "--show-current").catch(() => "");
    if (!branch) return null;
    const ref = `refs/remotes/origin/${branch}`;
    return git(worktree, "rev-parse", "--verify", "--quiet", ref).then(
      () => ref,
      () => null,
    );
  }
}

/**
 * Puts the worktree back as it was at a checkpoint: the branch at the checkpoint's parent, and the files as they were
 * then, as uncommitted changes again (untracked files untracked, deleted ones deleted). Untracked files made since are
 * removed; ignored files (.env, node_modules, build output) are left alone. Check `refusal` first.
 */
export async function restore(worktree: string, snap: string): Promise<void> {
  const parent = await git(worktree, "rev-parse", `${snap}^`);
  await git(worktree, "reset", "--hard", "--quiet", parent);
  // Before the files come back: the snapshot's untracked files are untracked again afterwards, and must stay.
  await git(worktree, "clean", "-fdq");
  await applyTree(worktree, snap);
}

/** Lays a checkpoint's files over a clean worktree at its parent, as uncommitted changes. */
export async function applyTree(worktree: string, snap: string): Promise<void> {
  await git(worktree, "read-tree", "-u", "--reset", snap);
  // The index back to HEAD: what the checkpoint changed shows as changes again, not staged.
  await git(worktree, "reset", "--quiet");
}

/** Deletes the chat's checkpoints in the worktree's repo: all of them, or those after turn `after`. */
export async function drop(worktree: string, chatId: string, after?: number): Promise<number> {
  const out = await git(worktree, "for-each-ref", "--format=%(refname)", `${TURN_REFS}/${chatId}/`);
  const refs = out.split("\n").filter((ref) => ref && (after === undefined || Number(ref.slice(ref.lastIndexOf("/") + 1)) > after));
  for (const ref of refs) await git(worktree, "update-ref", "-d", ref);
  return refs.length;
}

/** Gives another chat the same checkpoints (a forked chat keeps its turns), those of turns `ns`. */
export async function copy(worktree: string, fromChat: string, toChat: string, ns: Iterable<number>): Promise<void> {
  const keep = new Set(ns);
  for (const c of await list(worktree, fromChat)) if (keep.has(c.n)) await git(worktree, "update-ref", turnRef(toChat, c.n), c.sha);
}

/** Deletes these chats' checkpoints in the feature's repos (it is archived or deleted): they never outlive it. Failures are ignored. */
export async function dropTurns(f: Pick<Feature, "repos" | "dropped">, chatIds: string[]): Promise<void> {
  const roots = new Set([...f.repos, ...(f.dropped ?? [])].map((r) => r.source).filter((p) => existsSync(p)));
  for (const root of roots) for (const id of chatIds) await drop(root, id).catch(() => {});
}
