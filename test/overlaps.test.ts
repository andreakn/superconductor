import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { type FileSet, Overlaps, overlapsOf, pathsOf, sourceKey } from "../src/main/core/overlaps.ts";
import type { Feature, FeatureRepo } from "../src/shared/types.ts";

const set = (featureId: string, source: string, files: string[], repo = source.split("/").pop()!): FileSet => ({ featureId, song: `song-${featureId}`, repo, source, files });

test("two features overlap only where the same repo's files meet; never with themselves", () => {
  const all = overlapsOf([
    set("f1", "/src/a", ["x.ts", "y.ts"]),
    set("f1", "/src/b", ["z.ts"]),
    set("f2", "/src/a", ["y.ts", "w.ts"]),
    set("f2", "/src/b", ["q.ts"]),
    // The same path in another repo is another file.
    set("f3", "/src/b", ["x.ts", "y.ts"]),
  ]);
  assert.deepEqual(all, {
    f1: [{ repo: "a", other: { featureId: "f2", song: "song-f2" }, files: ["y.ts"] }],
    f2: [{ repo: "a", other: { featureId: "f1", song: "song-f1" }, files: ["y.ts"] }],
  });
  // A feature's own sets never pair, even over two worktrees of one source.
  assert.deepEqual(overlapsOf([set("f1", "/src/a", ["x.ts"], "a"), set("f1", "/src/a/", ["x.ts"], "a-2")]), {});
});

test("sources are compared as paths, and each side names its own repo", () => {
  const all = overlapsOf([set("f1", "/src/app/", ["x.ts"], "app"), set("f2", "/src/app", ["x.ts"], "app-copy")]);
  assert.equal(all.f1?.[0]?.repo, "app");
  assert.equal(all.f2?.[0]?.repo, "app-copy");
  assert.equal(sourceKey("C:\\Code\\App\\", "win32"), sourceKey("c:\\code\\app", "win32"));
});

test("a rename counts under both its old and its new path", () => {
  const files = pathsOf({ files: [{ path: "new.ts", oldPath: "old.ts", status: "renamed", additions: 0, deletions: 0, binary: false }, { path: "a.ts", status: "modified", additions: 1, deletions: 0, binary: false }] });
  assert.deepEqual(files, ["a.ts", "new.ts", "old.ts"]);
  const all = overlapsOf([set("f1", "/src/a", files), set("f2", "/src/a", ["old.ts"])]);
  assert.deepEqual(all.f2?.[0]?.files, ["old.ts"]);
});

const repo = (name: string, source: string, path = `/w/${name}`): FeatureRepo => ({ name, source, path, branch: "b", baseRef: "origin/main", setup: "done" }) as FeatureRepo;
const feature = (id: string, repos: FeatureRepo[], more: Partial<Feature> = {}): Feature => ({ id, name: `song-${id}`, folder: `/f/${id}`, repos, archived: false, ...more }) as Feature;

test("archived features and standalone chats are left out; a repo that cannot be read keeps its last files", async () => {
  const files: Record<string, string[] | Error> = { "/w/1": ["s.ts"], "/w/2": ["s.ts"], "/w/3": ["s.ts"], "/w/4": ["s.ts"] };
  const o = new Overlaps(async (path) => {
    const f = files[path];
    if (f instanceof Error) throw f;
    return { files: (f ?? []).map((p) => ({ path: p, status: "modified" as const, additions: 1, deletions: 0, binary: false })) };
  });
  const fs = [
    feature("a", [repo("app", "/src/app", "/w/1")]),
    feature("b", [repo("app", "/src/app", "/w/2")], { title: "Other" }),
    feature("old", [repo("app", "/src/app", "/w/3")], { archived: true }),
    feature("chat", [repo("app", "/src/app", "/w/4")], { kind: "chat" }),
  ];
  assert.equal(await o.refresh(fs), true);
  assert.deepEqual(Object.keys(o.all()).sort(), ["a", "b"]);
  assert.deepEqual(o.of("a"), [{ repo: "app", other: { featureId: "b", song: "song-b", title: "Other" }, files: ["s.ts"] }]);
  assert.deepEqual(o.of("a", "other-repo"), []);
  assert.ok(o.at > 0);
  // Nothing new: no change to tell.
  assert.equal(await o.refresh(fs), false);
  // A git call that fails keeps the repo's last files; a feature that is gone drops out.
  files["/w/2"] = new Error("git hung");
  assert.equal(await o.refresh(fs), false);
  assert.equal(await o.refresh(fs.filter((f) => f.id !== "b")), true);
  assert.deepEqual(o.all(), {});
});

// Integration: one origin, two worktrees on their own branches, each changing shared.txt (one committed, one not)
// and files of their own. The overlap is shared.txt, both ways.
const dir = mkdtempSync(join(tmpdir(), "superconductor-overlaps-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("two worktrees of one repo that change the same file overlap on exactly that file", async () => {
  const origin = join(dir, "origin");
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  execFileSync("git", ["init", "-q", "-b", "main", origin], { stdio: "pipe" });
  git(origin, "config", "user.email", "t@example.com");
  git(origin, "config", "user.name", "T");
  writeFileSync(join(origin, "shared.txt"), "one\ntwo\n");
  writeFileSync(join(origin, "other.txt"), "x\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "base");
  const wa = join(dir, "a");
  const wb = join(dir, "b");
  git(origin, "worktree", "add", "-q", "-b", "feature/a", wa, "main");
  git(origin, "worktree", "add", "-q", "-b", "feature/b", wb, "main");
  // A: shared.txt committed, plus a file of its own.
  writeFileSync(join(wa, "shared.txt"), "one\nTWO\n");
  writeFileSync(join(wa, "a-only.txt"), "a\n");
  git(wa, "add", ".");
  git(wa, "commit", "-q", "-m", "a");
  // B: shared.txt changed but not committed, an untracked file, and a change to other.txt.
  writeFileSync(join(wb, "shared.txt"), "ONE\ntwo\n");
  writeFileSync(join(wb, "b-only.txt"), "b\n");
  writeFileSync(join(wb, "other.txt"), "y\n");

  const r = (path: string): FeatureRepo => ({ name: "origin", source: origin, path, branch: "x", baseRef: "main", setup: "done" }) as FeatureRepo;
  const o = new Overlaps();
  assert.equal(await o.refresh([feature("a", [r(wa)]), feature("b", [r(wb)])]), true);
  assert.deepEqual(o.of("a").map((x) => [x.other.featureId, x.files]), [["b", ["shared.txt"]]]);
  assert.deepEqual(o.of("b").map((x) => [x.other.featureId, x.files]), [["a", ["shared.txt"]]]);
});
