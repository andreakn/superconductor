// A repo's commits for the Commits tab: the branch's own, then the latest on its base, each with its diff.
import type { Commit, FileChange } from "../../shared/diff.ts";
import { diffFiles, mergeBase } from "./diff.ts";
import { git } from "./run.ts";

/** How many of the base's commits are shown under the branch's own. */
const BASE_COMMITS = 30;
/** At most this many of the branch's own. */
const MAX_OWN = 200;
/** Git's empty tree: what a root commit is compared with. */
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

export async function listCommits(wsPath: string, baseRef: string): Promise<Commit[]> {
  const base = await mergeBase(wsPath, baseRef);
  const [ownOut, unpushedOut] = await Promise.all([
    git(wsPath, "rev-list", `--max-count=${MAX_OWN}`, `${base}..HEAD`).catch(() => ""),
    // Not on any remote branch: GitHub does not have them (yet).
    git(wsPath, "rev-list", `--max-count=${MAX_OWN + BASE_COMMITS}`, "HEAD", "--not", "--remotes").catch(() => ""),
  ]);
  const own = new Set(ownOut.split("\n").filter(Boolean));
  const unpushed = new Set(unpushedOut.split("\n").filter(Boolean));
  const out = await git(wsPath, "log", `--max-count=${own.size + BASE_COMMITS}`, "--format=%H%x1f%h%x1f%an%x1f%aI%x1f%P%x1f%B%x1e", "HEAD");
  return out
    .split("\x1e")
    .map((rec) => rec.replace(/^\n/, ""))
    .filter(Boolean)
    .map((rec) => {
      const [sha, short, author, date, parents, message = ""] = rec.split("\x1f");
      const nl = message.indexOf("\n");
      return {
        sha,
        short,
        author,
        date,
        subject: (nl < 0 ? message : message.slice(0, nl)).trim(),
        body: nl < 0 ? "" : message.slice(nl + 1).trim(),
        parents: parents.split(" ").filter(Boolean),
        own: own.has(sha),
        pushed: !unpushed.has(sha),
      };
    });
}

/** What a commit is compared with: its first parent (for a merge: what it brought in), or nothing. */
async function parentOf(wsPath: string, sha: string): Promise<string> {
  checkSha(sha);
  return git(wsPath, "rev-parse", "--verify", "--quiet", `${sha}^1`).catch(() => EMPTY_TREE);
}

export async function commitFiles(wsPath: string, sha: string): Promise<FileChange[]> {
  const files = await diffFiles(wsPath, await parentOf(wsPath, sha), sha);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export async function commitPatch(wsPath: string, sha: string, path: string): Promise<string> {
  const parent = await parentOf(wsPath, sha);
  const file = (await diffFiles(wsPath, parent, sha)).find((f) => f.path === path);
  if (!file || file.binary) return "";
  return git(wsPath, "diff", "-M", parent, sha, "--", ...(file.oldPath ? [file.oldPath, file.path] : [file.path]));
}

/** Only a hex object name reaches git (never an option or a revision expression). */
function checkSha(sha: string): void {
  if (!/^[0-9a-f]{4,64}$/.test(sha)) throw new Error(`Not a commit: ${sha}`);
}
