import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { applyConfigInput, configView, jiraToken, loadLocalConfig, plainCodec, readLocalConfig, saveLocalConfig } from "../src/main/core/config.ts";
import { checkForUpdate, update } from "../src/main/core/updater.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-upd-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const sh = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

test("an update check lists the commits waiting upstream and notices local edits", async () => {
  const origin = join(tmp, "origin");
  sh(tmp, "init", "-q", "-b", "main", origin);
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "--allow-empty", "-m", "one");
  const clone = join(tmp, "clone");
  sh(tmp, "clone", "-q", origin, clone);
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "--allow-empty", "-m", "two: new feature");

  const info = await checkForUpdate(clone);
  assert.equal(info.branch, "main");
  assert.equal(info.behind, 1);
  assert.match(info.commits[0], /two: new feature/);
  assert.equal(info.dirty, false);

  writeFileSync(join(clone, "x.txt"), "x");
  sh(clone, "add", "x.txt");
  assert.equal((await checkForUpdate(clone, false)).dirty, true);
});

test("an update check whose fetch fails still answers, from the refs it has, with a note", async () => {
  const origin = join(tmp, "unreachable-origin");
  sh(tmp, "init", "-q", "-b", "main", origin);
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "--allow-empty", "-m", "one");
  const clone = join(tmp, "unreachable-clone");
  sh(tmp, "clone", "-q", origin, clone);
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "--allow-empty", "-m", "two");
  assert.equal((await checkForUpdate(clone)).behind, 1);
  assert.equal((await checkForUpdate(clone)).note, undefined, "fetched fine: no note");
  sh(clone, "config", "remote.origin.url", join(tmp, "no-such-repo"));

  const info = await checkForUpdate(clone, true);
  assert.equal(info.behind, 1, "from origin/main as last fetched");
  assert.match(info.commits[0], /two/);
  assert.match(info.note ?? "", /^Could not reach upstream: /);
});

test("config: defaults fill gaps, tokens are sealed and never shown to the window", () => {
  const sealed = { canEncrypt: true, encrypt: (x: string) => `E(${x})`, decrypt: (x: string) => x.slice(2, -1) };
  let stored = applyConfigInput({}, { branchPrefix: " mine ", bashPath: "", featuresRoot: "~/f", repos: [{ name: "web", path: "/code/web" }, { name: "", path: "" }], jira: { level: "required", site: "https://x.atlassian.net", token: "secret" } }, sealed);
  assert.deepEqual(stored.jira?.token, { enc: "E(secret)" });
  assert.equal(stored.repos?.length, 1);
  saveLocalConfig(tmp, stored);
  assert.deepEqual(readLocalConfig(tmp), stored);
  const resolved = loadLocalConfig(tmp);
  assert.equal(resolved.branchPrefix, "mine");
  assert.ok(!resolved.featuresRoot.startsWith("~"));
  assert.equal(jiraToken(resolved.jira, sealed), "secret");
  assert.deepEqual(configView(stored).jira, { level: "required", site: "https://x.atlassian.net", hasToken: true });
  // Saving without a token keeps it; null removes it; no keychain stores it plain.
  stored = applyConfigInput(stored, { ...configView(stored), jira: { level: "optional" } }, sealed);
  assert.deepEqual(stored.jira?.token, { enc: "E(secret)" });
  assert.equal(applyConfigInput(stored, { jira: { level: "off", token: null } }, sealed).jira?.token, undefined);
  assert.deepEqual(applyConfigInput({}, { jira: { level: "off", token: "t" } }, plainCodec).jira?.token, { plain: "t" });
});

test("update pulls, reinstalls when package.json changed, and builds", async () => {
  const origin = join(tmp, "app-origin");
  sh(tmp, "init", "-q", "-b", "main", origin);
  const pkg = (v: string) =>
    JSON.stringify({ name: "fake", version: v, private: true, scripts: { build: "node -e \"require('fs').writeFileSync('built.txt', 'yes')\"" } });
  writeFileSync(join(origin, "package.json"), pkg("1.0.0"));
  sh(origin, "add", ".");
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "v1");
  const clone = join(tmp, "app-clone");
  sh(tmp, "clone", "-q", origin, clone);
  writeFileSync(join(origin, "package.json"), pkg("1.1.0"));
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-am", "v1.1");

  assert.equal((await checkForUpdate(clone)).behind, 1);
  const log: string[] = [];
  await update(clone, (l) => log.push(l), undefined, false);
  assert.equal((await checkForUpdate(clone, false)).behind, 0);
  assert.ok(log.includes("$ npm install"), log.join("\n"));
  assert.ok(log.includes("$ npm run build"));
  assert.ok(existsSync(join(clone, "built.txt")));
});

