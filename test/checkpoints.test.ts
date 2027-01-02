// Turn checkpoints (core/checkpoints.ts) against real temp git repos: hidden refs, nothing else touched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { copy, drop, dropTurns, dropUndo, find, keepForUndo, list, refusal, restore, snapshot, TURN_REFS, turnRef, undoRefusal, undoRewind } from "../src/main/core/checkpoints.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-checkpoints-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const gitIn = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", ...args], { cwd, encoding: "utf8", stdio: "pipe" }).trim();

/** A repo with a commit, a .gitignore, an ignored .env and an untracked file; a bare origin when asked. */
function repo(name: string, withOrigin = false): { dir: string; sh: (...args: string[]) => string } {
  const dir = join(tmp, name);
  mkdirSync(dir, { recursive: true });
  const sh = (...args: string[]) => gitIn(dir, ...args);
  sh("init", "-q", "-b", "main");
  writeFileSync(join(dir, ".gitignore"), ".env\n");
  writeFileSync(join(dir, "a.txt"), "a1\n");
  writeFileSync(join(dir, "b.txt"), "b1\n");
  sh("add", ".");
  sh("commit", "-q", "-m", "first");
  if (withOrigin) {
    const bare = join(tmp, `${name}.git`);
    gitIn(tmp, "init", "-q", "--bare", bare);
    sh("remote", "add", "origin", bare);
    sh("push", "-q", "-u", "origin", "main");
  }
  return { dir, sh };
}

