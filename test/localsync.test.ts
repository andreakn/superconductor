import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { copyLocalFiles, findLocalFiles, localDrift } from "../src/main/core/localfiles.ts";
import { LocalSync } from "../src/main/core/localsync.ts";
import { Store } from "../src/main/core/store.ts";
import { changedSpan, foldSame, lineDiff, sideBySide } from "../src/shared/linediff.ts";
import type { Feature, FeatureRepo, LocalDrift } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-localsync-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@e", ...args], { cwd, stdio: "pipe" });

/** A main checkout with .env and app.local.json ignored, and worktrees of it with copies of both. */
function setup(name: string) {
  const source = join(tmp, name, "main");
  mkdirSync(source, { recursive: true });
  git(source, "init", "-q");
  writeFileSync(join(source, ".gitignore"), ".env\n*.local.*\n");
  git(source, "add", ".gitignore");
  git(source, "commit", "-q", "-m", "init");
  writeFileSync(join(source, ".env"), "A=1\n");
  writeFileSync(join(source, "app.local.json"), "{}\n");
  const worktree = (n: string) => {
    const w = join(tmp, name, n);
    git(source, "worktree", "add", "-q", "-b", n, w);
    return { path: w, base: copyLocalFiles(source, w, [".env", "app.local.json"]) };
  };
  return { source, worktree };
}

test("drift says which side changed since the copy, and what is new", () => {
  const { source, worktree } = setup("drift");
  const w = worktree("feature");
  const files = [".env", "app.local.json"];
  assert.deepEqual(localDrift(source, w.path, files, w.base).drift, [], "in step after the copy");

  writeFileSync(join(source, ".env"), "A=2\n");
  assert.deepEqual(localDrift(source, w.path, files, w.base).drift, [{ path: ".env", change: "source" }]);
  writeFileSync(join(w.path, "app.local.json"), '{"mine":1}\n');
  assert.deepEqual(localDrift(source, w.path, files, w.base).drift, [
    { path: ".env", change: "source" },
    { path: "app.local.json", change: "feature" },
  ]);
  writeFileSync(join(w.path, ".env"), "A=3\n");
  assert.equal(localDrift(source, w.path, files, w.base).drift[0].change, "both");
  assert.equal(localDrift(source, w.path, files, {}).drift[0].change, "differs", "no baseline: direction unknown");

  writeFileSync(join(source, "new.local.txt"), "x");
  assert.deepEqual(localDrift(source, w.path, [...files, "new.local.txt"], w.base).drift.at(-1), { path: "new.local.txt", change: "new" });
  unlinkSync(join(w.path, "app.local.json"));
  assert.deepEqual(localDrift(source, w.path, files, w.base).drift.at(-1), { path: "app.local.json", change: "feature-deleted" }, "deleted in the feature after the copy");

  // Same content on both sides again: in step, and that is the new baseline.
  writeFileSync(join(w.path, ".env"), "A=2\n");
  const r = localDrift(source, w.path, files, w.base);
  assert.ok(!r.drift.some((d) => d.path === ".env"));
  assert.notEqual(r.base[".env"], w.base[".env"]);
});

