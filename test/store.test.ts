import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { backupPath, latestGoodBackup, restoreBackup, StateCorruptError, Store } from "../src/main/core/store.ts";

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
