// Local files: the gitignored files (.env, *.local.*, …) a repo needs to run,
// copied from its main checkout into each new worktree. Which ones is up to
// patterns per repo, in the gitignore style:
//   .env*            no slash: matches the file name at any depth
//   config/app.json  with a slash: a path from the repo root
//   certs/           a trailing slash: everything inside that folder
//   **               any number of folders;  * ? {a,b} as usual
//   !pattern         leaves out what an earlier pattern matched
// Only files git ignores are copied: tracked ones are in every worktree, and
// untracked-but-not-ignored ones are someone's work in progress, which would
// show up as changes in the feature.
//
// Kept in step both ways: each copy's content hash at the last sync is the
// feature's baseline (FeatureRepo.localBase). A file whose main-checkout copy
// left the baseline changed there (offer it to the feature); one whose feature
// copy left it changed in the feature (offer it back to the main checkout,
// from where the other features are offered it in turn); both: a choice. A file
// with a baseline that is gone from one side was deleted there (offer the
// deletion to the other side, or the file back); one without a baseline that
// only the feature has was made there (offer it to the main checkout).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import type { LocalDrift } from "../../shared/types.ts";
import { git, noPromptEnv } from "./run.ts";

/** Used when a repo has no patterns of its own in the config. */
export const DEFAULT_LOCAL_FILES = [".env*", "*.local.*"];

/** Folders never searched: big, generated, or someone else's. */
const SKIP_DIRS = new Set([
  ".git", "node_modules", ".venv", "venv", "__pycache__", ".tox", "dist", "build", "out", "target",
  ".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", ".parcel-cache", ".gradle", ".idea", "vendor", "Pods", "DerivedData",
]);
const MAX_ENTRIES = 200_000;

/** One gitignore-style pattern as a regular expression over "/"-separated paths. */
export function patternToRegExp(pattern: string): RegExp {
  let p = pattern.trim();
  const dirOnly = p.endsWith("/");
  if (dirOnly) p = `${p.replace(/\/+$/, "")}/**`;
  const anchored = p.includes("/");
  p = p.replace(/^\//, "");
  let re = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "*" && p[i + 1] === "*") {
      // "**/" = zero or more folders; a trailing "**" = everything below
      if (p[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = p.indexOf("}", i);
      if (end < 0) re += "\\{";
      else {
        re += `(?:${p
          .slice(i + 1, end)
          .split(",")
          .map((s) => s.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*"))
          .join("|")})`;
        i = end;
      }
    } else re += c.replace(/[.+^$()|[\]\\/]/g, "\\$&");
  }
  return new RegExp(anchored ? `^${re}$` : `(?:^|/)${re}$`);
}

/** Whether a repo-relative path is selected by the patterns (later "!" patterns win over earlier ones). */
export function selector(patterns: string[]): (rel: string) => boolean {
  const rules = patterns
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith("#"))
    .map((p) => ({ negate: p.startsWith("!"), re: patternToRegExp(p.replace(/^!/, "")) }));
  return (rel) => {
    let hit = false;
    for (const r of rules) if (r.re.test(rel)) hit = !r.negate;
    return hit;
  };
}

/** The repo's gitignored files that the patterns select, as "/"-separated paths from the repo root. */
export async function findLocalFiles(root: string, patterns: string[]): Promise<string[]> {
  return (await scanLocalFiles(root, patterns)).copy;
}

/** What the patterns select: the gitignored files to copy, and untracked matches skipped because git does not ignore them. */
export async function scanLocalFiles(root: string, patterns: string[]): Promise<{ copy: string[]; notIgnored: string[] }> {
  const select = selector(patterns);
  if (!patterns.some((p) => p.trim() && !p.trim().startsWith("!") && !p.trim().startsWith("#"))) return { copy: [], notIgnored: [] };
  const tracked = new Set((await git(root, "ls-files", "-z")).split("\0"));
  const found: string[] = [];
  let seen = 0;
  // Asynchronous, so a big checkout scanned in the background never holds up the main process.
  const walk = async (dir: string, rel: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (e) {
      if (!rel) throw e; // the checkout itself: a failed scan, not an empty one
      return;
    }
    for (const e of entries) {
      if (++seen > MAX_ENTRIES) return;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(join(dir, e.name), r);
      } else if (e.isFile() && select(r) && !tracked.has(r)) {
        found.push(r);
      }
      // symlinks are left alone
    }
  };
  await walk(root, "");
  const ignored = await gitIgnored(root, found);
  return {
    copy: found.filter((f) => ignored.has(f)).sort(),
    notIgnored: found.filter((f) => !ignored.has(f)).sort(),
  };
}

/** Which of the paths git ignores (git check-ignore, fed through stdin); a tracked file never is. They need not exist. */
export function gitIgnored(root: string, paths: string[]): Promise<Set<string>> {
  if (!paths.length) return Promise.resolve(new Set());
  return new Promise((resolve, reject) => {
    const child = spawn("git", ["check-ignore", "-z", "--stdin"], { cwd: root, windowsHide: true, env: noPromptEnv() });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    // Exit 1 just means "none of them are ignored".
    child.on("close", (code) =>
      code === 0 || code === 1 ? resolve(new Set(out.split("\0").filter(Boolean))) : reject(new Error(`git check-ignore: ${err.trim()}`)),
    );
    child.stdin.end(`${paths.join("\0")}\0`);
  });
}

const nativePath = (root: string, rel: string) => join(root, rel.split("/").join(sep));

