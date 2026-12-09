// Pull and "merge the base" from a repo row: what is behind is fetched and
// counted, merges that conflict are undone and name the files.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { GitHub } from "../src/main/core/github.ts";
import { syncWays } from "../src/shared/github.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-sync-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const sh = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const clone = (name: string) => {
  const p = join(tmp, name);
  sh(tmp, "clone", "-q", origin, p);
  sh(p, "config", "user.email", "t@e");
  sh(p, "config", "user.name", "T");
  return p;
};
const commit = (cwd: string, file: string, text: string) => {
  writeFileSync(join(cwd, file), text);
  sh(cwd, "add", file);
  sh(cwd, "commit", "-q", "-m", `${file}: ${text}`);
};

const origin = join(tmp, "origin.git");
sh(tmp, "init", "-q", "--bare", "-b", "main", origin);
const other = clone("other"); // a teammate, or GitHub's merge button
commit(other, "a.txt", "base\n");
sh(other, "push", "-q", "origin", "main");
const ws = clone("ws");
sh(ws, "switch", "-q", "--no-track", "-c", "superconductor/finse", "origin/main");
commit(ws, "b.txt", "mine\n");
sh(ws, "push", "-q", "-u", "origin", "superconductor/finse");

test("pull fast-forwards what was pushed to the branch elsewhere", async () => {
  sh(other, "fetch", "-q");
  sh(other, "switch", "-q", "superconductor/finse");
  commit(other, "c.txt", "theirs\n");
  sh(other, "push", "-q", "origin", "superconductor/finse");
  const gh = new GitHub();
  assert.equal((await gh.branchStatus(ws, "origin/main")).behind, 1, "fetched and counted");
  assert.deepEqual(await gh.pull(ws), { conflicts: [] });
  assert.equal(readFileSync(join(ws, "c.txt"), "utf8").replace(/\r\n/g, "\n"), "theirs\n");
  assert.equal((await gh.branchStatus(ws, "origin/main")).behind, 0);
});

test("merging the base brings in what landed there (a squash-merged PR, say)", async () => {
  sh(other, "switch", "-q", "main");
  commit(other, "d.txt", "on main\n");
  sh(other, "push", "-q", "origin", "main");
  const gh = new GitHub();
  assert.deepEqual(await gh.syncBase(ws, "origin/main", "merge"), { conflicts: [] }, "merging always fetches first");
  assert.ok(existsSync(join(ws, "d.txt")));
  const s = await gh.branchStatus(ws, "origin/main");
  assert.equal(s.behindBase, 0);
  assert.equal(s.ahead, 2, "the merge and what it brought in are there to push");
});

test("a merge that conflicts is undone, and names the files", async () => {
  commit(other, "a.txt", "main's version\n");
  sh(other, "push", "-q", "origin", "main");
  commit(ws, "a.txt", "my version\n");
  const r = await new GitHub().syncBase(ws, "origin/main", "merge");
  assert.deepEqual(r, { conflicts: ["a.txt"] });
  assert.equal(readFileSync(join(ws, "a.txt"), "utf8").replace(/\r\n/g, "\n"), "my version\n");
  assert.equal(sh(ws, "status", "--porcelain"), "", "no merge left half-done");
});

test("uncommitted changes in the way: git's own message", async () => {
  commit(other, "e.txt", "new on main\n");
  sh(other, "push", "-q", "origin", "main");
  writeFileSync(join(ws, "e.txt"), "untracked here\n");
  await assert.rejects(new GitHub().syncBase(ws, "origin/main", "merge"), /e\.txt/);
});

test("a branch with no commits of its own fast-forwards, keeping uncommitted work", async () => {
  const gh = new GitHub();
  const fresh = clone("fresh");
  sh(fresh, "switch", "-q", "--no-track", "-c", "superconductor/empty", "origin/main");
  commit(other, "f.txt", "later on main\n");
  sh(other, "push", "-q", "origin", "main");
  writeFileSync(join(fresh, "a.txt"), "work in progress\n");
  const before = await gh.branchStatus(fresh, "origin/main");
  assert.equal(before.aheadBase, 0);
  assert.ok(before.behindBase > 0);
  assert.deepEqual(syncWays(before)?.ways, ["ff"]);
  assert.deepEqual(await gh.syncBase(fresh, "origin/main", "ff"), { conflicts: [] });
  assert.ok(existsSync(join(fresh, "f.txt")));
  assert.equal(readFileSync(join(fresh, "a.txt"), "utf8").replace(/\r\n/g, "\n"), "work in progress\n", "stashed and put back");
  assert.equal((await gh.branchStatus(fresh, "origin/main")).behindBase, 0);
});

test("rebasing puts the branch's commits on top of the base; a pushed one is force-pushed with lease", async () => {
  const gh = new GitHub();
  const r = clone("rebased");
  sh(r, "switch", "-q", "--no-track", "-c", "superconductor/straight", "origin/main");
  commit(r, "g.txt", "mine\n");
  sh(r, "push", "-q", "-u", "origin", "superconductor/straight");
  commit(other, "h.txt", "main moved\n");
  sh(other, "push", "-q", "origin", "main");
  const s = await gh.branchStatus(r, "origin/main");
  assert.deepEqual(syncWays(s)?.ways, ["merge", "rebase"], "pushed: merge first");
  assert.deepEqual(await gh.syncBase(r, "origin/main", "rebase", true), { conflicts: [] });
  assert.equal(sh(r, "rev-list", "--merges", "--count", "origin/main..HEAD"), "0", "no merge commit");
  assert.equal(sh(r, "rev-parse", "HEAD"), sh(r, "rev-parse", "origin/superconductor/straight"), "pushed");
  const after = await gh.branchStatus(r, "origin/main");
  assert.equal(after.behindBase, 0);
  assert.equal(after.aheadBase, 1);
});

test("a rebase that conflicts is undone, and names the files", async () => {
  const gh = new GitHub();
  const r = clone("clash");
  sh(r, "switch", "-q", "--no-track", "-c", "superconductor/clash", "origin/main");
  commit(r, "a.txt", "mine again\n");
  commit(other, "a.txt", "main again\n");
  sh(other, "push", "-q", "origin", "main");
  assert.deepEqual(syncWays(await gh.branchStatus(r, "origin/main"))?.ways, ["rebase", "merge"], "not pushed: rebase first");
  assert.deepEqual(await gh.syncBase(r, "origin/main", "rebase"), { conflicts: ["a.txt"] });
  assert.equal(readFileSync(join(r, "a.txt"), "utf8").replace(/\r\n/g, "\n"), "mine again\n");
  assert.equal(sh(r, "status", "--porcelain"), "");
  assert.ok(!existsSync(join(r, ".git", "rebase-merge")), "no rebase left half-done");
});

test("not behind: nothing to offer", () => {
  assert.equal(syncWays({ aheadBase: 3, behindBase: 0 }), null);
});
