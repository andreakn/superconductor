// The verdict log (verdicts.jsonl) and the shadow trial's state after a save of "Merges up to".
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { MergeShadow, VerdictRecord } from "../src/shared/types.ts";
import { appendVerdict, nextShadow, readVerdicts, verdictStats } from "../src/main/core/verdictlog.ts";

const rec = (over: Partial<VerdictRecord> = {}): VerdictRecord => ({ at: "2026-12-01T00:00:00Z", line: "chn", repo: "web", number: 1, key: "web#1", title: "Wish", approved: true, risk: "medium", decision: "marked-ok", fate: "merged", ...over });

test("records are appended one per line and read back; the file and its folder are made", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verdicts-"));
  try {
    const file = join(dir, "sub", "verdicts.jsonl");
    assert.deepEqual(await readVerdicts(file), [], "no file: none");
    await appendVerdict(file, rec());
    await appendVerdict(file, rec({ number: 2, key: "web#2", decision: "would-not-merge", fate: "open", agreed: false }));
    assert.equal(readFileSync(file, "utf8").split("\n").filter(Boolean).length, 2);
    const back = await readVerdicts(file);
    assert.deepEqual(back.map((r) => r.key), ["web#1", "web#2"]);
    assert.equal(back[1].agreed, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a corrupt or cut-off line is skipped", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verdicts-"));
  try {
    const file = join(dir, "verdicts.jsonl");
    writeFileSync(file, `${JSON.stringify(rec())}\r\nnot json\n${JSON.stringify(rec({ key: "web#3" }))}\n{"at":"2026-12-0`);
    assert.deepEqual((await readVerdicts(file)).map((r) => r.key), ["web#1", "web#3"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("verdictStats: the agreement rate counts only decided verdicts of the orchestra; with the trial's progress", () => {
  const records = [
    rec({ agreed: true }),
    rec({ agreed: true, decision: "merged-by-you" }),
    rec({ agreed: false, decision: "would-not-merge", fate: "open" }),
    rec({ decision: "auto-merged" }),
    rec({ line: "other", agreed: false }),
  ];
  assert.deepEqual(verdictStats(records, "chn"), { total: 4, decided: 3, agreed: 2, rate: 2 / 3 });
  assert.deepEqual(verdictStats([], "chn"), { total: 0, decided: 0, agreed: 0 }, "no rate without decisions");
  const sh: MergeShadow = { from: "low", to: "medium", since: "x", agreed: 1 };
  assert.deepEqual(verdictStats(records, "chn", sh, 3).shadow, { agreed: 1, needed: 3, from: "low", to: "medium" });
});

test("nextShadow: raised starts a trial, lowered to its start drops it, 0 trials means none", () => {
  const now = "2026-12-21T00:00:00Z";
  assert.deepEqual(nextShadow(undefined, "low", "medium", 3, now), { from: "low", to: "medium", since: now, agreed: 0 }, "raised low → medium");
  assert.equal(nextShadow(undefined, "low", "low", 3, now), undefined, "unchanged: none");
  assert.equal(nextShadow(undefined, "low", "medium", 0, now), undefined, "Trial merges 0: at once");
  const sh: MergeShadow = { from: "low", to: "medium", since: "earlier", agreed: 2 };
  assert.equal(nextShadow(sh, "medium", "low", 3, now), undefined, "lowered back: dropped");
  assert.deepEqual(nextShadow(sh, "medium", "medium", 3, now), sh, "saved unchanged: the trial goes on");
  assert.deepEqual(nextShadow(sh, "medium", "high", 3, now), { from: "low", to: "high", since: now, agreed: 0 }, "raised again: from where it began, counted afresh");
  assert.deepEqual(nextShadow({ ...sh, to: "high" }, "high", "medium", 3, now), { ...sh, to: "medium" }, "lowered but above its start: goes on to the new level");
});
