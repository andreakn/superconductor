// Discarding one hunk of the Changes view's diff (git apply -R on the worktree).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { changes, discardHunk, filePatch } from "../src/main/core/diff.ts";
import { parsePatch } from "../src/shared/diff.ts";

const repo = mkdtempSync(join(tmpdir(), "superconductor-discard-"));
const sh = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();
const read = (p: string) => readFileSync(join(repo, p), "utf8");
after(() => rmSync(repo, { recursive: true, force: true }));

const numbered = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`);

before(() => {
  sh("init", "-q", "-b", "main");
  sh("config", "user.email", "t@example.com");
  sh("config", "user.name", "T");
  sh("config", "core.autocrlf", "false");
  writeFileSync(join(repo, "two.txt"), `${numbered(30).join("\n")}\n`);
  writeFileSync(join(repo, "stale.txt"), `${numbered(30).join("\n")}\n`);
  writeFileSync(join(repo, "noeol.txt"), "a\nb\nc");
  writeFileSync(join(repo, "old name.txt"), `${numbered(12).join("\n")}\n`);
  sh("add", ".");
  sh("commit", "-q", "-m", "base");
  sh("switch", "-q", "-c", "work");
});

async function fileAndHunks(path: string) {
  const c = await changes(repo, "main");
  const file = c.files.find((f) => f.path === path);
  assert.ok(file, `${path} is changed`);
  return { base: c.base, file, hunks: parsePatch(await filePatch(repo, c.base, file)) };
}

test("discarding the second of two hunks keeps the first and restores the second's base text", async () => {
  const lines = numbered(30);
  lines[1] = "CHANGED 2";
  lines[25] = "CHANGED 26";
  writeFileSync(join(repo, "two.txt"), `${lines.join("\n")}\n`);
  const { base, file, hunks } = await fileAndHunks("two.txt");
  assert.equal(hunks.length, 2);
  await discardHunk(repo, base, file, hunks[1]!.header, 1);
  const now = read("two.txt").split("\n");
  assert.equal(now[1], "CHANGED 2");
  assert.equal(now[25], "line 26");
  assert.equal(sh("diff", "--cached", "--name-only"), "", "the index is left alone");
});

test("a hunk at the end of a file with no trailing newline reverses cleanly", async () => {
  writeFileSync(join(repo, "noeol.txt"), "a\nb\nC\nd");
  const { base, file, hunks } = await fileAndHunks("noeol.txt");
  assert.equal(hunks.length, 1);
  await discardHunk(repo, base, file, hunks[0]!.header, 0);
  assert.equal(read("noeol.txt"), "a\nb\nc");
});

test("discarding an untracked file's hunk deletes the file", async () => {
  writeFileSync(join(repo, "fresh.txt"), "hello\nthere\n");
  const { base, file, hunks } = await fileAndHunks("fresh.txt");
  assert.equal(file.status, "untracked");
  await discardHunk(repo, base, file, hunks[0]!.header, 0);
  assert.equal(existsSync(join(repo, "fresh.txt")), false);
});

test("discarding a hunk of a renamed file keeps the new name", async () => {
  renameSync(join(repo, "old name.txt"), join(repo, "new name.txt"));
  const lines = numbered(12);
  lines[5] = "SIX";
  writeFileSync(join(repo, "new name.txt"), `${lines.join("\n")}\n`);
  sh("add", "-A", ".");
  const { base, file, hunks } = await fileAndHunks("new name.txt");
  assert.equal(file.status, "renamed");
  await discardHunk(repo, base, file, hunks[0]!.header, 0);
  assert.equal(existsSync(join(repo, "old name.txt")), false);
  assert.equal(read("new name.txt"), `${numbered(12).join("\n")}\n`);
});

test("a stale hunk is refused and the file left as it is", async () => {
  const lines = numbered(30);
  lines[3] = "FOUR";
  writeFileSync(join(repo, "stale.txt"), `${lines.join("\n")}\n`);
  const { base, file, hunks } = await fileAndHunks("stale.txt");
  const seen = hunks[0]!.header;
  // Changed again after the user looked: the hunk now covers more lines.
  lines.splice(4, 0, "INSERTED");
  writeFileSync(join(repo, "stale.txt"), `${lines.join("\n")}\n`);
  const before = read("stale.txt");
  await assert.rejects(discardHunk(repo, base, file, seen, 0), /The diff has changed; look again/);
  await assert.rejects(discardHunk(repo, base, file, seen, 5), /The diff has changed; look again/);
  assert.equal(read("stale.txt"), before);
});
