// An update whose new dependencies are staged beside the running app and swapped in after it quit (Windows).
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { afterUpdate, checkForUpdate, swapAfterQuit, update } from "../src/main/core/updater.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-swap-"));
const children: ChildProcess[] = [];
after(() => {
  for (const c of children) c.kill("SIGKILL");
  rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const sh = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", ...a], { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const helper = join(import.meta.dirname, "..", "scripts", "finish-update.mjs");

async function until(what: string, ok: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** A made-up app: its build writes out/main/index.js, which notes the version and dependency it runs with. */
function release(dir: string, version: string, body = ""): void {
  mkdirSync(join(dir, "dep"), { recursive: true });
  writeFileSync(join(dir, "dep", "package.json"), JSON.stringify({ name: "dep", version, main: "index.js" }));
  writeFileSync(join(dir, "dep", "index.js"), `module.exports = ${JSON.stringify(version)};\n`);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "fake", version, private: true, scripts: { build: "node build.cjs" }, dependencies: { dep: "file:dep" } }));
  writeFileSync(join(dir, ".npmrc"), "install-links=true\n"); // copied into node_modules, as a real dependency
  writeFileSync(join(dir, ".gitignore"), "node_modules\nout\nstarted.txt\n.superconductor-update\n");
  writeFileSync(join(dir, "build.cjs"), `const fs = require("fs"); fs.mkdirSync("out/main", { recursive: true }); fs.copyFileSync("app.cjs", "out/main/index.js");\n`);
  writeFileSync(join(dir, "app.cjs"), `${body}\nrequire("fs").appendFileSync(require("path").join(__dirname, "../../started.txt"), ${JSON.stringify(version)} + " with dep " + require("dep") + "\\n");\n`);
  const win = process.platform === "win32";
  execFileSync(win ? "npm.cmd" : "npm", ["install", "--package-lock-only"], { cwd: dir, shell: win, stdio: "pipe" });
  mkdirSync(join(dir, "scripts"), { recursive: true });
  copyFileSync(helper, join(dir, "scripts", "finish-update.mjs"));
}

/** An installed and built v1 whose upstream has v2, and the running "app": a process that holds v1's dependency open. */
async function installed(name: string, v2 = "") {
  const origin = join(tmp, `${name}-origin`);
  sh(tmp, "init", "-q", "-b", "main", origin);
  release(origin, "1.0.0");
  sh(origin, "add", ".");
  sh(origin, "commit", "-q", "-m", "v1");
  const dir = join(tmp, name);
  sh(tmp, "clone", "-q", origin, dir);
  assert.deepEqual(await update(dir, () => {}, undefined, false), { staged: false });
  const built = join(dir, "out", "main", "index.js");
  utimesSync(built, new Date(Date.now() - 3600_000), new Date(Date.now() - 3600_000)); // built an hour ago
  const running = sh(dir, "rev-parse", "HEAD");
  release(origin, "2.0.0", v2);
  sh(origin, "commit", "-q", "-am", "v2");
  await checkForUpdate(dir);
  // On Windows a program that runs cannot be deleted, as electron.exe cannot, nor a folder moved that one works in.
  // (Elsewhere nothing is held, and a copied node may not find its libraries.)
  const exe = process.platform === "win32" ? join(dir, "node_modules", "held.exe") : process.execPath;
  if (exe !== process.execPath) copyFileSync(process.execPath, exe);
  const app = spawn(exe, ["-e", "setInterval(() => {}, 1000)"], { cwd: join(dir, "node_modules"), stdio: "ignore" });
  children.push(app);
  await new Promise((r) => app.once("spawn", r));
  return { dir, running, app, command: [process.execPath, built] };
}
const started = (dir: string) => (existsSync(join(dir, "started.txt")) ? readFileSync(join(dir, "started.txt"), "utf8").trim().split("\n") : []);
const depVersion = (dir: string) => JSON.parse(readFileSync(join(dir, "node_modules", "dep", "package.json"), "utf8")).version;

test("new dependencies are staged while the app runs, and swapped in once it has quit", async () => {
  const { dir, running, app, command } = await installed("swap");
  const log: string[] = [];
  assert.deepEqual(await update(dir, (l) => log.push(l), running, true), { staged: true }, log.join("\n"));
  assert.equal(depVersion(dir), "1.0.0", "the running app's files are untouched");
  assert.ok(existsSync(join(dir, ".superconductor-update", "next", "out", "main", "index.js")));

  await swapAfterQuit(dir, { pid: app.pid!, command, running });
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(app.exitCode ?? app.signalCode, null, "the app still runs");
  assert.deepEqual(started(dir), [], "waits for the app to quit");
  app.kill();
  await until("the new version starts", () => started(dir).length > 0);
  assert.deepEqual(started(dir), ["2.0.0 with dep 2.0.0"]);
  await until("the helper clears up", () => !existsSync(join(dir, ".superconductor-update", "previous")));
  assert.equal(afterUpdate(dir), undefined);
  assert.equal(sh(dir, "status", "--porcelain"), "");
  assert.deepEqual(await update(dir, () => {}, sh(dir, "rev-parse", "HEAD"), true), { staged: false }, "installed from these dependencies: builds in place");
});