test("take, send and leave as is; a sent change is offered to the other features", async () => {
  const { source, worktree } = setup("sync");
  const a = worktree("a");
  const b = worktree("b");
  const repo = (w: { path: string; base: Record<string, string> }): FeatureRepo => ({ name: "shop", source, path: w.path, branch: "x", baseRef: "origin/main", setup: "none", copied: [".env", "app.local.json"], localBase: w.base });
  const store = new Store(join(tmp, "state.json"));
  const fa = { id: "a", name: "a", archived: false, repos: [repo(a)] } as unknown as Feature;
  const fb = { id: "b", name: "b", archived: false, repos: [repo(b)] } as unknown as Feature;
  store.update((s) => ({ ...s, features: [fa, fb] }));
  const sync = new LocalSync({ store, patterns: () => [".env", "*.local.*"] });
  const driftOf = (id: string) => store.get().features.find((f) => f.id === id)!.repos[0].localDrift;

  await sync.check();
  assert.equal(driftOf("a"), undefined);

  // Changed in feature a: offered back to the main checkout.
  writeFileSync(join(a.path, ".env"), "A=from-a\n");
  await sync.check();
  assert.deepEqual(driftOf("a"), [{ path: ".env", change: "feature" }]);
  assert.equal(driftOf("b"), undefined);
  assert.equal((await sync.sync("a", "shop", ["app.local.json"], "send")).ok, false, "only files out of step");

  // Sent: the main checkout has it, and feature b is offered it at once.
  assert.ok((await sync.sync("a", "shop", [".env"], "send")).ok);
  assert.equal(readFileSync(join(source, ".env"), "utf8"), "A=from-a\n");
  assert.equal(driftOf("a"), undefined);
  assert.deepEqual(driftOf("b"), [{ path: ".env", change: "source" }]);

  // Feature b leaves it as is, until either copy changes again.
  assert.ok((await sync.sync("b", "shop", [".env"], "keep")).ok);
  await sync.check();
  assert.equal(driftOf("b"), undefined);
  writeFileSync(join(source, ".env"), "A=again\n");
  await sync.check();
  assert.deepEqual(driftOf("b"), [{ path: ".env", change: "source" }]);

  // Takes it.
  assert.ok((await sync.sync("b", "shop", [".env"], "take")).ok);
  assert.equal(readFileSync(join(b.path, ".env"), "utf8"), "A=again\n");
  assert.equal(driftOf("b"), undefined);
  assert.equal(store.get().features.find((f) => f.id === "b")!.repos[0].localKept, undefined);
});

/** Features a and b on one main checkout, their sync (with a clock that only moves when told to), and helpers. */
function duo(name: string, over: Partial<FeatureRepo> = {}) {
  const { source, worktree } = setup(name);
  const paths: Record<string, string> = {};
  const feature = (id: string) => {
    const w = worktree(id);
    paths[id] = w.path;
    const repo: FeatureRepo = { name: "shop", source, path: w.path, branch: id, baseRef: "origin/main", setup: "none", copied: Object.keys(w.base), localBase: w.base, ...over };
    return { id, name: id, archived: false, repos: [repo] } as unknown as Feature;
  };
  const store = new Store(join(tmp, `${name}.json`));
  const features = [feature("a"), feature("b")];
  store.update((s) => ({ ...s, features }));
  const clock = { now: 1_000_000 };
  const rules = { patterns: [".env", "*.local.*"] };
  const scans: string[] = [];
  let running = 0;
  const sync = new LocalSync({
    store,
    patterns: () => rules.patterns,
    now: () => clock.now,
    scan: async (root, patterns) => {
      if (root !== source) {
        assert.equal(++running, 1, "one worktree at a time");
        scans.push(root);
      }
      try {
        return await findLocalFiles(root, patterns);
      } finally {
        if (root !== source) running--;
      }
    },
  });
  const repoOf = (id: string) => store.get().features.find((f) => f.id === id)!.repos[0];
  const patch = (id: string, p: Partial<FeatureRepo>) => store.update((s) => ({ ...s, features: s.features.map((f) => (f.id === id ? { ...f, repos: [{ ...f.repos[0], ...p }] } : f)) }));
  return {
    source, store, sync, clock, rules, scans, repoOf, patch,
    a: paths.a,
    b: paths.b,
    drift: (id: string): LocalDrift[] => repoOf(id).localDrift ?? [],
    /** A look that scans everything afresh. */
    look: () => sync.check(() => true),
    act: (id: string, how: "take" | "send" | "keep", ...files: string[]) => sync.sync(id, "shop", files, how),
  };
}
const write = (root: string, rel: string, text: string) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const read = (root: string, rel: string) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), "utf8") : null);

