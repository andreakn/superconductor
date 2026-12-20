import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { archivePath, backupPath, latestGoodBackup, pruneState, restoreBackup, StateCorruptError, Store } from "../src/main/core/store.ts";
import { EMPTY_SIDEBAR, type State, type StationVisit, type WishRun } from "../src/shared/types.ts";

test("a repo's recent reviewers are kept across a restart", () => {
  const dir = mkdtempSync(join(tmpdir(), "superconductor-store-"));
  try {
    const file = join(dir, "state.json");
    new Store(file).update((s) => ({ ...s, recentReviewers: { "acme/web": [{ kind: "team", slug: "web" }, { kind: "user", login: "ann" }] } }));
    assert.deepEqual(new Store(file).get().recentReviewers, { "acme/web": [{ kind: "team", slug: "web" }, { kind: "user", login: "ann" }] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- Corrupt vs missing, backups, durable writes (wish #101).

function inTmp(fn: (dir: string, file: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "superconductor-store-"));
  try {
    fn(dir, join(dir, "state.json"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const valid = JSON.stringify({ features: [{ id: "f1", name: "One", folder: "/f/1", createdAt: "2026-01-01T00:00:00Z", archived: false, port: 45000, repos: [] }], chats: [], comments: [], visits: [] }, null, 2);

test("a missing state file loads empty and is not created until the first update", () => {
  inTmp((dir, file) => {
    const s = new Store(file);
    assert.deepEqual(s.get().features, []);
    assert.equal(existsSync(file), false);
    assert.deepEqual(readdirSync(dir), []);
    s.update((x) => ({ ...x, visits: [] }));
    assert.equal(existsSync(file), true);
  });
});

for (const [name, bytes] of [
  ["a truncated file (the first half of a valid one)", Buffer.from(valid.slice(0, Math.floor(valid.length / 2)))],
  ["a garbage file", Buffer.from([0xff, 0x00, 0x13, 0x37, 0xde, 0xad, 0xbe, 0xef, 0x7b])],
  ["a file that says `not json`", Buffer.from("not json")],
  ["an empty (0-byte) file", Buffer.alloc(0)],
  ["a file holding `null`", Buffer.from("null")],
  ["a file holding an array", Buffer.from("[]")],
] as const) {
  test(`${name} refuses to load and is left byte for byte as it was`, () => {
    inTmp((dir, file) => {
      writeFileSync(file, bytes);
      assert.throws(
        () => new Store(file),
        (e: unknown) => e instanceof StateCorruptError && e.file === file && e.message.includes(file),
      );
      assert.ok(readFileSync(file).equals(bytes));
      assert.deepEqual(readdirSync(dir), ["state.json"]); // no backup, no tmp
    });
  });
}

test("an unreadable state file (a folder in its place) is rethrown, not read as missing", () => {
  inTmp((dir, file) => {
    mkdirSync(file);
    assert.throws(() => new Store(file), (e: unknown) => !(e instanceof StateCorruptError));
    assert.deepEqual(readdirSync(dir), ["state.json"]);
  });
});

test("each good load keeps three backups, newest first, and no fourth", () => {
  inTmp((dir, file) => {
    for (const n of [1, 2, 3, 4]) {
      writeFileSync(file, JSON.stringify({ features: [], visits: [], marker: n }));
      new Store(file);
    }
    const marker = (p: string) => (JSON.parse(readFileSync(p, "utf8")) as { marker: number }).marker;
    assert.equal(marker(backupPath(file, 1)), 4);
    assert.equal(marker(backupPath(file, 2)), 3);
    assert.equal(marker(backupPath(file, 3)), 2);
    assert.equal(existsSync(backupPath(file, 4)), false);
    assert.deepEqual(readdirSync(dir).sort(), ["state.json", "state.json.bak-1", "state.json.bak-2", "state.json.bak-3"]);
  });
});

test("the corrupt error names the newest good backup; a corrupt .bak-1 is skipped", () => {
  inTmp((_dir, file) => {
    writeFileSync(backupPath(file, 1), "{ trunc");
    writeFileSync(backupPath(file, 2), valid);
    assert.equal(latestGoodBackup(file)?.path, backupPath(file, 2));
    assert.ok(latestGoodBackup(file)?.mtime instanceof Date);
    writeFileSync(file, "garbage");
    assert.throws(() => new Store(file), (e: unknown) => e instanceof StateCorruptError && e.backup === backupPath(file, 2));
  });
  inTmp((_dir, file) => assert.equal(latestGoodBackup(file), undefined));
});

test("restoreBackup keeps the corrupt file beside it, and the restored state loads", () => {
  inTmp((dir, file) => {
    writeFileSync(file, "garbage");
    writeFileSync(backupPath(file, 1), valid);
    utimesSync(backupPath(file, 1), new Date("2026-01-01"), new Date("2026-01-01"));
    const kept = restoreBackup(file, backupPath(file, 1));
    assert.ok(kept && kept.startsWith(`${file}.corrupt-`));
    assert.equal(readFileSync(kept!, "utf8"), "garbage");
    assert.deepEqual(
      new Store(file).get().features.map((f) => f.id),
      ["f1"],
    );
    assert.ok(readdirSync(dir).some((n) => n.startsWith("state.json.corrupt-")));
  });
});

test("restoreBackup refuses a backup that does not parse, and touches nothing", () => {
  inTmp((dir, file) => {
    writeFileSync(file, "garbage");
    writeFileSync(backupPath(file, 1), "also garbage");
    assert.throws(() => restoreBackup(file, backupPath(file, 1)));
    assert.equal(readFileSync(file, "utf8"), "garbage");
    assert.deepEqual(readdirSync(dir).sort(), ["state.json", "state.json.bak-1"]);
  });
});

test("update() leaves no .tmp file behind", () => {
  inTmp((dir, file) => {
    const s = new Store(file);
    s.update((x) => ({ ...x, visits: [] }));
    s.update((x) => ({ ...x, features: [] }));
    assert.deepEqual(readdirSync(dir), ["state.json"]);
    assert.equal(existsSync(`${file}.tmp`), false);
  });
});

test("a read-only store holds an empty state and never writes", () => {
  inTmp((dir, file) => {
    writeFileSync(file, "garbage");
    const s = Store.readOnly(file);
    assert.deepEqual(s.get().features, []);
    let heard = 0;
    s.subscribe(() => heard++);
    s.update((x) => ({ ...x, visits: [] }));
    assert.equal(heard, 1);
    assert.equal(readFileSync(file, "utf8"), "garbage");
    assert.deepEqual(readdirSync(dir), ["state.json"]);
  });
});

// --- Old history moved to state-archive.json, compact writes (wish #104).

const NOW = Date.parse("2026-12-20T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 24 * 60 * 60 * 1000).toISOString();
const run = (key: string, over: Partial<WishRun> = {}): WishRun => ({
  key,
  repo: "acme/web",
  number: 1,
  title: key,
  url: `https://github.com/${key}`,
  line: "",
  stage: "merged",
  rounds: 1,
  startedAt: daysAgo(60),
  updatedAt: daysAgo(40),
  plan: "the plan",
  ...over,
});
const visit = (featureId: string, endedDays: number): StationVisit => ({
  station: `song-${featureId}`,
  featureId,
  repos: ["web"],
  createdAt: daysAgo(endedDays + 5),
  endedAt: daysAgo(endedDays),
  ended: "archived",
  merged: true,
});
const stateWith = (wishRuns: WishRun[], visits: StationVisit[]): State => ({ features: [], chats: [], comments: [], visits, sidebar: EMPTY_SIDEBAR, wishRuns });

test("pruneState moves old unheld runs (without their plan) and old visits; keeps held, recent and newer ones", () => {
  const s = stateWith(
    [
      run("old-merged"),
      run("old-handed-off", { stage: "pr", handedOff: { at: daysAgo(40), to: "other" } }),
      run("old-held", { stage: "needs-human", updatedAt: daysAgo(400) }),
      run("recent-merged", { updatedAt: daysAgo(5) }),
    ],
    [visit("old", 100), visit("new", 10)],
  );
  const { kept, moved } = pruneState(s, NOW);
  assert.deepEqual(moved.wishRuns.map((r) => r.key), ["old-merged", "old-handed-off"]);
  assert.ok(moved.wishRuns.every((r) => !("plan" in r)));
  assert.deepEqual(kept.wishRuns?.map((r) => r.key), ["old-held", "recent-merged"]);
  assert.equal(kept.wishRuns?.[0].plan, "the plan");
  assert.deepEqual(moved.visits.map((v) => v.featureId), ["old"]);
  assert.deepEqual(kept.visits.map((v) => v.featureId), ["new"]);
});

test("pruneState leaves a state with nothing old as it is", () => {
  const s = stateWith([run("recent", { updatedAt: daysAgo(1) })], [visit("new", 1)]);
  const { kept, moved } = pruneState(s, NOW);
  assert.equal(kept, s);
  assert.deepEqual(moved, { wishRuns: [], visits: [] });
});

/** A state file written as a Store would, with entries old by the real clock. */
const writeOld = (file: string, runs: WishRun[], visits: StationVisit[]) => writeFileSync(file, JSON.stringify(stateWith(runs, visits)));
const ago = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
const realVisit = (id: string, d: number): StationVisit => ({ ...visit(id, 0), endedAt: ago(d) });
const realRun = (key: string, d: number, over: Partial<WishRun> = {}): WishRun => run(key, { updatedAt: ago(d), ...over });

test("a load moves old entries into state-archive.json beside the state file, once", () => {
  inTmp((_dir, file) => {
    writeOld(file, [realRun("old", 40), realRun("held", 400, { stage: "implementing" })], [realVisit("old", 200), realVisit("new", 1)]);
    const s = new Store(file);
    assert.deepEqual(s.get().wishRuns?.map((r) => r.key), ["held"]);
    assert.deepEqual(s.get().visits.map((v) => v.featureId), ["new"]);
    const onDisk = JSON.parse(readFileSync(file, "utf8")) as State;
    assert.deepEqual(onDisk.visits.map((v) => v.featureId), ["new"]);
    assert.deepEqual(onDisk.wishRuns?.map((r) => r.key), ["held"]);
    const archive = JSON.parse(readFileSync(archivePath(file), "utf8"));
    assert.deepEqual(archive.wishRuns.map((r: WishRun) => r.key), ["old"]);
    assert.equal(archive.wishRuns[0].plan, undefined);
    assert.deepEqual(archive.visits.map((v: StationVisit) => v.featureId), ["old"]);
    assert.deepEqual(s.archived().visits.map((v) => v.featureId), ["old"]);
    // The old file again (a restored backup, say): the archive does not hold them twice.
    writeOld(file, [realRun("old", 40)], [realVisit("old", 200)]);
    new Store(file);
    const again = JSON.parse(readFileSync(archivePath(file), "utf8"));
    assert.equal(again.wishRuns.length, 1);
    assert.equal(again.visits.length, 1);
    // A fresh store reads the archive from disk.
    assert.deepEqual(new Store(file).archived().wishRuns.map((r) => r.key), ["old"]);
  });
});

test("an existing archive is appended to", () => {
  inTmp((_dir, file) => {
    writeFileSync(archivePath(file), JSON.stringify({ wishRuns: [realRun("before", 100)], visits: [realVisit("before", 300)] }));
    writeOld(file, [realRun("old", 40)], [realVisit("old", 200)]);
    const s = new Store(file);
    const archive = JSON.parse(readFileSync(archivePath(file), "utf8"));
    assert.deepEqual(archive.wishRuns.map((r: WishRun) => r.key), ["before", "old"]);
    assert.deepEqual(archive.visits.map((v: StationVisit) => v.featureId), ["before", "old"]);
    assert.deepEqual(s.archived().visits.map((v) => v.featureId), ["before", "old"]);
  });
});

test("a corrupt archive: the load succeeds, nothing is pruned, the archive is left as it was", () => {
  inTmp((_dir, file) => {
    writeFileSync(archivePath(file), "{ not json");
    writeOld(file, [realRun("old", 40)], [realVisit("old", 200)]);
    const s = new Store(file);
    assert.deepEqual(s.get().visits.map((v) => v.featureId), ["old"]);
    assert.deepEqual(s.get().wishRuns?.map((r) => r.key), ["old"]);
    assert.equal(readFileSync(archivePath(file), "utf8"), "{ not json");
    assert.deepEqual(s.archived(), { wishRuns: [], visits: [] });
  });
});

test("the state file is written compact and reads back the same", () => {
  inTmp((_dir, file) => {
    const s = new Store(file);
    const next = s.update((x) => ({ ...x, visits: [realVisit("new", 1)], recentReviewers: { "acme/web": [{ kind: "user", login: "ann" }] } }));
    const text = readFileSync(file, "utf8");
    assert.equal(text.includes("\n  "), false);
    assert.equal(text.includes("\n"), false);
    assert.deepEqual(JSON.parse(text), next);
  });
});

test("a read-only store never writes an archive", () => {
  inTmp((_dir, file) => {
    writeOld(file, [realRun("old", 40)], [realVisit("old", 200)]);
    const before = readFileSync(file, "utf8");
    const s = Store.readOnly(file);
    assert.deepEqual(s.archived(), { wishRuns: [], visits: [] });
    assert.equal(existsSync(archivePath(file)), false);
    assert.equal(readFileSync(file, "utf8"), before);
  });
});
