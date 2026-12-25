// Updating Superconductor = pulling its own git checkout, reinstalling if
// node_modules was not installed from the current package.json and lock file,
// and rebuilding. The caller restarts the app afterwards.
// The checkout can also be ahead of the running app without any pull (you
// pulled or committed in it by hand): then a rebuild and restart is the update.
// package-lock.json is the updater's own: `npm install` rewrites it whenever the
// local npm resolves the tree a little differently from the one that wrote it,
// so a change to it alone never blocks an update and is put back after installs.
// On Windows nothing can replace the files the running app holds (Electron,
// node-pty, the agents' programs). New dependencies are therefore installed,
// built and tried in a folder beside it while the app runs (stageUpdate), and
// scripts/finish-update.mjs swaps them in once the app has quit (swapAfterQuit).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { UpdateInfo, UpdateRun } from "../../shared/types.ts";
import { git, gitLong, run as runProgram } from "./run.ts";

const LOCKFILE = "package-lock.json";

/** Tracked files with uncommitted changes (staged or not), by path. */
async function changedFiles(dir: string): Promise<string[]> {
  return (await git(dir, "diff", "--name-only", "HEAD")).split("\n").filter(Boolean);
}

/**
 * Puts package-lock.json back as committed, when `npm install` (here or by hand) changed it. Also when git diff
 * sees no change: where git converts line endings (Git for Windows) npm's differ, and a pull then refuses the file.
 */