test("deleted in the main checkout: delete it here too, or put it back there", async () => {
  const t = duo("source-deleted");
  unlinkSync(join(t.source, ".env"));
  await t.sync.check();
  assert.deepEqual(t.drift("a"), [{ path: ".env", change: "source-deleted" }]);
  assert.deepEqual(t.drift("b"), [{ path: ".env", change: "source-deleted" }]);

  assert.ok((await t.act("a", "take", ".env")).ok);
  assert.equal(read(t.a, ".env"), null);
  assert.deepEqual(t.drift("a"), []);
  assert.equal(t.repoOf("a").localBase![".env"], undefined, "gone on both sides: no baseline left");
  assert.equal(read(t.b, ".env"), "A=1\n", "the other feature keeps its copy until it is asked");

  // Changed in b since: said so, and put back in the main checkout, which offers it to a as new.
  write(t.b, ".env", "A=b\n");
  await t.look();
  assert.deepEqual(t.drift("b"), [{ path: ".env", change: "source-deleted", edited: true }]);
  assert.ok((await t.act("b", "send", ".env")).ok);
  assert.equal(read(t.source, ".env"), "A=b\n");
  assert.deepEqual(t.drift("b"), []);
  assert.deepEqual(t.drift("a"), [{ path: ".env", change: "new" }]);
});

test("deleted in the feature: copy it in again, or delete it in the main checkout, which offers the others the deletion", async () => {
  const t = duo("feature-deleted");
  write(t.source, "conf/x.local.json", "1");
  await t.look();
  assert.ok((await t.act("a", "take", "conf/x.local.json")).ok);
  assert.ok((await t.act("b", "take", "conf/x.local.json")).ok);
  unlinkSync(join(t.a, "conf/x.local.json"));
  write(t.source, "conf/x.local.json", "2");
  await t.look();
  assert.deepEqual(t.drift("a"), [{ path: "conf/x.local.json", change: "feature-deleted", edited: true }]);
  assert.ok((await t.act("a", "take", "conf/x.local.json")).ok);
  assert.equal(read(t.a, "conf/x.local.json"), "2");
  assert.deepEqual(t.drift("a"), []);

  unlinkSync(join(t.a, "conf/x.local.json"));
  await t.look();
  assert.deepEqual(t.drift("a"), [{ path: "conf/x.local.json", change: "feature-deleted" }]);
  assert.ok((await t.act("a", "send", "conf/x.local.json")).ok);
  assert.equal(read(t.source, "conf/x.local.json"), null);
  assert.ok(existsSync(join(t.source, "conf")), "only the file, never its folder");
  assert.deepEqual(t.drift("a"), []);
  assert.equal(t.repoOf("a").localBase!["conf/x.local.json"], undefined);
  assert.deepEqual(t.drift("b"), [{ path: "conf/x.local.json", change: "source-deleted" }], "offered at once");
});

test("made only in the feature: sent to the main checkout, the others get it as new; never taken", async () => {
  const t = duo("feature-only");
  write(t.a, "deep/mine.local.json", "{}");
  await t.look();
  assert.deepEqual(t.drift("a"), [{ path: "deep/mine.local.json", change: "feature-only" }]);
  assert.deepEqual(t.drift("b"), []);
  assert.equal((await t.act("a", "take", "deep/mine.local.json")).ok, false);
  assert.equal(read(t.a, "deep/mine.local.json"), "{}");

  assert.ok((await t.act("a", "send", "deep/mine.local.json")).ok);
  assert.equal(read(t.source, "deep/mine.local.json"), "{}");
  assert.deepEqual(t.drift("a"), []);
  assert.deepEqual(t.drift("b"), [{ path: "deep/mine.local.json", change: "new" }]);
});

