// Updating Superconductor = pulling its own git checkout, reinstalling if
// node_modules was not installed from the current package.json and lock file,
// and rebuilding. The caller restarts the app afterwards.
// The checkout can also be ahead of the running app without any pull (you
// pulled or committed in it by hand): then a rebuild and restart is the update.
// package-lock.json is the updater's own: `npm install` rewrites it whenever the
// local npm resolves the tree a little differently from the one that wrote it,
// so a change to it alone never blocks an update and is put back after installs.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { UpdateInfo } from "../../shared/types.ts";
import { git, run as runProgram } from "./run.ts";

const LOCKFILE = "package-lock.json";

/** Tracked files with uncommitted changes (staged or not), by path. */
async function changedFiles(dir: string): Promise<string[]> {
  return (await git(dir, "diff", "--name-only", "HEAD")).split("\n").filter(Boolean);
}

/** Puts package-lock.json back as committed, when `npm install` (here or by hand) changed it. */
async function restoreLockfile(dir: string, log?: (line: string) => void): Promise<void> {
  if (!(await changedFiles(dir)).includes(LOCKFILE)) return;
  await git(dir, "checkout", "HEAD", "--", LOCKFILE);
  log?.(`Put ${LOCKFILE} back as committed (npm install had rewritten it).`);
}

/** Commits in the checkout since `running` (the commit the app started from). */
async function sinceRunning(dir: string, running?: string): Promise<string[]> {
  if (!running) return [];
  const log = await git(dir, "log", "--format=%h %s", `${running}..HEAD`).catch(() => "");
  return log.split("\n").filter(Boolean);
}

/**
 * Fetches upstream: never asks for credentials, gives up after 30 s. Answers why it failed (undefined: fetched).
 * The checkout is shared with every feature's worktree, whose own fetches can hold its refs locked for a moment.
 */
async function fetchUpstream(dir: string): Promise<string | undefined> {
  try {
    await runProgram("git", ["fetch", "--quiet"], dir, { GIT_TERMINAL_PROMPT: "0" }, 30_000);
    return undefined;
  } catch (e) {
    return (e as Error).message.replace(/^git fetch --quiet: /, "").split("\n")[0];
  }
}

/**
 * What an update would bring. A failed fetch does not fail the check: it answers from the remote-tracking refs as
 * they are, with a note.
 */
export async function checkForUpdate(dir: string, fetch = true, running?: string): Promise<UpdateInfo> {
  const branch = await git(dir, "branch", "--show-current");
  const commit = await git(dir, "rev-parse", "--short", "HEAD");
  const upstream = await git(dir, "rev-parse", "--abbrev-ref", "@{upstream}").catch(() => "");
  const newer = await sinceRunning(dir, running);
  const run = running ? { running: running.slice(0, 7) } : {};
  if (!upstream) return { branch, commit, behind: 0, ahead: 0, dirty: false, commits: [], newer, ...run, note: "This checkout has no upstream branch." };
  const failed = fetch ? await fetchUpstream(dir) : undefined;
  const [behind, ahead, changed, log] = await Promise.all([
    git(dir, "rev-list", "--count", "HEAD..@{upstream}").then(Number),
    git(dir, "rev-list", "--count", "@{upstream}..HEAD").then(Number),
    changedFiles(dir),
    git(dir, "log", "--format=%h %s", "HEAD..@{upstream}"),
  ]);
  const note = failed ? { note: `Could not reach upstream: ${failed}` } : {};
  // A rewritten lock file alone is not a local change: the update puts it back.
  const dirty = changed.some((f) => f !== LOCKFILE);
  return { branch, commit, behind, ahead, dirty, commits: log.split("\n").filter(Boolean), newer, ...run, ...note };
}

/**
 * What node_modules was last installed from: a hash of package.json and the
 * lock file, written after a successful `npm install`. Comparing it with the
 * files themselves catches every way they can get ahead of node_modules (a
 * pull by hand, an install that failed), which comparing commits does not.
 */
const STAMP = join("node_modules", ".installed-from");
function depsHash(dir: string): string {
  const read = (f: string) => {
    try {
      return readFileSync(join(dir, f), "utf8");
    } catch {
      return "";
    }
  };
  return createHash("sha256").update(read("package.json")).update("\n--\n").update(read("package-lock.json")).digest("hex");
}
function installedFrom(dir: string): string {
  try {
    return readFileSync(join(dir, STAMP), "utf8").trim();
  } catch {
    return "";
  }
}

/**
 * Pulls (fast-forward only) when there is something to pull, runs `npm
 * install` unless node_modules was installed from the current package.json and
 * lock file, then builds. A failed build forgets the install, so the next try
 * reinstalls before building. package-lock.json is put back as committed before
 * the pull and after the install, so npm's rewrites never leave the checkout changed.
 */
export async function update(dir: string, log: (line: string) => void, running?: string): Promise<void> {
  const info = await checkForUpdate(dir, false, running);
  if (info.behind > 0) {
    if (info.dirty) throw new Error("Superconductor's checkout has uncommitted changes; update it by hand.");
    if (info.ahead) throw new Error("Superconductor's checkout has local commits; update it by hand.");
    await restoreLockfile(dir, log);
    log(await git(dir, "pull", "--ff-only"));
  }
  if (installedFrom(dir) !== depsHash(dir)) {
    rmSync(join(dir, STAMP), { force: true });
    await npm(dir, ["install"], log).catch((e: NpmError) => {
      // On Windows the running app holds its own native files (Electron, node-pty), which npm cannot replace.
      if (!/\b(EBUSY|EPERM)\b/.test(e.output ?? "")) throw e;
      throw new Error(`${e.message}: files in use by the running app. Quit Superconductor, run npm ci in ${dir}, and start it again.`);
    });
    await restoreLockfile(dir, log);
    mkdirSync(join(dir, "node_modules"), { recursive: true });
    writeFileSync(join(dir, STAMP), depsHash(dir));
  }
  try {
    await npm(dir, ["run", "build"], log);
  } catch (e) {
    rmSync(join(dir, STAMP), { force: true });
    throw new Error(`${(e as Error).message}. The next update reinstalls the dependencies before building.`);
  }
}

type NpmError = Error & { output?: string };

function npm(dir: string, args: string[], log: (line: string) => void): Promise<void> {
  log(`$ npm ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    // npm is a .cmd script on Windows, which Node only runs through a shell.
    const child = spawn(process.platform === "win32" ? "npm.cmd" : "npm", args, {
      cwd: dir,
      shell: process.platform === "win32",
      windowsHide: true,
    });
    let output = "";
    const out = (d: Buffer) => {
      output = (output + String(d)).slice(-20000);
      log(String(d).trimEnd());
    };
    child.stdout.on("data", out);
    child.stderr.on("data", out);
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) return resolve();
      reject(Object.assign(new Error(`npm ${args.join(" ")} failed (exit ${code})`), { output }));
    });
  });
}
