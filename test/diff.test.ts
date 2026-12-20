import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { changes, filePatch, fullPatch } from "../src/main/core/diff.ts";
import { type DiffLine, type Hunk, parsePatch, sideBySide } from "../src/shared/diff.ts";

const repo = mkdtempSync(join(tmpdir(), "superconductor-diff-"));
const sh = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();
after(() => rmSync(repo, { recursive: true, force: true }));

before(() => {
  sh("init", "-q", "-b", "main");
  sh("config", "user.email", "t@example.com");
  sh("config", "user.name", "T");
  writeFileSync(join(repo, "keep.txt"), "one\ntwo\nthree\n");
  writeFileSync(join(repo, "gone.txt"), "bye\n");
  writeFileSync(join(repo, "move.txt"), "a\nb\nc\nd\ne\n");
  sh("add", ".");
  sh("commit", "-q", "-m", "base");
  sh("switch", "-q", "-c", "work");
  // committed on the branch
  writeFileSync(join(repo, "committed.txt"), "new\n");
  sh("add", ".");
  sh("commit", "-q", "-m", "work");
  // uncommitted: modify, delete, rename, untracked text and binary
  writeFileSync(join(repo, "keep.txt"), "one\nTWO\nthree\nfour\n");
  unlinkSync(join(repo, "gone.txt"));
  renameSync(join(repo, "move.txt"), join(repo, "moved.txt"));
  sh("add", "-A", "move.txt", "moved.txt");
  writeFileSync(join(repo, "fresh.md"), "# hi\nthere\n");
  writeFileSync(join(repo, "blob.bin"), Buffer.from([1, 0, 2, 3]));
});

test("lists committed, uncommitted, renamed, deleted and untracked changes against the base", async () => {
  const c = await changes(repo, "main");
  assert.equal(c.base, sh("rev-parse", "main"));
  const byPath = Object.fromEntries(c.files.map((f) => [f.path, f]));
  assert.deepEqual(Object.keys(byPath).sort(), ["blob.bin", "committed.txt", "fresh.md", "gone.txt", "keep.txt", "moved.txt"]);
  assert.equal(byPath["committed.txt"].status, "added");
  assert.equal(byPath["gone.txt"].status, "deleted");
  assert.deepEqual([byPath["keep.txt"].status, byPath["keep.txt"].additions, byPath["keep.txt"].deletions], ["modified", 2, 1]);
  assert.equal(byPath["moved.txt"].status, "renamed");
  assert.equal(byPath["moved.txt"].oldPath, "move.txt");
  assert.deepEqual([byPath["fresh.md"].status, byPath["fresh.md"].additions], ["untracked", 2]);
  assert.equal(byPath["blob.bin"].binary, true);
});

test("patches parse into numbered lines", async () => {
  const c = await changes(repo, "main");
  const keep = c.files.find((f) => f.path === "keep.txt")!;
  const hunks = parsePatch(await filePatch(repo, c.base, keep));
  assert.equal(hunks.length, 1);
  assert.deepEqual(
    hunks[0].lines.map((l) => `${l.type}:${l.old ?? ""}:${l.new ?? ""}:${l.text}`),
    ["ctx:1:1:one", "del:2::two", "add::2:TWO", "ctx:3:3:three", "add::4:four"],
  );
  const fresh = c.files.find((f) => f.path === "fresh.md")!;
  assert.deepEqual(
    parsePatch(await filePatch(repo, c.base, fresh))[0].lines.map((l) => [l.type, l.new, l.text]),
    [["add", 1, "# hi"], ["add", 2, "there"]],
  );
});