test("leave as is, for each of the three: asked again once the copy that is left changes", async () => {
  const t = duo("keep");
  unlinkSync(join(t.source, ".env"));
  unlinkSync(join(t.a, "app.local.json"));
  write(t.a, "mine.local.json", "1");
  await t.look();
  assert.deepEqual(t.drift("a"), [
    { path: ".env", change: "source-deleted" },
    { path: "app.local.json", change: "feature-deleted" },
    { path: "mine.local.json", change: "feature-only" },
  ]);
  assert.ok((await t.act("a", "keep", ".env", "app.local.json", "mine.local.json")).ok);
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  assert.equal(read(t.a, ".env"), "A=1\n");
  assert.equal(read(t.source, "app.local.json"), "{}\n");

  write(t.a, ".env", "A=2\n");
  write(t.source, "app.local.json", "[]\n");
  write(t.a, "mine.local.json", "2");
  await t.look();
  assert.deepEqual(t.drift("a"), [
    { path: ".env", change: "source-deleted", edited: true },
    { path: "app.local.json", change: "feature-deleted", edited: true },
    { path: "mine.local.json", change: "feature-only" },
  ]);
});

test("a failed scan of either side keeps the drift and the baselines as they were", async () => {
  const t = duo("failed-scan");
  write(t.a, ".env", "A=a\n");
  await t.look();
  const before = t.repoOf("a");
  assert.deepEqual(before.localDrift, [{ path: ".env", change: "feature" }]);
  unlinkSync(join(t.a, "app.local.json"));
  unlinkSync(join(t.source, ".env"));
  write(t.a, "mine.local.json", "1");

  // git no longer answers in the worktree, then in the main checkout.
  for (const root of [t.a, t.source]) {
    renameSync(join(root, ".git"), join(root, "git-away"));
    await t.look();
    renameSync(join(root, "git-away"), join(root, ".git"));
    assert.deepEqual(t.repoOf("a"), before);
  }
  await t.look();
  assert.deepEqual(t.drift("a").map((d) => d.change), ["source-deleted", "feature-deleted", "feature-only"], "and once they scan again, what happened is offered");
});

test("no false offers: tracked, unselected, unreadable and not-ignored files", async () => {
  const t = duo("no-false");
  // There, but now tracked in the main checkout: its copy in the feature is not "deleted there".
  git(t.source, "add", "-f", ".env");
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  assert.ok(t.repoOf("a").localBase![".env"], "the baseline stays");
  // Tracked there and removed from disk: git does not ignore the path, so nothing is offered either.
  unlinkSync(join(t.source, ".env"));
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  git(t.source, "rm", "-q", "--cached", ".env");
  write(t.source, ".env", "A=1\n");

  // Tracked in the feature.
  git(t.a, "add", "-f", "app.local.json");
  unlinkSync(join(t.source, "app.local.json"));
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  assert.deepEqual(t.drift("b"), [{ path: "app.local.json", change: "source-deleted" }]);
  git(t.a, "rm", "-q", "--cached", "app.local.json");
  write(t.source, "app.local.json", "{}\n");

  // No longer selected, on either side.
  t.rules.patterns = [".env"];
  write(t.a, "mine.local.json", "1");
  await t.look();
  assert.deepEqual([...t.drift("a"), ...t.drift("b")], []);
  assert.ok(t.repoOf("a").localBase!["app.local.json"]);

  // Selected and untracked, but the feature does not ignore it.
  t.rules.patterns = [".env", "*.local.*", "*.txt"];
  unlinkSync(join(t.a, "mine.local.json"));
  write(t.a, "notes.txt", "wip");
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  // Ignored in the feature only (its branch changed .gitignore): sending it would leave a change in the main checkout.
  write(t.a, ".gitignore", ".env\n*.local.*\n*.txt\n");
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  assert.deepEqual(await findLocalFiles(t.a, ["*.txt"]), ["notes.txt"], "the scan did select it");

  // Something is there that cannot be read as a file: not a deletion.
  unlinkSync(join(t.source, ".env"));
  mkdirSync(join(t.source, ".env"));
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  assert.ok(t.repoOf("a").localBase![".env"]);
});

