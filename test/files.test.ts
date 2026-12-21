// The Files tab: what git sees in a worktree, and reading one file without leaving it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { linkDir, tryLinkFile } from "./helpers/symlink.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { listDir, listFiles, readFileAt, readRepoFile, writeRepoFile } from "../src/main/core/files.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-files-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const repo = join(tmp, "repo");
mkdirSync(join(repo, "src"), { recursive: true });
mkdirSync(join(repo, "node_modules", "x"), { recursive: true });
execFileSync("git", ["init", "-q", repo]);
writeFileSync(join(repo, ".gitignore"), "node_modules/\n.env\n");
writeFileSync(join(repo, ".env"), "SECRET=1\n");
writeFileSync(join(repo, "src", "a.ts"), "export const a = 1;\n");
writeFileSync(join(repo, "node_modules", "x", "index.js"), "");
execFileSync("git", ["add", "."], { cwd: repo });
writeFileSync(join(repo, "new.md"), "# new\n"); // untracked
writeFileSync(join(repo, "logo.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
writeFileSync(join(repo, "data.bin"), Buffer.from([1, 0, 2, 0]));
writeFileSync(join(tmp, "secret.txt"), "outside\n");

test("lists tracked and untracked files, not ignored ones", async () => {
  const { files, truncated, ignored, ignoredDirs } = await listFiles(repo);
  assert.deepEqual(files, [".gitignore", "data.bin", "logo.png", "new.md", "src/a.ts"]);
  assert.equal(truncated, false);
  // What git ignores, apart: files one by one, folders as one entry (read when opened).
  assert.deepEqual(ignored, [".env"]);
  assert.deepEqual(ignoredDirs, ["node_modules"]);
  assert.deepEqual(listDir(repo, "node_modules"), { files: [], dirs: ["node_modules/x"], truncated: false });
  assert.deepEqual(listDir(repo, "node_modules/x"), { files: ["node_modules/x/index.js"], dirs: [], truncated: false });
  assert.throws(() => listDir(repo, "../"), /Not a path inside the repo/);
  assert.equal(readRepoFile(repo, ".env").kind, "text", "an ignored file opens like any other");
});

test("reads text, images and binaries, and never leaves the worktree", () => {
  assert.deepEqual(readRepoFile(repo, "src/a.ts"), { kind: "text", size: 20, text: "export const a = 1;\n" });
  assert.match((readRepoFile(repo, "logo.png") as { dataUrl: string }).dataUrl, /^data:image\/png;base64,/);
  assert.equal(readRepoFile(repo, "data.bin").kind, "binary");
  assert.throws(() => readRepoFile(repo, "../secret.txt"), /Not a path inside the repo/);
  assert.throws(() => readRepoFile(repo, join(tmp, "secret.txt")), /Not a path inside the repo/);
});

test("a link that points out of the worktree is refused (a folder link; a file link where the OS allows one)", (t) => {
  // In a worktree of its own, so the links do not change what the other tests list.
  const linked = join(tmp, "linked");
  const outside = join(tmp, "outside");
  mkdirSync(linked);
  mkdirSync(outside);
  writeFileSync(join(outside, "secret.txt"), "outside\n");
  // A folder link: a junction on Windows (no privilege needed), a plain symlink elsewhere ("junction" is ignored there).
  linkDir(outside, join(linked, "out"));
  assert.throws(() => readRepoFile(linked, "out/secret.txt"), /points outside the repo/);
  assert.throws(() => listDir(linked, "out"), /points outside the repo/);
  if (!tryLinkFile(join(outside, "secret.txt"), join(linked, "link.txt"))) {
    t.diagnostic("file symlinks need Developer Mode on Windows: only the folder link was checked");
    return;
  }
  assert.throws(() => readRepoFile(linked, "link.txt"), /points outside the repo/);
});

test("a file as it was at a commit: text, missing, refused outside the repo", async () => {
  execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "base"], { cwd: repo });
  writeFileSync(join(repo, "src", "a.ts"), "export const a = 2;\n");
  assert.deepEqual(await readFileAt(repo, "HEAD", "src/a.ts"), { kind: "text", size: 20, text: "export const a = 1;\n" });
  assert.equal(await readFileAt(repo, "HEAD", "new.md"), null, "untracked: not in the commit");
  await assert.rejects(readFileAt(repo, "HEAD", "../secret.txt"), /Not a path inside the repo/);
});

test("writes a file inside the repo, never outside it, and not over a change made since it was opened", (t) => {
  const w = join(tmp, "writable");
  const outside = join(tmp, "outside-w");
  mkdirSync(join(w, "src"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(join(w, "src", "e.ts"), "one\r\ntwo\r\n");
  writeFileSync(join(outside, "secret.txt"), "outside\n");
  writeRepoFile(w, "src/e.ts", "one\r\nTWO\r\n", "one\r\ntwo\r\n");
  assert.equal(readFileSync(join(w, "src", "e.ts"), "utf8"), "one\r\nTWO\r\n");
  assert.throws(() => writeRepoFile(w, "src/e.ts", "x", "one\r\ntwo\r\n"), /Changed on disk since you opened it/);
  assert.equal(readFileSync(join(w, "src", "e.ts"), "utf8"), "one\r\nTWO\r\n", "refused: left as it was");
  assert.throws(() => writeRepoFile(w, "../outside-w/secret.txt", "x", "outside\n"), /Not a path inside the repo/);
  assert.throws(() => writeRepoFile(w, join(outside, "secret.txt"), "x", "outside\n"), /Not a path inside the repo/);
  linkDir(outside, join(w, "out"));
  assert.throws(() => writeRepoFile(w, "out/secret.txt", "x", "outside\n"), /points outside the repo/);
  if (tryLinkFile(join(outside, "secret.txt"), join(w, "link.txt"))) {
    assert.throws(() => writeRepoFile(w, "link.txt", "x", "outside\n"), /points outside the repo/);
  } else t.diagnostic("file symlinks need Developer Mode on Windows: only the folder link was checked");
  assert.equal(readFileSync(join(outside, "secret.txt"), "utf8"), "outside\n");
});