async function restoreLockfile(dir: string, log?: (line: string) => void): Promise<void> {
  const changed = (await changedFiles(dir)).includes(LOCKFILE);
  if (!(await git(dir, "ls-tree", "--name-only", "HEAD", "--", LOCKFILE))) return;
  await git(dir, "checkout", "HEAD", "--", LOCKFILE);
  if (changed) log?.(`Put ${LOCKFILE} back as committed (npm install had rewritten it).`);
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
    await runProgram("git", ["fetch", "--quiet"], dir, undefined, 30_000);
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

/** The updater's own folder in the checkout (gitignored): next/ is the staged version, previous/ the one swapped out. */
const STAGE = ".superconductor-update";
const RESULT = join(STAGE, "result.json");

/**
 * Pulls (fast-forward only) when there is something to pull, runs `npm
 * install` unless node_modules was installed from the current package.json and
 * lock file, then builds. A failed build forgets the install, so the next try
 * reinstalls before building. package-lock.json is put back as committed before
 * the pull and after the install, so npm's rewrites never leave the checkout changed.
 * `stage` (Windows): an install goes to a folder beside the running app instead. Answers whether it did: the
 * caller then restarts through swapAfterQuit, else by itself.
 */
export async function update(dir: string, log: (line: string) => void, running?: string, stage = process.platform === "win32"): Promise<{ staged: boolean }> {
  await helperDone(dir, log);
  const info = await checkForUpdate(dir, false, running);
  if (info.behind > 0) {
    if (info.dirty) throw new Error("Superconductor's checkout has uncommitted changes; update it by hand.");
    if (info.ahead) throw new Error("Superconductor's checkout has local commits; update it by hand.");
    await restoreLockfile(dir, log);
    log(await gitLong(dir, "pull", "--ff-only"));
  }
  const install = installedFrom(dir) !== depsHash(dir);
  if (install && stage) {
    await restoreLockfile(dir, log);
    await stageUpdate(dir, log);
    return { staged: true };
  }
  if (install) {
    rmSync(join(dir, STAMP), { force: true });
    await npm(dir, ["install"], log);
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
  return { staged: false };
}

/** Waits while the helper of the update before this one still watches the version it started (about a minute). */
async function helperDone(dir: string, log: (line: string) => void): Promise<void> {
  for (let said = false; ; said = true) {
    try {
      process.kill(Number(readFileSync(join(dir, STAGE, "helper"), "utf8")) || Number.NaN, 0);
    } catch {
      return; // no such file, or no such process
    }
    if (!said) log("Waiting for the update before this one to finish.");
    await new Promise((r) => setTimeout(r, 500));
  }
}

/**
 * Makes the new version complete beside the running one: the checkout's files copied to next/, `npm install` and the
 * build there, Electron downloaded (it otherwise waits for its first start) and started once to load node-pty.
 * Whatever fails, fails here, while the app still runs and can say so; the app's own files are not touched.
 */
async function stageUpdate(dir: string, log: (line: string) => void): Promise<void> {
  const next = join(dir, STAGE, "next");
  for (const old of ["next", "previous"]) rmSync(join(dir, STAGE, old), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  mkdirSync(next, { recursive: true });
  log("Preparing the new version beside the running one.");
  const files = (await git(dir, "ls-files", "-z", "--cached", "--others", "--exclude-standard")).split("\0").filter(Boolean);
  for (const f of files) {
    if (!existsSync(join(dir, f))) continue; // deleted here, not committed
    mkdirSync(dirname(join(next, f)), { recursive: true });
    cpSync(join(dir, f), join(next, f), { recursive: true, verbatimSymlinks: true });
  }
  await npm(next, ["install"], log);
  const electron = join(next, "node_modules", "electron");
  if (existsSync(join(electron, "install.js"))) {
    await program(next, "node", [join(electron, "install.js")], log);
    const exe = join(electron, "dist", readFileSync(join(electron, "path.txt"), "utf8").trim());
    await runProgram(exe, ["-e", 'require("@lydell/node-pty")'], next, { ELECTRON_RUN_AS_NODE: "1" }, 120_000).catch((e: Error) => {
      throw new Error(`The new version does not start: ${e.message}`);
    });
  }
  await npm(next, ["run", "build"], log);
  mkdirSync(join(next, "node_modules"), { recursive: true });
  writeFileSync(join(next, STAMP), depsHash(dir)); // the committed lock file's: npm may have rewritten the copy
}

/**
 * Starts scripts/finish-update.mjs, which outlives the app: it waits for process `pid` to end, swaps the staged
 * node_modules and out in and starts `command` again; what fails there is undone, and the old version is started.
 * Resolves once it runs: the caller quits then. `running`: the commit the app runs, for afterUpdate.
 */
export function swapAfterQuit(dir: string, o: { pid: number; command: string[]; running?: string }): Promise<void> {
  const job = join(dir, STAGE, "job.json");
  writeFileSync(job, JSON.stringify({ ...o, root: dir }));
  return new Promise((resolve, reject) => {
    const child = spawn("node", [join(dir, "scripts", "finish-update.mjs"), job], { cwd: dir, detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", (e) => reject(new Error(`Could not start the helper that finishes the update: ${e.message}`)));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

/** The app is up: tells scripts/finish-update.mjs, which otherwise puts the version before it back. */
export function startedAfterUpdate(dir: string): void {
  if (!existsSync(join(dir, STAGE, "job.json"))) return;
  try {
    writeFileSync(join(dir, STAGE, "started"), "");
  } catch {
    // The helper cleared its folder just now.
  }
}

/**
 * At the app's start: the swap that failed, when this is the old version started again. The checkout is already
 * at the new commit then, so `running` is the commit this build really is. Any build made since makes it history.
 */
export function afterUpdate(dir: string): { running?: string; run: UpdateRun } | undefined {
  try {
    const r = JSON.parse(readFileSync(join(dir, RESULT), "utf8")) as { error: string; at: string; running?: string; log: string[] };
    if (statSync(join(dir, "out", "main", "index.js")).mtimeMs > Date.parse(r.at)) return undefined;
    return { running: r.running, run: { state: "failed", startedAt: r.at, log: r.log, error: r.error, afterRestart: true } };
  } catch {
    return undefined; // no failed swap
  }
}

function npm(dir: string, args: string[], log: (line: string) => void): Promise<void> {
  // npm is a .cmd script on Windows, which Node only runs through a shell.
  return program(dir, process.platform === "win32" ? "npm.cmd" : "npm", args, log, process.platform === "win32");
}

/** Runs a program with its output going to the log as it comes. */
function program(dir: string, file: string, args: string[], log: (line: string) => void, shell = false): Promise<void> {
  const name = `${file.replace(/\.cmd$/, "")} ${args.join(" ")}`;
  log(`$ ${name}`);
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd: dir, shell, windowsHide: true });
    const out = (d: Buffer) => log(String(d).trimEnd());
    child.stdout.on("data", out);
    child.stderr.on("data", out);
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${name} failed (exit ${code})`))));
  });
}
