import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { copyLocalFiles, localDrift } from "../src/main/core/localfiles.ts";
import { LocalSync } from "../src/main/core/localsync.ts";
import { Store } from "../src/main/core/store.ts";
import { changedSpan, foldSame, lineDiff, sideBySide } from "../src/shared/linediff.ts";
import type { Feature, FeatureRepo } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-localsync-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** A main checkout with .env and app.local.json ignored, and a worktree-like copy of it. */
function setup(name: string) {
  const source = join(tmp, name, "main");
  mkdirSync(source, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: source });
  writeFileSync(join(source, ".gitignore"), ".env\n*.local.*\n");
  writeFileSync(join(source, ".env"), "A=1\n");
  writeFileSync(join(source, "app.local.json"), "{}\n");
  const worktree = (n: string) => {
    const w = join(tmp, name, n);
    mkdirSync(w, { recursive: true });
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
  assert.ok(!localDrift(source, w.path, files, w.base).drift.some((d) => d.path === "app.local.json"), "deleted in the feature after the copy: left alone");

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

test("line diff", () => {
  assert.deepEqual(lineDiff("a\nb\nc", "a\nB\nc\nd"), [
    { kind: " ", text: "a" },
    { kind: "-", text: "b" },
    { kind: "+", text: "B" },
    { kind: " ", text: "c" },
    { kind: "+", text: "d" },
  ]);
  assert.deepEqual(lineDiff("a\n", "a\nb\n"), [{ kind: " ", text: "a" }, { kind: "+", text: "b" }], "a final newline is no extra line");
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
