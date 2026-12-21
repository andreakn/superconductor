// What a workspace has changed compared with its base: committed, staged,
// unstaged and untracked, like a PR would show once everything is committed.
import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { FileChange, FileStatus, WorkspaceChanges } from "../../shared/diff.ts";
import { DEFAULT_RUN_TIMEOUT_MS, git, noPromptEnv, run } from "./run.ts";

const MAX_TEXT_BYTES = 1024 * 1024;

/**
 * Where the branch left its base: what its changes are compared with. Once
 * the branch has been merged with a merge commit, its tip is part of the
 * base and that point is the tip itself (nothing to show); then it is where
 * the branch left the base as it was before that merge (the merge's first
 * parent), so the Changes view still shows what the PR brought in. A branch
 * with no commits of its own is part of the base too, but no merge brought
 * it in (every later merge on the base's line already has it in its first
 * parent), so it is left alone: being behind the base is not a change.
 */
export async function mergeBase(wsPath: string, baseRef: string): Promise<string> {
  let base: string;
  try {
    base = await git(wsPath, "merge-base", "HEAD", baseRef);
  } catch {
    return baseRef;
  }
  const head = await git(wsPath, "rev-parse", "HEAD").catch(() => "");
  if (!head || base !== head) return base;
  // Only merges on the base's own line (first parents) can have brought the branch in: a merge of the
  // base into someone else's branch, later merged, also descends from HEAD but brought in nothing of ours.
  const merges = (await git(wsPath, "rev-list", "--first-parent", "--ancestry-path", "--merges", "--reverse", `HEAD..${baseRef}`).catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .slice(0, 50);
  for (const m of merges) {
    const inFirstParent = await git(wsPath, "merge-base", "--is-ancestor", "HEAD", `${m}^1`).then(
      () => true,
      () => false,
    );
    if (!inFirstParent) return git(wsPath, "merge-base", "HEAD", `${m}^1`).catch(() => base);
  }
  return base;
}

export async function changes(wsPath: string, baseRef: string): Promise<WorkspaceChanges> {
  const base = await mergeBase(wsPath, baseRef);
  const [files, untracked] = await Promise.all([
    diffFiles(wsPath, base),
    git(wsPath, "ls-files", "--others", "--exclude-standard", "-z"),
  ]);
  for (const path of untracked.split("\0").filter(Boolean)) {
    const text = await readText(join(wsPath, path));
    files.push({
      path,
      status: "untracked",
      additions: text === null ? 0 : lineCount(text),
      deletions: 0,
      binary: text === null,
    });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { base, baseRef, files };
}

/** The files `git diff <revs>` changes (one rev: against the worktree; two: between them), with line counts. */
export async function diffFiles(wsPath: string, ...revs: string[]): Promise<FileChange[]> {
  const [nameStatus, numstat] = await Promise.all([
    git(wsPath, "diff", "--name-status", "-z", "-M", ...revs),
    git(wsPath, "diff", "--numstat", "-z", "-M", ...revs),
  ]);
  const counts = parseNumstat(numstat);
  const files: FileChange[] = [];
  const t = nameStatus.split("\0");
  for (let i = 0; i < t.length - 1; ) {
    const code = t[i++];
    if (!code) continue;
    if (code.startsWith("R") || code.startsWith("C")) {
      const oldPath = t[i++];
      const path = t[i++];
      const c = counts.get(path) ?? { additions: 0, deletions: 0, binary: false };
      files.push({ path, oldPath, status: "renamed", ...c });
    } else {
      const path = t[i++];
      const c = counts.get(path) ?? { additions: 0, deletions: 0, binary: false };
      files.push({ path, status: STATUS[code[0]] ?? "modified", ...c });
    }
  }
  return files;
}

/** A unified diff for one file (empty for binary files). */
export async function filePatch(wsPath: string, base: string, file: FileChange): Promise<string> {
  if (file.binary) return "";
  if (file.status === "untracked") {
    const text = (await readText(join(wsPath, file.path))) ?? "";
    const lines = text.split("\n");
    if (lines.at(-1) === "") lines.pop();
    return [
      `diff --git a/${file.path} b/${file.path}`,
      "new file mode 100644",
      "--- /dev/null",
      `+++ b/${file.path}`,
      `@@ -0,0 +1,${lines.length} @@`,
      ...lines.map((l) => `+${l}`),
      "",
    ].join("\n");
  }
  const paths = file.oldPath ? [file.oldPath, file.path] : [file.path];
  // Not trimmed: a patch can end in a blank context line (" "), which belongs to its last hunk.
  return run("git", ["diff", "-M", base, "--", ...paths], wsPath);
}

/**
 * Reverts one hunk of a file's diff in the worktree (`git apply -R`, not the
 * index): the hunk at `index`, which must still have the header the user saw.
 * Both file headers name the current path, so a renamed file keeps its new
 * name; a new file's only hunk keeps its "new file" header, so reverting it
 * deletes the file. If git cannot apply it, the file is left as it was.
 */
export async function discardHunk(wsPath: string, base: string, file: FileChange, header: string, index: number): Promise<void> {
  if (file.binary) throw new Error("A binary file has no hunks to discard.");
  if (file.status === "deleted") throw new Error("A deleted file cannot be discarded a hunk at a time.");
  const patch = await filePatch(wsPath, base, file);
  const lines = patch.split("\n");
  const starts = lines.flatMap((l, i) => (l.startsWith("@@ ") ? [i] : []));
  const at = starts[index];
  if (at === undefined || lines[at]!.replace(/\r$/, "") !== header.replace(/\r$/, "")) throw new Error("The diff has changed; look again.");
  // The hunk's raw lines, "\ No newline at end of file" included, up to the next hunk (or the patch's end).
  const hunk = lines.slice(at, starts[index + 1] ?? lines.length);
  while (hunk.length > 1 && hunk.at(-1) === "") hunk.pop();
  const head = lines.slice(0, starts[0]);
  const isNew = /^@@ -0,0 /.test(header) && head.some((l) => l.startsWith("new file mode"));
  const a = gitPath(`a/${file.path}`);
  const b = gitPath(`b/${file.path}`);
  const fileHeader = isNew
    ? [`diff --git ${a} ${b}`, head.find((l) => l.startsWith("new file mode"))!, "--- /dev/null", `+++ ${b}`]
    : [`diff --git ${a} ${b}`, `--- ${a}`, `+++ ${b}`];
  await gitApplyReverse(wsPath, [...fileHeader, ...hunk, ""].join("\n"));
}

/** A path as a patch header names it: C-quoted, as git does, when it has a quote, backslash or control character. */
function gitPath(p: string): string {
  if (!/["\\\x00-\x1f]/.test(p)) return p;
  const esc: Record<string, string> = { '"': '\\"', "\\": "\\\\", "\t": "\\t", "\n": "\\n", "\r": "\\r" };
  return `"${p.replace(/["\\\x00-\x1f]/g, (c) => esc[c] ?? `\\${c.charCodeAt(0).toString(8).padStart(3, "0")}`)}"`;
}

/** `git apply -R` on the worktree with the patch on stdin (no shell, no temp file). */
function gitApplyReverse(wsPath: string, patch: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile("git", ["apply", "-R", "--whitespace=nowarn", "-"], { cwd: wsPath, windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: DEFAULT_RUN_TIMEOUT_MS, env: noPromptEnv() }, (err, _out, stderr) => {
      if (err) reject(new Error(`Could not discard the change: ${String(stderr).trim() || err.message}`));
      else resolve();
    });
    child.stdin?.on("error", () => {}); // git may exit before reading it all: its error is the one to report
    child.stdin?.end(patch);
  });
}

/** Every change as one patch, for Claude. */
export async function fullPatch(wsPath: string, baseRef: string, only?: string): Promise<string> {
  const c = await changes(wsPath, baseRef);
  const files = only ? c.files.filter((f) => f.path === only || f.oldPath === only) : c.files;
  const parts = await Promise.all(
    files.map(async (f) => (f.binary ? `Binary file ${f.path} (${f.status})` : (await filePatch(wsPath, c.base, f)).replace(/\n$/, ""))),
  );
  return parts.join("\n");
}

const STATUS: Record<string, FileStatus> = { A: "added", M: "modified", D: "deleted", T: "modified" };

function parseNumstat(out: string): Map<string, { additions: number; deletions: number; binary: boolean }> {
  const m = new Map<string, { additions: number; deletions: number; binary: boolean }>();
  const t = out.split("\0");
  for (let i = 0; i < t.length; i++) {
    const parts = t[i].split("\t");
    if (parts.length < 3) continue;
    const [a, d, p] = parts;
    // Renames: "a\td\t" followed by old and new path as separate fields.
    const path = p === "" ? (i += 2, t[i]) : p;
    m.set(path, { additions: a === "-" ? 0 : Number(a), deletions: d === "-" ? 0 : Number(d), binary: a === "-" });
  }
  return m;
}

/** The file's text, or null when it is binary or too big to show. */
async function readText(file: string): Promise<string | null> {
  try {
    if ((await stat(file)).size > MAX_TEXT_BYTES) return null;
    const buf = await readFile(file);
    if (buf.subarray(0, 8000).includes(0)) return null;
    return buf.toString("utf8");
  } catch {
    return null;
  }
}

function lineCount(text: string): number {
  if (!text) return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}
