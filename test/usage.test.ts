// The Usage view's rollup: archived notes (models from their shares, movements left out) and live turns
// (models as reported) by model, orchestra, repo and week, split over repos by the attribution rule.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LastingEvent } from "../src/shared/chat.ts";
import type { FeatureMetrics, NoteRecord, Tokens } from "../src/shared/linernotes.ts";
import { amountText, liveRows, measureOf, noteRows, type UsageRow, usageRollup } from "../src/shared/usage.ts";

const tok = (input: number, output = 0): Tokens => ({ input, output, cacheRead: 0, cacheWrite: 0 });
const metrics = (costUsd: number | undefined, tokens: number, models: { model: string; pct: number }[], basis: FeatureMetrics["modelBasis"] = "cost"): FeatureMetrics => ({
  estimated: false,
  modelBasis: basis,
  total: { spentMs: 1, lookedMs: 0, yourPrompts: 1, cues: 0, computeMs: 1, ...(costUsd !== undefined ? { costUsd } : {}), tokens: tok(tokens), models },
});
const note = (o: Partial<NoteRecord> & { metrics: FeatureMetrics }): NoteRecord => ({
  path: `2026/12/2026-12-14_${o.song ?? "song"}`,
  song: "song",
  size: "piece",
  repos: ["app"],
  createdAt: "2026-12-10T10:00:00.000Z",
  endedAt: "2026-12-14T10:00:00.000Z",
  prs: [],
  ...o,
});
const near = (a: number | undefined, b: number) => assert.ok(a !== undefined && Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
const key = (gs: { key: string; costUsd?: number; tokens: number }[], k: string) => gs.find((g) => g.key === k);
/** A local time as ISO, so the week tests hold in any time zone. */
const local = (y: number, mo: number, d: number, h: number) => new Date(y, mo - 1, d, h).toISOString();

test("an archived note's models get their share of its cost and tokens", () => {
  const rows = noteRows([note({ song: "a", line: "web", metrics: metrics(10, 1000, [{ model: "opus", pct: 75 }, { model: "haiku", pct: 25 }]) })]);
  const r = usageRollup(rows);
  near(key(r.byModel, "opus")?.costUsd, 7.5);
  near(key(r.byModel, "haiku")?.costUsd, 2.5);
  assert.equal(key(r.byModel, "opus")?.tokens, 750);
  near(r.total.costUsd, 10);
  assert.equal(r.estimated, true);
  assert.deepEqual(r.byModel.map((g) => g.key), ["opus", "haiku"]);
});

test("movements are left out (they are inside their feature's note)", () => {
  const rows = noteRows([note({ song: "a", metrics: metrics(4, 0, []) }), note({ song: "a", path: "2026/12/2026-12-12_a-movement-i", movement: { n: 1 }, metrics: metrics(3, 0, []) })]);
  assert.equal(rows.length, 1);
  const r = usageRollup(rows);
  near(r.total.costUsd, 4);
  assert.equal(r.total.features, 1);
  near(key(r.byModel, "unknown")?.costUsd, 4);
});

test("an archived note and a central chat are split evenly over the feature's repos; a repo chat goes to its repo", () => {
  const notes = noteRows([note({ song: "a", repos: ["app", "api"], metrics: metrics(6, 0, [{ model: "opus", pct: 100 }]) })]);
  const events: LastingEvent[] = [
    { t: "user", id: "u1", text: "go", at: "2026-12-15T09:00:00.000Z" },
    { t: "result", id: "r1", ok: true, durationMs: 1, turns: 1, at: "2026-12-15T09:05:00.000Z", costUsd: 3, tokens: tok(100), models: { opus: { costUsd: 3, tokens: tok(100) } } },
  ];
  const live = liveRows({ id: "f1", name: "b", line: "web", repos: ["app", "api", "web"] }, [
    { events },
    { repo: "web", events: [{ t: "result", id: "r2", ok: true, durationMs: 1, turns: 1, at: "2026-12-15T10:00:00.000Z", costUsd: 2, models: { sonnet: { costUsd: 2, tokens: tok(50) } } }] },
  ]);
  assert.equal(live.length, 2);
  assert.deepEqual(live[1].repos, ["web"]);
  assert.equal(live[1].tokens, 50, "tokens from the models when the turn gives none");
  const r = usageRollup([...notes, ...live]);
  near(r.total.costUsd, 11);
  near(key(r.byRepo, "app")?.costUsd, 3 + 1);
  near(key(r.byRepo, "api")?.costUsd, 3 + 1);
  near(key(r.byRepo, "web")?.costUsd, 1 + 2);
  near(r.byRepo.reduce((s, g) => s + (g.costUsd ?? 0), 0), 11);
  near(key(r.byLine, "web")?.costUsd, 5);
  near(key(r.byLine, "")?.costUsd, 6);
  near(key(r.byModel, "opus")?.costUsd, 9);
  near(key(r.byModel, "sonnet")?.costUsd, 2);
  assert.equal(r.total.features, 2);
});

test("a continued chat's turns before `continued` belong to the archived feature, not this one", () => {
  const rows = liveRows({ id: "f", name: "c", repos: [] }, [
    {
      events: [
        { t: "result", id: "r0", ok: true, durationMs: 1, turns: 1, at: "2026-12-01T09:00:00.000Z", costUsd: 5 },
        { t: "continued", id: "c", from: "old", archivedAt: "2026-12-02T09:00:00.000Z" },
        { t: "result", id: "r1", ok: true, durationMs: 1, turns: 1, at: "2026-12-03T09:00:00.000Z", costUsd: 1 },
      ],
    },
  ]);
  assert.equal(rows.length, 1);
  const r = usageRollup(rows);
  near(r.total.costUsd, 1);
  near(key(r.byRepo, "")?.costUsd, 1);
});

test("weeks start on Monday: Sunday night and Monday morning fall in different weeks", () => {
  // 2026-12-20 is a Sunday, 2026-12-21 a Monday.
  const row = (at: string, costUsd: number): UsageRow => ({ feature: "f", label: "f", repos: ["app"], at, costUsd, tokens: 0, models: {} });
  const r = usageRollup([row(local(2026, 12, 14, 0), 1), row(local(2026, 12, 20, 23), 2), row(local(2026, 12, 21, 0), 4)]);
  assert.deepEqual(
    r.byWeek.map((w) => [w.key, w.costUsd]),
    [
      ["2026-12-14", 3],
      ["2026-12-21", 4],
    ],
  );
});

test("tokens-only (Copilot) usage falls back to tokens", () => {
  const rows = liveRows({ id: "f", name: "cop", repos: ["app"] }, [
    { events: [{ t: "result", id: "r", ok: true, durationMs: 1, turns: 1, at: "2026-12-15T09:00:00.000Z", tokens: tok(30_000, 12_000), models: { "gpt-5": { tokens: tok(30_000, 12_000) } } }] },
  ]);
  const r = usageRollup(rows);
  assert.equal(r.total.costUsd, undefined);
  assert.equal(r.total.tokens, 42_000);
  assert.equal(amountText(r.total), "42 k tokens");
  assert.equal(amountText(key(r.byModel, "gpt-5")!), "42 k tokens");
  assert.equal(measureOf(r.byWeek), "tokens");
  // A Claude turn alongside makes cost the measure; the Copilot model keeps its tokens.
  const both = usageRollup([...rows, { feature: "g", label: "g", repos: [], at: "2026-12-15T10:00:00.000Z", costUsd: 0.42, tokens: 10, models: { opus: { costUsd: 0.42, tokens: 10 } } }]);
  assert.equal(amountText(both.total), "$0.42");
  assert.equal(amountText(key(both.byModel, "gpt-5")!), "42 k tokens");
  assert.equal(measureOf(both.byWeek), "cost");
});

test("turns and notes that used nothing are left out", () => {
  const rows = liveRows({ id: "f", name: "x", repos: [] }, [{ events: [{ t: "result", id: "r", ok: false, durationMs: 1, turns: 0, at: "2026-12-15T09:00:00.000Z" }] }]);
  assert.equal(rows.length, 0);
  const r = usageRollup(noteRows([note({ metrics: metrics(undefined, 0, [], "compute") })]));
  assert.equal(r.total.features, 0);
  assert.equal(amountText(r.total), "—");
});

test("a note saved before models, tokens or repos were kept still counts, and a broken one is skipped", () => {
  const old = { path: "2025/01/2025-01-06_old", song: "old", size: "piece", createdAt: "2025-01-01T10:00:00.000Z", endedAt: "2025-01-06T10:00:00.000Z", prs: [], metrics: { estimated: true, total: { costUsd: 2 } } } as unknown as NoteRecord;
  const broken = { path: "x", song: "x" } as unknown as NoteRecord;
  const r = usageRollup(noteRows([old, broken]));
  near(r.total.costUsd, 2);
  near(key(r.byRepo, "")?.costUsd, 2);
  near(key(r.byModel, "unknown")?.costUsd, 2);
});
