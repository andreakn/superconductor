// The sidebar's wish tally (src/shared/wishes.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tallyText, wishTally } from "../src/shared/wishes.ts";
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