test("a folder that is a symlink in the main checkout: its files are left out, the others still compared", async () => {
  const t = duo("linked-folder");
  const elsewhere = join(tmp, "linked-folder", "elsewhere");
  mkdirSync(elsewhere);
  symlinkSync(elsewhere, join(t.source, "conf"), "junction");
  write(t.a, "conf/x.local.json", "1");
  write(t.source, ".env", "A=2\n");
  await t.look();
  assert.deepEqual(await findLocalFiles(t.a, ["*.local.*"]), ["app.local.json", "conf/x.local.json"], "the scan did select it");
  assert.deepEqual(t.drift("a"), [{ path: ".env", change: "source" }]);

  // The folder becomes a link after its file was offered: nothing is written or deleted through it.
  write(t.a, "certs/y.local.json", "1");
  await t.look();
  assert.deepEqual(t.drift("a").at(-1), { path: "certs/y.local.json", change: "feature-only" });
  symlinkSync(elsewhere, join(t.source, "certs"), "junction");
  const r = await t.act("a", "send", "certs/y.local.json");
  assert.match(!r.ok ? r.error : "", /Changed since it was offered/);
  assert.equal(read(elsewhere, "y.local.json"), null);
  assert.deepEqual(t.drift("a"), [{ path: ".env", change: "source" }]);
});

// Windows says ENOENT here.
test("an lstat error other than ENOENT is not a deletion", { skip: process.platform === "win32" }, async () => {
  const t = duo("enotdir");
  write(t.source, "conf/app.local.json", "1");
  await t.look();
  assert.ok((await t.act("a", "take", "conf/app.local.json")).ok);
  const baseline = t.repoOf("a").localBase!["conf/app.local.json"];
  assert.ok(baseline);

  // conf is a plain file in the main checkout now: ENOTDIR for what was in it.
  rmSync(join(t.source, "conf"), { recursive: true });
  writeFileSync(join(t.source, "conf"), "x");
  await t.look();
  assert.deepEqual(t.drift("a"), []);
  assert.equal(t.repoOf("a").localBase!["conf/app.local.json"], baseline);
  assert.equal(read(t.a, "conf/app.local.json"), "1");
});

test("what changed after it was offered is not acted on", async () => {
  const t = duo("recheck");
  unlinkSync(join(t.source, ".env"));
  unlinkSync(join(t.a, "app.local.json"));
  write(t.a, "mine.local.json", "mine");
  await t.look();
  const refused = async (how: "take" | "send", ...files: string[]) => {
    const r = await t.act("a", how, ...files);
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", /Changed since it was offered/);
  };

  // Edited here after the offer to delete it: neither it nor the other file asked for is touched.
  write(t.a, ".env", "A=edited\n");
  await refused("take", "app.local.json", ".env");
  assert.equal(read(t.a, ".env"), "A=edited\n");
  assert.equal(read(t.a, "app.local.json"), null, "all are checked before any is touched");
  assert.deepEqual(t.drift("a")[0], { path: ".env", change: "source-deleted", edited: true }, "the offer is brought up to date");

  // Back in the main checkout meanwhile: not overwritten, and not deleted here.
  write(t.source, ".env", "A=recreated\n");
  await refused("send", ".env");
  assert.equal(read(t.source, ".env"), "A=recreated\n");
  assert.equal(read(t.a, ".env"), "A=edited\n");
  assert.deepEqual(t.drift("a")[0], { path: ".env", change: "both" });

  // Made here again, or changed there, after the offer to delete it there.
  write(t.source, "app.local.json", "[1]\n");
  await refused("send", "app.local.json");
  write(t.a, "app.local.json", "[2]\n");
  await refused("send", "app.local.json");
  assert.equal(read(t.source, "app.local.json"), "[1]\n");
  assert.equal(read(t.a, "app.local.json"), "[2]\n");

  // Made there too after it was offered as only here.
  write(t.source, "mine.local.json", "theirs");
  await refused("send", "mine.local.json");
  assert.equal(read(t.source, "mine.local.json"), "theirs");
  assert.equal(read(t.a, "mine.local.json"), "mine");
});