test("the full patch for Claude covers every file, or just one", async () => {
  const all = await fullPatch(repo, "main");
  assert.match(all, /keep\.txt/);
  assert.match(all, /\+# hi/);
  assert.match(all, /Binary file blob\.bin/);
  const one = await fullPatch(repo, "main", "keep.txt");
  assert.doesNotMatch(one, /fresh\.md/);
});

test("line marks: changed where lines were replaced, new where only added, a tick where only removed", async () => {
  const { lineMarks, parsePatch } = await import("../src/shared/diff.ts");
  const patch = [
    "@@ -1,8 +1,9 @@",
    " keep 1",
    "-old 2",
    "+changed 2",
    "+brand new 3",
    " keep 4",
    "-gone 5",
    " keep 6",
    "+added 7",
    "+added 8",
    " keep 9",
    " keep 10",
  ].join("\n");
  assert.deepEqual(lineMarks(parsePatch(patch)), {
    runs: [
      { from: 2, to: 2, kind: "modified" },
      { from: 3, to: 3, kind: "added" },
      { from: 6, to: 7, kind: "added" },
    ],
    removedBefore: [5],
  });
});

test("after a merge with a merge commit, the changes are still what the branch brought in; a branch with no commits shows none", async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { execFileSync } = await import("node:child_process");
  const { changes } = await import("../src/main/core/diff.ts");
  const dir = mkdtempSync(join(tmpdir(), "superconductor-merged-"));
  const sh = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: "pipe" }).trim();
  const commit = (m: string) => sh("-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", m);
  try {
    sh("init", "-q", "-b", "main");
    writeFileSync(join(dir, "a.txt"), "a\n");
    sh("add", ".");
    commit("start");
    const fresh = sh("rev-parse", "HEAD");
    sh("checkout", "-q", "-b", "feature");
    writeFileSync(join(dir, "sms.txt"), "European numbers only\n");
    sh("add", ".");
    commit("Only send SMS to European numbers");
    // main moves on, then the PR is merged with a merge commit.
    sh("checkout", "-q", "main");
    writeFileSync(join(dir, "other.txt"), "someone else\n");
    sh("add", ".");
    commit("another PR");
    sh("-c", "user.email=t@e", "-c", "user.name=T", "merge", "-q", "--no-ff", "-m", "Merge pull request #202", "feature");
    sh("checkout", "-q", "feature");
    assert.deepEqual((await changes(dir, "main")).files.map((f) => f.path), ["sms.txt"], "what the PR brought in, not nothing");
    // A branch with no commits of its own, behind main: nothing to show (not someone else's merge).
    sh("checkout", "-q", "-b", "empty", fresh);
    assert.deepEqual((await changes(dir, "main")).files, []);
    // Started at main's tip; then someone merged main into their own branch and that branch into main:
    // still nothing (their "Merge branch 'main' into …" did not bring this branch in).
    sh("checkout", "-q", "main");
    const tip = sh("rev-parse", "HEAD");
    sh("checkout", "-q", "-b", "theirs", fresh);
    writeFileSync(join(dir, "theirs.txt"), "theirs\n");
    sh("add", ".");
    commit("their work");
    sh("-c", "user.email=t@e", "-c", "user.name=T", "merge", "-q", "--no-ff", "-m", "Merge branch 'main' into theirs", "main");
    sh("checkout", "-q", "main");
    sh("-c", "user.email=t@e", "-c", "user.name=T", "merge", "-q", "--no-ff", "-m", "Merge pull request #203", "theirs");
    sh("checkout", "-q", "-b", "behind", tip);
    assert.deepEqual((await changes(dir, "main")).files, [], "behind main is not a change of its own");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("change blocks: one per run of added/removed lines, a delete-then-add counting once, across hunks", async () => {
  const { changeBlocks, lineMarks, markStops, parsePatch } = await import("../src/shared/diff.ts");
  const patch = [
    "@@ -1,6 +1,6 @@",
    " keep 1", // 0
    "-old 2", // 1: change 1 (delete then add)
    "+new 2", // 2
    " keep 3", // 3
    "+added 4", // 4: change 2
    " keep 5", // 5
    "-gone 6", // 6: change 3
    "@@ -20,3 +20,2 @@",
    "+right after the hunk header", // 7: change 4 (a new hunk is a new change)
    " keep 21", // 8
    "-the last line", // 9: change 5, removed at the end of the file
  ].join("\n");
  const hunks = parsePatch(patch);
  assert.deepEqual(changeBlocks(hunks), [1, 4, 6, 7, 9]);
  assert.deepEqual(changeBlocks(parsePatch("@@ -1,2 +1,2 @@\n a\n b")), [], "only context: no changes");
  // Changed mode: the starts of the marked runs and the removal ticks, in file order.
  const marks = lineMarks(hunks);
  assert.deepEqual(marks.runs.map((r) => r.from), [2, 4, 20]);
  assert.deepEqual(marks.removedBefore, [6, 22]);
  assert.deepEqual(markStops(marks), [2, 4, 6, 20, 22]);
  assert.deepEqual(markStops({ runs: [{ from: 5, to: 6, kind: "modified" }], removedBefore: [5, 1] }), [1, 5], "sorted, without repeats");
  const replaced = lineMarks(parsePatch("@@ -1,3 +1,4 @@\n a\n-b\n+B\n+C\n d"));
  assert.equal(replaced.runs.length, 2, "a changed line then a new one: two runs…");
  assert.deepEqual(markStops(replaced), [2], "…but one change to jump to");
});

test("next stop: steps through the changes and holds at both ends instead of wrapping", async () => {
  const { nextStop } = await import("../src/shared/diff.ts");
  const stops = [3, 10, 40];
  assert.equal(nextStop(stops, -1, 1), 0, "nothing picked yet: Next goes to the first");
  assert.equal(nextStop(stops, -1, -1), 0, "nothing picked yet: Previous also goes to the first");
  assert.equal(nextStop(stops, 0, 1), 1);
  assert.equal(nextStop(stops, 1, 1), 2);
  assert.equal(nextStop(stops, 2, 1), 2, "held at the last");
  assert.equal(nextStop(stops, 2, -1), 1);
  assert.equal(nextStop(stops, 0, -1), 0, "held at the first");
  assert.equal(nextStop([], -1, 1), -1, "no changes: nowhere to go");
});

// sideBySide: lines written as "-a", "+b", " c"
const hunkOf = (...ls: string[]): Hunk => {
  let o = 1;
  let n = 1;
  const lines: DiffLine[] = ls.map((s) =>
    s[0] === "-" ? { type: "del", old: o++, text: s.slice(1) } : s[0] === "+" ? { type: "add", new: n++, text: s.slice(1) } : { type: "ctx", old: o++, new: n++, text: s.slice(1) },
  );
  return { header: "@@ -1 +1 @@", lines };
};
const show = (rows: ReturnType<typeof sideBySide>) => rows.map((r) => `${r.left ? (r.left.type === "del" ? "-" : " ") + r.left.text : "."}|${r.right ? (r.right.type === "add" ? "+" : " ") + r.right.text : "."}`);

test("sideBySide: a context line fills both sides", () => {
  const rows = sideBySide([hunkOf(" a", " b")]);
  assert.deepEqual(show(rows), [" a| a", " b| b"]);
  assert.equal(rows[0]!.left, rows[0]!.right);
});

test("sideBySide: removed and added lines are paired in order", () => {
  assert.deepEqual(show(sideBySide([hunkOf(" a", "-b", "-c", "+B", "+C", " d")])), [" a| a", "-b|+B", "-c|+C", " d| d"]);
});

test("sideBySide: more removed than added leaves the new side empty", () => {
  assert.deepEqual(show(sideBySide([hunkOf("-a", "-b", "-c", "+A", " d")])), ["-a|+A", "-b|.", "-c|.", " d| d"]);
});

test("sideBySide: more added than removed leaves the old side empty", () => {
  assert.deepEqual(show(sideBySide([hunkOf(" x", "-a", "+A", "+B", "+C")])), [" x| x", "-a|+A", ".|+B", ".|+C"]);
});

test("sideBySide: each change in a hunk, and each hunk, is paired on its own", () => {
  const rows = sideBySide([hunkOf("-a", " b", "+c", " d", "-e", "+E"), hunkOf("+z")]);
  assert.deepEqual(show(rows), ["-a|.", " b| b", ".|+c", " d| d", "-e|+E", ".|+z"]);
});