test("a lock file rewritten by npm install never blocks an update, and is put back after the install", async () => {
  const origin = join(tmp, "lock-origin");
  sh(tmp, "init", "-q", "-b", "main", origin);
  const pkg = (v: string) => JSON.stringify({ name: "fake", version: v, private: true, scripts: { build: "node -e 0" } });
  // Minified: any npm rewrites it (indented), as a different npm version rewrites a real one.
  const lock = (v: string) => JSON.stringify({ name: "fake", version: v, lockfileVersion: 3, requires: true, packages: { "": { name: "fake", version: v } } });
  writeFileSync(join(origin, "package.json"), pkg("1.0.0"));
  writeFileSync(join(origin, "package-lock.json"), lock("1.0.0"));
  sh(origin, "add", ".");
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "v1");
  const clone = join(tmp, "lock-clone");
  sh(tmp, "clone", "-q", origin, clone);
  writeFileSync(join(clone, "package-lock.json"), "{}\n"); // `npm install` by hand rewrote it
  writeFileSync(join(origin, "package.json"), pkg("1.1.0"));
  writeFileSync(join(origin, "package-lock.json"), lock("1.1.0"));
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-am", "v1.1");

  const info = await checkForUpdate(clone);
  assert.equal(info.behind, 1);
  assert.equal(info.dirty, false, "the lock file alone is not a local change");
  const log: string[] = [];
  await update(clone, (l) => log.push(l), undefined, false);
  assert.equal((await checkForUpdate(clone, false)).behind, 0, "pulled");
  assert.ok(log.includes("$ npm install"), log.join("\n"));
  assert.equal(sh(clone, "status", "--porcelain", "--untracked-files=no"), "", "npm's rewrite was put back after the install");
  const again: string[] = [];
  await update(clone, (l) => again.push(l), undefined, false);
  assert.ok(!again.includes("$ npm install"), "installed from the committed lock file: no reinstall");

  writeFileSync(join(clone, "package-lock.json"), "{}\n");
  writeFileSync(join(clone, "package.json"), pkg("9.9.9"));
  assert.equal((await checkForUpdate(clone, false)).dirty, true, "other local changes still count");
});

test("a lock file that differs only in its line endings does not stop the pull (Git for Windows converts them)", async () => {
  const origin = join(tmp, "eol-origin");
  sh(tmp, "init", "-q", "-b", "main", origin);
  sh(origin, "config", "core.autocrlf", "false");
  const write = (v: string) => {
    writeFileSync(join(origin, "package.json"), JSON.stringify({ name: "fake", version: v, private: true, scripts: { build: "node -e 0" } }));
    writeFileSync(join(origin, "package-lock.json"), lockOf(v));
  };
  const lockOf = (v: string) => `${JSON.stringify({ name: "fake", version: v, lockfileVersion: 3, requires: true, packages: { "": { name: "fake", version: v } } }, null, 2)}\n`;
  write("1.0.0");
  sh(origin, "add", ".");
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "v1");
  const clone = join(tmp, "eol-clone");
  sh(tmp, "clone", "-q", "-c", "core.autocrlf=true", origin, clone);
  writeFileSync(join(clone, "package-lock.json"), lockOf("1.0.0")); // as npm writes it: LF, where git put CRLF
  write("1.1.0");
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-am", "v1.1");
  assert.equal((await checkForUpdate(clone)).dirty, false);
  await update(clone, () => {}, undefined, false);
  assert.equal((await checkForUpdate(clone, false)).behind, 0);
});

test("a repo's friendly name is kept trimmed, and dropped when empty", () => {
  const stored = applyConfigInput(
    {},
    { repos: [{ name: "order-service", path: "/c/orders", label: "  Orders " }, { name: "shop", path: "/c/shop", label: "  " }] },
    { canEncrypt: false, encrypt: (s) => s, decrypt: (s) => s },
  );
  assert.deepEqual(stored.repos, [{ name: "order-service", path: "/c/orders", label: "Orders" }, { name: "shop", path: "/c/shop" }]);
});