test("a new version that stops as it starts is undone: the old one starts and says why", async () => {
  const { dir, running, app, command } = await installed("undo", "process.exit(3);");
  assert.deepEqual(await update(dir, () => {}, running, true), { staged: true });
  await swapAfterQuit(dir, { pid: app.pid!, command, running });
  app.kill();
  await until("the old version starts", () => started(dir).length > 0);
  assert.deepEqual(started(dir), ["1.0.0 with dep 1.0.0"]);

  const failed = afterUpdate(dir);
  assert.equal(failed?.run.state, "failed");
  assert.match(failed?.run.error ?? "", /stopped as soon as it started \(exit 3\)/);
  assert.ok(failed?.run.log.length);
  const info = await checkForUpdate(dir, false, failed?.running);
  assert.equal(info.newer.length, 1, "the update is still offered, though the checkout is at v2");
  utimesSync(command[1], new Date(Date.now() + 5000), new Date(Date.now() + 5000));
  assert.equal(afterUpdate(dir), undefined, "a build made since is a newer version");
});

test("a new version that hangs while starting (Electron's error dialog) is ended and undone", async () => {
  const { dir, running, app, command } = await installed("hang", "if (!require('fs').existsSync('never')) { setInterval(() => {}, 1000); return; }");
  assert.deepEqual(await update(dir, () => {}, running, true), { staged: true });
  const job = join(dir, ".superconductor-update", "job.json");
  writeFileSync(job, JSON.stringify({ pid: app.pid, root: dir, command, running, waits: { watch: 500, ready: 2000 } }));
  children.push(spawn(process.execPath, [helper, job], { stdio: "ignore" }));
  app.kill();
  await until("the old version starts", () => started(dir).length > 0);
  assert.deepEqual(started(dir), ["1.0.0 with dep 1.0.0"]);
  assert.match(afterUpdate(dir)?.run.error ?? "", /did not finish starting/);
});

test("an app that does not quit, and a program it left behind, do not stop the swap", async () => {
  const { dir, running, app, command } = await installed("stuck");
  assert.deepEqual(await update(dir, () => {}, running, true), { staged: true });
  // A second process from node_modules, as an agent that outlives the app.
  const left = spawn(app.spawnfile, ["-e", "setInterval(() => {}, 1000)"], { cwd: join(dir, "node_modules"), stdio: "ignore" });
  children.push(left);
  await new Promise((r) => left.once("spawn", r));
  const job = join(dir, ".superconductor-update", "job.json");
  writeFileSync(job, JSON.stringify({ pid: app.pid, root: dir, command, running, waits: { quit: 500, holders: 1000, move: 40_000, watch: 3000 } }));
  children.push(spawn(process.execPath, [helper, job], { stdio: "ignore" }));
  await until("the new version starts", () => started(dir).length > 0, 50_000);
  assert.deepEqual(started(dir), ["2.0.0 with dep 2.0.0"]);
});

test("on Windows the running app's node_modules cannot be replaced, which is why updates are staged", { skip: process.platform !== "win32" }, async () => {
  const { dir, app } = await installed("held");
  assert.throws(() => unlinkSync(app.spawnfile), /EPERM|EBUSY|EACCES/);
  assert.throws(() => renameSync(join(dir, "node_modules"), join(dir, "moved")), /EPERM|EBUSY|EACCES/);
});

test("an update waits for the helper of the one before it", async () => {
  const { dir, running } = await installed("again");
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
  children.push(other);
  await new Promise((r) => other.once("spawn", r));
  mkdirSync(join(dir, ".superconductor-update"));
  writeFileSync(join(dir, ".superconductor-update", "helper"), String(other.pid));
  const log: string[] = [];
  const done = update(dir, (l) => log.push(l), running, true);
  await new Promise((r) => setTimeout(r, 1200));
  assert.deepEqual(log, ["Waiting for the update before this one to finish."]);
  other.kill();
  assert.deepEqual(await done, { staged: true });
});

test("a build that fails while staging leaves the running version whole", async () => {
  const { dir, running } = await installed("broken");
  const origin = join(tmp, "broken-origin");
  writeFileSync(join(origin, "build.cjs"), "process.exit(1);\n");
  sh(origin, "commit", "-q", "-am", "v2 does not build");
  await checkForUpdate(dir);
  await assert.rejects(update(dir, () => {}, running, true), /npm run build failed/);
  assert.equal(depVersion(dir), "1.0.0");
  assert.ok(existsSync(join(dir, "out", "main", "index.js")));
});
