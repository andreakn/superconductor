// git helpers against a real temp repo.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { isAncestor, repairWorktree, tagsLike, worktrees } from "../src/main/core/git.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-git-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const sh = (env: Record<string, string>, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", ...args], { cwd: tmp, encoding: "utf8", stdio: "pipe", env: { ...process.env, ...env } }).trim();

test("tagsLike: newest first, filtered by the words (any case), at most the limit", async () => {
  sh({}, "init", "-q", "-b", "main");
  writeFileSync(join(tmp, "a.txt"), "a\n");
  sh({}, "add", ".");
  sh({}, "commit", "-q", "-m", "first");
  const tag = (name: string, day: number) => {
    const at = `2026-01-${String(day).padStart(2, "0")}T10:00:00Z`;
    sh({ GIT_COMMITTER_DATE: at }, "tag", "-a", name, "-m", `release ${name}`);
  };
  tag("v1.0", 1);
  tag("v1.2", 3);
  tag("Hotfix-1", 4);
  tag("v1.1", 2);

  const all = await tagsLike(tmp, "");
  assert.deepEqual(all.map((t) => t.name), ["Hotfix-1", "v1.2", "v1.1", "v1.0"]);
  assert.equal(all[1].subject, "release v1.2");
  assert.equal(all[1].date.slice(0, 10), "2026-01-03");
  assert.deepEqual((await tagsLike(tmp, "V1.")).map((t) => t.name), ["v1.2", "v1.1", "v1.0"]);
  assert.deepEqual((await tagsLike(tmp, "hotfix")).map((t) => t.name), ["Hotfix-1"]);
  assert.deepEqual((await tagsLike(tmp, "", 2)).map((t) => t.name), ["Hotfix-1", "v1.2"]);
  assert.deepEqual(await tagsLike(tmp, "nope"), []);
});

test("isAncestor: whether one commit is in another's history; false for unknown refs", async () => {
  writeFileSync(join(tmp, "b.txt"), "b\n");
  sh({}, "add", ".");
  sh({}, "commit", "-q", "-m", "second");
  assert.equal(await isAncestor(tmp, "v1.0", "main"), true);
  assert.equal(await isAncestor(tmp, "main", "v1.0"), false);
  assert.equal(await isAncestor(tmp, "origin/nothing", "main"), false);
});

test("repairWorktree: a worktree whose folder was renamed by hand is found at its new path again", async () => {
  const was = join(tmp, "wt-here");
  const now = join(tmp, "wt-there");
  sh({}, "worktree", "add", "-b", "wt-branch", was, "main");
  renameSync(was, now);
  await repairWorktree(tmp, now);
  // git prints real paths (macOS's /var is /private/var), with forward slashes on Windows: compare canonical forms.
  const paths = (await worktrees(tmp)).map((w) => w.path);
  const real = (p: string) => {
    try {
      return realpathSync.native(p).replace(/\\/g, "/").toLowerCase();
    } catch {
      return p.replace(/\\/g, "/").toLowerCase();
    }
  };
  assert.ok(paths.map(real).includes(real(now)), paths.join());
  assert.ok(!paths.some((p) => p.endsWith("wt-here")), paths.join());
  writeFileSync(join(now, "c.txt"), "c\n");
  assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: now, encoding: "utf8" }).trim(), "?? c.txt");
});
