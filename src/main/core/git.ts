import { git, gitLong } from "./run.ts";

/** The top of the work tree containing `path`, or null if it is not in a git repo. */
export async function repoRoot(path: string): Promise<string | null> {
  try {
    return await git(path, "rev-parse", "--show-toplevel");
  } catch {
    return null;
  }
}

export async function hasRemote(root: string, remote = "origin"): Promise<boolean> {
  const remotes = (await git(root, "remote")).split("\n");
  return remotes.includes(remote);
}

/** "origin/main" when there is an origin with a default branch, else the current local branch. */
export async function defaultBaseRef(root: string): Promise<string> {
  if (await hasRemote(root)) {
    try {
      return await git(root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD");
    } catch {
      for (const b of ["main", "master"]) {
        if (await refExists(root, `refs/remotes/origin/${b}`)) return `origin/${b}`;
      }
    }
  }
  const current = await git(root, "branch", "--show-current");
  return current || "HEAD";
}

export async function refExists(root: string, ref: string): Promise<boolean> {
  try {
    await git(root, "rev-parse", "--verify", "--quiet", ref);
    return true;
  } catch {
    return false;
  }
}

export const branchExists = (root: string, branch: string) => refExists(root, `refs/heads/${branch}`);

export async function fetchOrigin(root: string): Promise<void> {
  if (await hasRemote(root)) await gitLong(root, "fetch", "origin", "--prune");
}

/** The repo's shared .git directory (the same for every worktree). */
export async function commonGitDir(root: string): Promise<string> {
  return git(root, "rev-parse", "--path-format=absolute", "--git-common-dir");
}

export async function addWorktree(root: string, path: string, branch: string, baseRef: string): Promise<void> {
  // --no-track: the new branch must not track origin/main, or `git push` would push to main.
  await gitLong(root, "worktree", "add", "--no-track", "-b", branch, path, baseRef);
}

export async function addWorktreeForBranch(root: string, path: string, branch: string): Promise<void> {
  await gitLong(root, "worktree", "add", path, branch);
}

export async function removeWorktree(root: string, path: string): Promise<void> {
  await git(root, "worktree", "remove", "--force", path);
  await git(root, "worktree", "prune");
}

/** Whether the checked-out branch has an upstream (has been pushed). */
export async function hasUpstream(path: string): Promise<boolean> {
  try {
    await git(path, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}");
    return true;
  } catch {
    return false;
  }
}

export async function renameBranch(path: string, from: string, to: string): Promise<void> {
  await git(path, "check-ref-format", "--branch", to);
  await git(path, "branch", "-m", from, to);
}

/** A new branch from `baseRef` in an existing worktree; --no-track, as in addWorktree. */
export async function switchToNewBranch(path: string, branch: string, baseRef: string): Promise<void> {
  await git(path, "check-ref-format", "--branch", branch);
  await git(path, "switch", "--no-track", "-c", branch, baseRef);
}

export async function deleteBranch(root: string, branch: string): Promise<void> {
  await git(root, "branch", "-D", branch);
}

/** A worktree of the repo, from `git worktree list --porcelain`. */
export type WorktreeInfo = { path: string; branch?: string; main: boolean; locked: boolean };

export async function worktrees(root: string): Promise<WorktreeInfo[]> {
  const out = await git(root, "worktree", "list", "--porcelain");
  return out
    .split(/\n\n+/)
    .filter((b) => b.trim())
    .map((block, i) => {
      const lines = block.split("\n");
      const path = lines.find((l) => l.startsWith("worktree "))!.slice(9);
      const branch = lines.find((l) => l.startsWith("branch refs/heads/"))?.slice(18);
      // The first entry is always the main working tree.
      return { path, ...(branch ? { branch } : {}), main: i === 0 && !lines.includes("bare"), locked: lines.some((l) => l === "locked" || l.startsWith("locked ")) };
    });
}

/** Where `branch` is checked out on this machine (another worktree, or the main checkout), if anywhere. */
export async function worktreeOf(root: string, branch: string): Promise<WorktreeInfo | undefined> {
  return (await worktrees(root)).find((w) => w.branch === branch);
}

/** Moves a worktree (with its uncommitted work and ignored files) to `to`. */
export async function moveWorktree(root: string, from: string, to: string): Promise<void> {
  await git(root, "worktree", "move", from, to);
}

/**
 * Points a worktree and the repo's record of it at each other again after its folder was moved without git
 * (its feature folder renamed, which `git worktree move` cannot do across volumes): `git worktree repair
 * <new path>`, run in the main checkout.
 */
export async function repairWorktree(root: string, path: string): Promise<void> {
  await git(root, "worktree", "repair", path);
}

/** Local and origin branches whose name contains `query` (all when empty), newest first. */
export async function branchesLike(root: string, query: string, limit = 30): Promise<{ branch: string; local: boolean; remote: boolean; date: string; subject: string }[]> {
  const out = await git(root, "for-each-ref", "--sort=-committerdate", "--format=%(refname)%09%(committerdate:iso-strict)%09%(subject)", "refs/heads", "refs/remotes/origin");
  const q = query.trim().toLowerCase();
  const byName = new Map<string, { branch: string; local: boolean; remote: boolean; date: string; subject: string }>();
  for (const line of out.split("\n").filter(Boolean)) {
    const [ref, date, ...subject] = line.split("\t");
    const local = ref.startsWith("refs/heads/");
    const branch = local ? ref.slice(11) : ref.slice(20);
    if (!branch || branch === "HEAD" || (q && !branch.toLowerCase().includes(q))) continue;
    const had = byName.get(branch);
    if (had) {
      had.local ||= local;
      had.remote ||= !local;
    } else byName.set(branch, { branch, local, remote: !local, date, subject: subject.join("\t") });
  }
  return [...byName.values()].slice(0, limit);
}

/** Tags whose name contains `query` (any case), newest first, at most `limit`. */
export async function tagsLike(root: string, query: string, limit = 15): Promise<{ name: string; date: string; subject: string }[]> {
  const out = await git(root, "tag", "--list", "--sort=-creatordate", "--format=%(refname:short)%09%(creatordate:iso-strict)%09%(subject)");
  const q = query.trim().toLowerCase();
  const tags: { name: string; date: string; subject: string }[] = [];
  for (const line of out.split("\n").filter(Boolean)) {
    const [name, date, ...subject] = line.split("\t");
    if (!name || (q && !name.toLowerCase().includes(q))) continue;
    tags.push({ name, date: date ?? "", subject: subject.join("\t") });
    if (tags.length >= limit) break;
  }
  return tags;
}

/** Fetches origin's tags (and branches), when there is an origin. */
export async function fetchTags(root: string): Promise<void> {
  if (await hasRemote(root)) await gitLong(root, "fetch", "--quiet", "--tags", "origin");
}

/** Whether `a` is in `b`'s history (false when either is unknown). */
export async function isAncestor(root: string, a: string, b: string): Promise<boolean> {
  try {
    await git(root, "merge-base", "--is-ancestor", a, b);
    return true;
  } catch {
    return false;
  }
}

/** "origin/main" → "main" */
export const shortBranch = (ref: string) => ref.replace(/^origin\//, "");
