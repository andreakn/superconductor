import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { commitFiles, commitPatch, listCommits } from "../src/main/core/commits.ts";
import { parsePatch } from "../src/shared/diff.ts";

const repo = mkdtempSync(join(tmpdir(), "superconductor-commits-"));
const sh = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();
after(() => rmSync(repo, { recursive: true, force: true }));

before(() => {
  sh("init", "-q", "-b", "main");
  sh("config", "user.email", "t@example.com");
  sh("config", "user.name", "T");
  writeFileSync(join(repo, "a.txt"), "one\n");
  sh("add", ".");
  sh("commit", "-q", "-m", "root");
  sh("switch", "-q", "-c", "work");
  writeFileSync(join(repo, "a.txt"), "one\ntwo\n");
  writeFileSync(join(repo, "b.txt"), "bee\n");
  sh("add", ".");
  sh("commit", "-q", "-m", "Add b\n\nAnd a second line in a.\nMore body.");
});

test("lists the branch's own commits first, with subject and body, then the base's", async () => {
  const commits = await listCommits(repo, "main");
  assert.deepEqual(
    commits.map((c) => [c.subject, c.own]),
    [
      ["Add b", true],
      ["root", false],
    ],
  );
  assert.equal(commits[0].body, "And a second line in a.\nMore body.");
  assert.equal(commits[0].sha, sh("rev-parse", "HEAD"));
  assert.equal(commits[0].pushed, false); // no remote
});

test("a commit's files and patches are against its parent (a root commit against nothing)", async () => {
  const head = sh("rev-parse", "HEAD");
  const files = await commitFiles(repo, head);
  assert.deepEqual(
    files.map((f) => [f.path, f.status, f.additions]),
    [
      ["a.txt", "modified", 1],
      ["b.txt", "added", 1],
    ],
  );
  const hunks = parsePatch(await commitPatch(repo, head, "a.txt"));
  assert.deepEqual(hunks[0].lines.map((l) => `${l.type}:${l.text}`), ["ctx:one", "add:two"]);
  const root = sh("rev-parse", "main");
  assert.deepEqual((await commitFiles(repo, root)).map((f) => [f.path, f.status]), [["a.txt", "added"]]);
});

test("only commit names reach git", async () => {
  await assert.rejects(commitFiles(repo, "--output=/tmp/x"), /Not a commit/);
  await assert.rejects(commitFiles(repo, "HEAD~1"), /Not a commit/);
});