/**
 * Copies the files (repo-relative, "/"-separated) from one checkout to another, overwriting. Returns
 * the content hash of each file copied: the baseline both copies are in step with.
 */
export function copyLocalFiles(from: string, to: string, files: string[]): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const rel of files) {
    const src = nativePath(from, rel);
    if (!lstatSync(src).isFile()) continue;
    const dest = nativePath(to, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
    const h = hashFile(src);
    if (h) hashes[rel] = h;
  }
  return hashes;
}

/** A file's content hash (null: there is no such file, or it cannot be read). */
export function hashFile(path: string): string | null {
  try {
    return createHash("sha1").update(readFileSync(path)).digest("hex");
  } catch {
    return null;
  }
}

/** No file at that path, as `copyState` says it. */
const MISSING = "";

/**
 * One side's copy of a file: its content hash, MISSING when nothing is there, null when something is that
 * cannot be read. Only ENOENT counts as missing: an unreadable file must never pass for a deleted one.
 */
function copyState(root: string, rel: string): string | null {
  const path = nativePath(root, rel);
  try {
    lstatSync(path);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? MISSING : null;
  }
  return hashFile(path);
}

/**
 * Whether one of the folders a path is in is a symlink in that checkout. What is behind it is not a local
 * file of the checkout: the scan does not follow links, writing there would write somewhere else, and
 * git check-ignore fails on such a path, for every path it was asked about.
 */
export function behindLink(root: string, rel: string): boolean {
  const folders = rel.split("/").slice(0, -1);
  return folders.some((_, i) => {
    try {
      return lstatSync(nativePath(root, folders.slice(0, i + 1).join("/"))).isSymbolicLink();
    } catch {
      return false; // nothing there, or not to be read: no link that we know of
    }
  });
}

/**
 * Of a worktree's local files (`files`, as scanned there), those that are missing in the main checkout and
 * that git ignores in both: the ones that may be offered as deleted there or as made in the feature. Where
 * the main checkout does not ignore the path (or tracks it), sending the file would leave a change there.
 * A file whose folder is a symlink there is left out. Rejects when git cannot say: then nothing is known.
 */
export async function onlyInFeature(source: string, worktree: string, files: string[]): Promise<string[]> {
  const gone = files.filter((rel) => copyState(source, rel) === MISSING && !behindLink(source, rel));
  const [there, here] = await Promise.all([gitIgnored(source, gone), gitIgnored(worktree, gone)]);
  return gone.filter((rel) => there.has(rel) && here.has(rel));
}

/**
 * How a worktree's local files stand against the main checkout's, given the baseline of the last
 * sync (`base`) and the pairs the user chose to leave as they are (`kept`: path → "<source>:<feature>"
 * hashes). `files`: what the patterns select in the main checkout now; `here`: the files only the feature
 * has (see onlyInFeature); `settling`: the feature's setup is still making files, so new ones are not
 * offered yet. Returns the files out of step, and the baseline to keep (files found in step get theirs; one
 * gone on both sides loses it). The copy a deletion or a new file is about is always in `files` or `here`:
 * a file that is there but no longer selected, or tracked now, is not offered.
 */
export function localDrift(
  source: string,
  worktree: string,
  files: string[],
  base: Record<string, string> = {},
  kept: Record<string, string> = {},
  here: string[] = [],
  settling = false,
): { drift: LocalDrift[]; base: Record<string, string> } {
  const inMain = new Set(files);
  const inFeature = new Set(here);
  const drift: LocalDrift[] = [];
  const nextBase: Record<string, string> = {};
  for (const rel of [...new Set([...files, ...here, ...Object.keys(base)])].sort()) {
    const s = copyState(source, rel);
    const w = copyState(worktree, rel);
    const b: string | undefined = base[rel];
    if (s === MISSING && w === MISSING) continue;
    if (b) nextBase[rel] = b;
    if (s === null || w === null) continue;
    if (!(s === MISSING ? inFeature : inMain).has(rel)) continue;
    if (s === w) {
      nextBase[rel] = s;
      continue;
    }
    if (kept[rel] === `${s}:${w}`) continue;
    if (s === MISSING) {
      if (b) drift.push({ path: rel, change: "source-deleted", ...(w !== b ? { edited: true } : {}) });
      else if (!settling) drift.push({ path: rel, change: "feature-only" });
    } else if (w === MISSING) {
      drift.push(b ? { path: rel, change: "feature-deleted", ...(s !== b ? { edited: true } : {}) } : { path: rel, change: "new" });
    } else drift.push({ path: rel, change: !b ? "differs" : s === b ? "feature" : w === b ? "source" : "both" });
  }
  return { drift, base: nextBase };
}

/** The pair of hashes that "leave it as it is" remembers for a file (see localDrift's `kept`); null when a copy cannot be read now. */
export function keptPair(source: string, worktree: string, rel: string): string | null {
  const s = copyState(source, rel);
  const w = copyState(worktree, rel);
  return s === null || w === null ? null : `${s}:${w}`;
}

/** Deletes one checkout's copy of a file: the file only, never the folder it was in. */
export function deleteLocalFile(root: string, rel: string): void {
  unlinkSync(nativePath(root, rel));
}

/** The two copies of a file, for showing how they differ (null: missing on that side). */
export function localPair(source: string, worktree: string, rel: string): { source: string | null; feature: string | null } {
  const read = (p: string) => {
    try {
      return readFileSync(p, "utf8");
    } catch {
      return null;
    }
  };
  return { source: read(nativePath(source, rel)), feature: read(nativePath(worktree, rel)) };
}