test("periodic looks walk a worktree at most every ten minutes; new files wait for the setup", async () => {
  const t = duo("interval");
  await t.sync.check();
  assert.deepEqual(t.scans.splice(0), [t.a, t.b]);
  write(t.a, "mine.local.json", "1");
  unlinkSync(join(t.source, ".env"));
  t.clock.now += 9 * 60_000;
  await t.sync.check();
  assert.deepEqual(t.scans, [], "the last list serves");
  assert.deepEqual(t.drift("a"), [{ path: ".env", change: "source-deleted" }], "and still tells deletions");

  t.patch("a", { setup: "running" });
  t.clock.now += 60_000;
  await t.sync.check();
  assert.deepEqual(t.scans.splice(0), [t.a, t.b]);
  assert.deepEqual(t.drift("a"), [{ path: ".env", change: "source-deleted" }], "setup may still be making files");
  t.patch("a", { setup: "ok" });
  await t.sync.check();
  assert.deepEqual(t.drift("a").map((d) => d.change), ["source-deleted", "feature-only"]);
  assert.deepEqual(t.scans, []);

  // Asked for: afresh, and one after the other even when two looks overlap.
  await Promise.all([t.look(), t.look()]);
  assert.equal(t.scans.splice(0).length, 4);

  // An archived feature's list is forgotten: restored, it is walked again.
  const archive = (archived: boolean) => t.store.update((s) => ({ ...s, features: s.features.map((f) => (f.id === "a" ? { ...f, archived } : f)) }));
  archive(true);
  await t.sync.check();
  archive(false);
  await t.sync.check();
  assert.deepEqual(t.scans, [t.a]);
});

test("line diff", () => {
  assert.deepEqual(lineDiff("a\nb\nc", "a\nB\nc\nd"), [
    { kind: " ", text: "a" },
    { kind: "-", text: "b" },
    { kind: "+", text: "B" },
    { kind: " ", text: "c" },
    { kind: "+", text: "d" },
  ]);
  assert.deepEqual(lineDiff("a\n", "a\nb\n"), [{ kind: " ", text: "a" }, { kind: "+", text: "b" }], "a final newline is no extra line");
  assert.deepEqual(lineDiff("", "a\nb\n"), [{ kind: "+", text: "a" }, { kind: "+", text: "b" }], "no file on one side: only the other's lines");
  assert.deepEqual(lineDiff("a\n", ""), [{ kind: "-", text: "a" }]);
});

test("side by side: removed lines pair with the added ones after them, long unchanged runs fold", () => {
  const rows = sideBySide(lineDiff("a\nb\nc\nd", "a\nB\nc\nd\ne")!);
  assert.deepEqual(rows, [
    { kind: "same", left: { n: 1, text: "a" }, right: { n: 1, text: "a" } },
    { kind: "change", left: { n: 2, text: "b" }, right: { n: 2, text: "B" } },
    { kind: "same", left: { n: 3, text: "c" }, right: { n: 3, text: "c" } },
    { kind: "same", left: { n: 4, text: "d" }, right: { n: 4, text: "d" } },
    { kind: "add", right: { n: 5, text: "e" } },
  ]);
  const long = Array.from({ length: 20 }, (_, i) => `L${i}`);
  const changedMiddle = [...long.slice(0, 10), "X", ...long.slice(11)];
  const folded = foldSame(sideBySide(lineDiff(long.join("\n"), changedMiddle.join("\n"))!), 3);
  assert.deepEqual(folded.filter((x) => "gap" in x), [{ gap: { from: 0, hidden: 7 } }, { gap: { from: 14, hidden: 6 } }], "context of 3 around the change, none at the ends");
  assert.equal(folded.length, 2 + 3 + 1 + 3);
  assert.deepEqual(changedSpan("DEBUG=true", "DEBUG=false"), { head: 6, tail: 1 });
  assert.deepEqual(changedSpan("same", "same"), { head: 4, tail: 0 });
});