test("a checkout that moved on since the app started: the commits are listed, and update rebuilds without pulling", async () => {
  const origin = join(tmp, "moved-origin");
  sh(tmp, "init", "-q", "-b", "main", origin);
  writeFileSync(join(origin, "package.json"), JSON.stringify({ name: "fake", private: true, scripts: { build: "node -e \"require('fs').writeFileSync('built.txt', 'yes')\"" } }));
  sh(origin, "add", ".");
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "v1");
  const clone = join(tmp, "moved-clone");
  sh(tmp, "clone", "-q", origin, clone);
  await update(clone, () => {}, undefined, false); // installed and built once, as a running app's checkout is
  const running = sh(clone, "rev-parse", "HEAD");
  // Committed in the checkout itself while the app runs (and pushed): nothing to pull.
  sh(clone, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "--allow-empty", "-m", "v2: the new thing");
  sh(origin, "fetch", "-q", clone, "main:refs/heads/next"); // as if pushed: origin has it too
  sh(origin, "merge", "-q", "--ff-only", "next");

  const info = await checkForUpdate(clone, true, running);
  assert.equal(info.behind, 0);
  assert.equal(info.running, running.slice(0, 7));
  assert.equal(info.newer.length, 1);
  assert.match(info.newer[0], /v2: the new thing/);
  const log: string[] = [];
  await update(clone, (l) => log.push(l), running, false);
  assert.ok(!log.some((l) => l.includes("npm install")), "node_modules was installed from this package.json");
  assert.ok(log.includes("$ npm run build"));
  assert.equal((await checkForUpdate(clone, false, sh(clone, "rev-parse", "HEAD"))).newer.length, 0);
});

test("dependencies pulled by hand are installed, and a failed build makes the next update reinstall", async () => {
  const dir = join(tmp, "deps-app");
  sh(tmp, "init", "-q", "-b", "main", dir);
  sh(dir, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "--allow-empty", "-m", "v1");
  const pkg = (v: string) =>
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "fake", version: v, private: true, scripts: { build: "node -e \"process.exit(require('fs').existsSync('broken') ? 1 : 0)\"" } }));
  pkg("1.0.0");
  const run = async () => {
    const log: string[] = [];
    const error = await update(dir, (l) => log.push(l), undefined, false).then(() => undefined, (e: Error) => e.message);
    return { installed: log.includes("$ npm install"), error };
  };
  assert.deepEqual(await run(), { installed: true, error: undefined }, "never installed by the updater");
  assert.deepEqual(await run(), { installed: false, error: undefined }, "nothing changed");
  pkg("1.1.0"); // as by a pull by hand: package.json moved on, whatever the commits say
  assert.deepEqual(await run(), { installed: true, error: undefined });
  writeFileSync(join(dir, "broken"), "");
  const failed = await run();
  assert.equal(failed.installed, false);
  assert.match(failed.error ?? "", /next update reinstalls/);
  rmSync(join(dir, "broken"));
  assert.deepEqual(await run(), { installed: true, error: undefined }, "reinstalls after the failed build");
  assert.deepEqual(await run(), { installed: false, error: undefined });
});

test("a favourite year is kept only as a whole year the songs cover; Caboose's home area is dropped", () => {
  assert.equal(applyConfigInput({}, { favouriteYear: 1959.4 }, plainCodec).favouriteYear, 1959);
  assert.equal("favouriteYear" in applyConfigInput({}, { favouriteYear: 1200 }, plainCodec), false);
  assert.equal("favouriteYear" in applyConfigInput({}, { favouriteYear: Number.NaN }, plainCodec), false);
  assert.equal("home" in applyConfigInput({}, { home: { lon: 10.4, lat: 63.4 } } as never, plainCodec), false);
});

test("agent profiles are saved named, once each; a default profile that is not one is dropped", () => {
  const out = applyConfigInput(
    {},
    { agentProfiles: [{ name: " easy ", models: {} }, { name: "", models: {} }, { name: "easy", models: {} }, { name: "hard", models: { claude: { feature: { model: "opus" } } } }], defaultProfile: "gone" },
    plainCodec,
  );
  assert.deepEqual(out.agentProfiles, [{ name: "easy", models: {} }, { name: "hard", models: { claude: { feature: { model: "opus" } } } }]);
  assert.equal("defaultProfile" in out, false);
  assert.equal(applyConfigInput({}, { defaultProfile: "critical" }, plainCodec).defaultProfile, "critical", "one of the default profiles");
});