const read = (dir: string, f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8") : null);

test("a snapshot leaves HEAD, the branch, the index and git status as they were, and makes no branch", async () => {
  const { dir, sh } = repo("untouched");
  writeFileSync(join(dir, "a.txt"), "a2\n");
  writeFileSync(join(dir, "staged.txt"), "s\n");
  sh("add", "staged.txt");
  writeFileSync(join(dir, "new.txt"), "n\n");
  writeFileSync(join(dir, ".env"), "SECRET=1\n");
  const before = { head: sh("rev-parse", "HEAD"), branch: sh("branch", "--show-current"), status: sh("status", "--porcelain"), cached: sh("diff", "--cached", "--name-status"), branches: sh("branch", "--list") };

  const sha = await snapshot(dir, "chat-1", 1);

  assert.deepEqual(
    { head: sh("rev-parse", "HEAD"), branch: sh("branch", "--show-current"), status: sh("status", "--porcelain"), cached: sh("diff", "--cached", "--name-status"), branches: sh("branch", "--list") },
    before,
  );
  assert.equal(sh("rev-parse", turnRef("chat-1", 1)), sha);
  assert.equal(sh("rev-parse", `${sha}^`), before.head, "its parent is HEAD at that turn");
  assert.ok(turnRef("chat-1", 1).startsWith(`${TURN_REFS}/chat-1/`));
  assert.equal(sh("for-each-ref", "refs/heads").split("\n").length, 1, "no new branch");
  assert.equal(sh("log", "--oneline", "main").split("\n").length, 1, "the branch's log is unchanged");
});

test("an untracked file is in the snapshot, an ignored one is not", async () => {
  const { dir, sh } = repo("captured");
  writeFileSync(join(dir, "new.txt"), "n\n");
  writeFileSync(join(dir, ".env"), "SECRET=1\n");
  const sha = await snapshot(dir, "chat-1", 0);
  const files = sh("ls-tree", "-r", "--name-only", sha).split("\n");
  assert.ok(files.includes("new.txt"));
  assert.ok(!files.includes(".env"));
  assert.equal(sh("show", `${sha}:new.txt`), "n");
});

test("an edit of the same size in the second the index was written is in the snapshot", async () => {
  const { dir, sh } = repo("same-second");
  // Only the change time would give it away, and a test cannot set that one.
  sh("config", "core.trustctime", "false");
  const second = Math.floor(Date.now() / 1000) - 10;
  const file = join(dir, "a.txt");
  utimesSync(file, second, second);
  sh("update-index", "--refresh");
  writeFileSync(file, "a2\n");
  utimesSync(file, second, second);
  utimesSync(join(dir, ".git", "index"), second, second);
  const sha = await snapshot(dir, "chat-1", 1);
  assert.equal(sh("show", `${sha}:a.txt`), "a2");
});

test("restore brings back modified, deleted and untracked files exactly, and removes files made after", async () => {
  const { dir, sh } = repo("restore");
  writeFileSync(join(dir, "a.txt"), "a-at-turn\n");
  rmSync(join(dir, "b.txt"));
  writeFileSync(join(dir, "untracked.txt"), "u\n");
  writeFileSync(join(dir, ".env"), "KEEP=1\n");
  const status = sh("status", "--porcelain");
  const sha = await snapshot(dir, "chat-1", 1);

  // The agent's next turn: more edits, a deleted file back, a new file, a staged file.
  writeFileSync(join(dir, "a.txt"), "a-later\n");
  writeFileSync(join(dir, "b.txt"), "b-again\n");
  rmSync(join(dir, "untracked.txt"));
  writeFileSync(join(dir, "later.txt"), "l\n");
  mkdirSync(join(dir, "dir"));
  writeFileSync(join(dir, "dir", "deep.txt"), "d\n");
  sh("add", "later.txt");

  assert.equal(await refusal(dir, sha), null);
  await restore(dir, sha);

  assert.equal(read(dir, "a.txt"), "a-at-turn\n");
  assert.equal(read(dir, "b.txt"), null);
  assert.equal(read(dir, "untracked.txt"), "u\n");
  assert.equal(read(dir, "later.txt"), null);
  assert.equal(read(dir, "dir/deep.txt"), null);
  assert.equal(read(dir, ".env"), "KEEP=1\n", "ignored files stay");
  assert.equal(sh("status", "--porcelain"), status, "the same uncommitted changes as at that turn");
});

test("restore after an unpushed commit resets the branch to where it was at that turn", async () => {
  const { dir, sh } = repo("unpushed");
  writeFileSync(join(dir, "a.txt"), "a-at-turn\n");
  const head = sh("rev-parse", "HEAD");
  const sha = await snapshot(dir, "chat-1", 2);
  writeFileSync(join(dir, "c.txt"), "c\n");
  sh("add", "-A");
  sh("commit", "-q", "-m", "the agent's commit");
  assert.equal(await refusal(dir, sha), null);
  await restore(dir, sha);
  assert.equal(sh("rev-parse", "HEAD"), head);
  assert.equal(sh("branch", "--show-current"), "main");
  assert.equal(read(dir, "c.txt"), null);
  assert.equal(read(dir, "a.txt"), "a-at-turn\n");
  assert.equal(sh("status", "--porcelain"), "M a.txt");
});

test("going back is refused when a later commit is already pushed", async () => {
  const { dir, sh } = repo("pushed", true);
  const sha = await snapshot(dir, "chat-1", 1);
  writeFileSync(join(dir, "c.txt"), "c\n");
  sh("add", "-A");
  sh("commit", "-q", "-m", "pushed later");
  // Committed but not pushed: fine.
  assert.equal(await refusal(dir, sha), null);
  sh("push", "-q", "origin", "main");
  assert.match(String(await refusal(dir, sha)), /1 commit made since that turn is already pushed/);
});

test("list, find, copy and drop: the chat's checkpoints by turn", async () => {
  const { dir, sh } = repo("listing");
  for (const n of [0, 1, 2, 10]) await snapshot(dir, "chat-a", n);
  await snapshot(dir, "chat-b", 1);
  assert.deepEqual((await list(dir, "chat-a")).map((c) => c.n), [0, 1, 2, 10]);
  const one = await find(dir, "chat-a", 1);
  assert.equal(one?.parent, sh("rev-parse", "HEAD"));
  await copy(dir, "chat-a", "chat-c", [0, 1]);
  assert.deepEqual((await list(dir, "chat-c")).map((c) => [c.n, c.sha]), [
    [0, (await find(dir, "chat-a", 0))!.sha],
    [1, one!.sha],
  ]);
  assert.equal(await drop(dir, "chat-a", 1), 2);
  assert.deepEqual((await list(dir, "chat-a")).map((c) => c.n), [0, 1]);
  await drop(dir, "chat-a");
  assert.deepEqual(await list(dir, "chat-a"), []);
  assert.deepEqual((await list(dir, "chat-b")).map((c) => c.n), [1], "another chat's are left");
});

test("dropTurns: a feature's chats' checkpoints go in every repo it had (archived or deleted), others' stay", async () => {
  const a = repo("drop-a");
  const b = repo("drop-b");
  await snapshot(a.dir, "chat-1", 0);
  await snapshot(b.dir, "chat-1", 0);
  await snapshot(b.dir, "chat-2", 3);
  await snapshot(b.dir, "other", 1);
  const r = (dir: string) => ({ name: "x", source: dir, path: dir, branch: "main", baseRef: "main", setup: "none" as const });
  await dropTurns({ repos: [r(a.dir)], dropped: [{ ...r(b.dir), droppedAt: "" } as never] }, ["chat-1", "chat-2"]);
  assert.equal(a.sh("for-each-ref", TURN_REFS), "");
  assert.deepEqual(b.sh("for-each-ref", "--format=%(refname)", TURN_REFS).split("\n"), [turnRef("other", 1)]);
});

test("keepForUndo, undoRewind: a rewind undone brings back the branch, the files and the later turns; list and drop(after) ignore what it keeps", async () => {
  const { dir, sh } = repo("undo");
  const t1 = await snapshot(dir, "chat-1", 1);
  writeFileSync(join(dir, "a.txt"), "a2\n");
  sh("add", "-A");
  sh("commit", "-q", "-m", "the agent's commit");
  await snapshot(dir, "chat-1", 2);
  writeFileSync(join(dir, "new.txt"), "n\n");
  const head = sh("rev-parse", "HEAD");

  await keepForUndo(dir, "chat-1", 1);
  assert.deepEqual((await list(dir, "chat-1")).map((c) => c.n), [1], "turn 2 is parked, not listed");
  assert.equal(await drop(dir, "chat-1", 1), 0, "drop(after) leaves what the undo keeps");
  await restore(dir, t1);
  assert.equal(read(dir, "new.txt"), null);
  assert.equal(read(dir, "a.txt"), "a1\n");
  assert.equal(await undoRefusal(dir, "chat-1", 1), null);

  await undoRewind(dir, "chat-1");
  assert.equal(sh("rev-parse", "HEAD"), head, "the branch is back where it was");
  assert.equal(read(dir, "a.txt"), "a2\n");
  assert.equal(read(dir, "new.txt"), "n\n");
  assert.equal(sh("status", "--porcelain"), "?? new.txt", "untracked again");
  assert.deepEqual((await list(dir, "chat-1")).map((c) => c.n), [1, 2]);
  assert.equal(sh("for-each-ref", "--format=%(refname)", `${TURN_REFS}/chat-1/`).includes("undo"), false);
});

test("undoRefusal: nothing kept, a commit or a file changed since the rewind; dropUndo lets it go", async () => {
  const { dir, sh } = repo("undo-refused");
  const t1 = await snapshot(dir, "chat-1", 1);
  writeFileSync(join(dir, "a.txt"), "a2\n");
  assert.match(String(await undoRefusal(dir, "chat-1", 1)), /not saved/);
  await keepForUndo(dir, "chat-1", 1);
  await restore(dir, t1);
  writeFileSync(join(dir, "b.txt"), "changed by hand\n");
  assert.match(String(await undoRefusal(dir, "chat-1", 1)), /files changed since the rewind/);
  sh("add", "-A");
  sh("commit", "-q", "-m", "by hand");
  assert.match(String(await undoRefusal(dir, "chat-1", 1)), /commits were made since the rewind/);
  await dropUndo(dir, "chat-1");
  assert.equal(sh("for-each-ref", "--format=%(refname)", `${TURN_REFS}/chat-1/`), turnRef("chat-1", 1));
});
