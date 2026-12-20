// The sidebar's wish tally (src/shared/wishes.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { runIsOf, runOfWish, tallyText, wishTally } from "../src/shared/wishes.ts";
import type { WishStage } from "../src/shared/types.ts";

const of = (...stages: WishStage[]) => stages.map((stage) => ({ stage }));

test("no wishes: all zeros", () => {
  assert.deepEqual(wishTally([]), { new: 0, triage: 0, underway: 0, qa: 0, needsHuman: 0 });
});

test("each stage lands in its bucket; merged is not counted", () => {
  assert.deepEqual(wishTally(of("new")), { new: 1, triage: 0, underway: 0, qa: 0, needsHuman: 0 });
  assert.deepEqual(wishTally(of("triaging")), { new: 0, triage: 1, underway: 0, qa: 0, needsHuman: 0 });
  assert.deepEqual(wishTally(of("planned", "implementing")), { new: 0, triage: 0, underway: 2, qa: 0, needsHuman: 0 });
  assert.deepEqual(wishTally(of("verifying", "pr")), { new: 0, triage: 0, underway: 0, qa: 2, needsHuman: 0 });
  assert.deepEqual(wishTally(of("needs-human")), { new: 0, triage: 0, underway: 0, qa: 0, needsHuman: 1 });
  assert.deepEqual(wishTally(of("merged")), { new: 0, triage: 0, underway: 0, qa: 0, needsHuman: 0 });
  assert.deepEqual(wishTally(of("new", "new", "new", "triaging", "planned", "implementing", "pr", "merged")), { new: 3, triage: 1, underway: 2, qa: 1, needsHuman: 0 });
});

test("the tooltip spells each bucket out, and needs-you only when any do", () => {
  assert.equal(tallyText(wishTally(of("new", "new", "new", "triaging", "planned", "implementing", "pr"))), "3 not handled · 1 in triage · 2 underway · 1 in QA");
  assert.equal(tallyText(wishTally(of("needs-human"))), "0 not handled · 0 in triage · 0 underway · 0 in QA · 1 needs you");
  assert.equal(tallyText(wishTally(of("needs-human", "needs-human"))), "0 not handled · 0 in triage · 0 underway · 0 in QA · 2 need you");
});

test("a run belongs to a wish only if it did not start before the issue existed (numbers reused by a recreated repo)", () => {
  const issue = { repo: "sc", number: 103, createdAt: "2026-12-20T09:19:03Z" };
  const old = { key: "sc#103", startedAt: "2026-11-19T12:43:42.350Z" };
  const mine = { key: "sc#103", startedAt: "2026-12-20T09:30:00.000Z" };
  assert.equal(runIsOf(old, issue), false, "a run from before the issue was made is another issue's");
  assert.equal(runIsOf(mine, issue), true);
  assert.equal(runIsOf({ key: "sc#103", startedAt: "2026-12-20T09:18:30Z" }, issue), true, "a little clock skew is tolerated");
  assert.equal(runIsOf({ key: "sc#104", startedAt: "2026-12-20T09:30:00Z" }, issue), false, "another number");
  assert.equal(runIsOf({ key: "sc~103", startedAt: "2026-12-20T09:30:00Z" }, issue), false, "a Commission's key is not an issue's");
  assert.equal(runIsOf({ key: "sc#103", startedAt: "" }, issue), true, "without a readable date the key decides");
  assert.equal(runOfWish([old, mine], issue), mine);
  assert.equal(runOfWish([old], issue), undefined);
});
