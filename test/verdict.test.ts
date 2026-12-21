// The verifier's rubric and risk (shared/verdict.ts): what counts, and how it reads on the issue and the wish card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedRisk, enforceRubric, fixCites, riskWithin, rubricEntry, rubricLine, rubricMarkdown } from "../src/shared/verdict.ts";
import type { Rubric, WishVerdict } from "../src/shared/types.ts";

const g = (grade: "pass" | "fail" | "n/a", note = "ok") => ({ grade, note });
const rubric = (over: Partial<Rubric> = {}): Rubric => ({ requirements: g("pass"), builds: g("pass"), tests: g("pass"), coverage: g("pass"), testQuality: g("pass"), codeQuality: g("pass"), scope: g("pass"), recorded: g("pass"), ...over });
const v = (over: Partial<Extract<WishVerdict, { kind: "verification" }>> = {}): Extract<WishVerdict, { kind: "verification" }> => ({ kind: "verification", approved: true, summary: "s", rubric: rubric(), risk: "low", riskReason: "small", ...over });

test("riskWithin: up to the highest allowed (default low); no risk is never within", () => {
  assert.equal(riskWithin("low", "low"), true);
  assert.equal(riskWithin("medium", "low"), false);
  assert.equal(riskWithin("medium", "medium"), true);
  assert.equal(riskWithin("high", "medium"), false);
  assert.equal(riskWithin("high", "high"), true);
  assert.equal(riskWithin("low", undefined), true);
  assert.equal(riskWithin(undefined, "high"), false);
  assert.equal(riskWithin("nonsense" as never, "high"), false);
});

test("enforceRubric: a clean approval stays as it is", () => {
  const r = enforceRubric(v());
  assert.equal(r.changed, undefined);
  assert.equal(r.verdict.approved, true);
  assert.equal(r.verdict.risk, "low");
});

test("enforceRubric: failed requirements, builds, tests or recorded override approved; coverage, quality and scope do not", () => {
  for (const c of ["requirements", "builds", "tests", "recorded"] as const) {
    const r = enforceRubric(v({ rubric: rubric({ [c]: g("fail", "nope") }) }));
    assert.equal(r.verdict.approved, false, c);
    assert.match(String(r.verdict.fixes), /Failed in your own rubric: nope/, c);
    assert.ok(r.verdict.fixes!.every(fixCites), `${c}: the fixes it adds cite the criterion`);
    assert.match(r.changed ?? "", /approved overridden/, c);
  }
  for (const c of ["coverage", "testQuality", "codeQuality", "scope"] as const) assert.equal(enforceRubric(v({ rubric: rubric({ [c]: g("fail") }) })).verdict.approved, true, `${c} alone does not block`);
  const kept = enforceRubric(v({ approved: false, fixes: ["a"], rubric: rubric({ tests: g("fail", "red") }) }));
  assert.deepEqual(kept.verdict.fixes, ["a"], "already not approved: nothing added");
});

test("enforceRubric: no risk (or an unknown one) is high; an incomplete rubric is dropped and said", () => {
  const r = enforceRubric(v({ risk: undefined }));
  assert.equal(r.verdict.risk, "high");
  assert.match(r.changed ?? "", /counted as high/);
  assert.equal(enforceRubric(v({ risk: "dire" as never })).verdict.risk, "high");
  const partial = enforceRubric(v({ rubric: { requirements: g("pass") } as never }));
  assert.equal(partial.verdict.rubric, undefined);
  assert.match(partial.changed ?? "", /no complete rubric/);
  assert.equal(enforceRubric(v({ rubric: rubric({ builds: { grade: "maybe", note: "" } as never }) })).verdict.rubric, undefined, "an unknown grade is no grade");
});

test("rubricMarkdown and rubricLine: a table, the risk under it, one line for the card", () => {
  const md = rubricMarkdown(rubric({ coverage: g("n/a", "nothing testable"), tests: g("fail", "2 | red") }), "medium", "shared code");
  assert.match(md, /^\| Criterion \| \| Note \|\n\|---\|---\|---\|\n\| Meets requirements \| ✅ \| ok \|/);
  assert.match(md, /\| Test coverage of the change \| ➖ \| nothing testable \|/);
  assert.match(md, /\| Tests pass \| ❌ \| 2 \\\| red \|/, "a pipe in a note does not break the table");
  assert.match(md, /\*\*Merge risk: 🟠 Medium\*\*: shared code$/);
  assert.equal(rubricMarkdown(undefined, "low"), "**Merge risk: 🟢 Low**");
  assert.equal(rubricMarkdown(undefined, undefined), "");
  assert.equal(rubricLine(rubric({ coverage: g("n/a"), tests: g("fail") }), "high"), "🔴 High risk · 6 pass, 1 fail, 1 n/a");
  assert.equal(rubricLine(undefined, "low"), "🟢 Low risk");
});

test("allowedRisk: the orchestra's highest, or what the user marked the wish OK at if higher (never lower)", () => {
  assert.equal(allowedRisk(undefined, undefined), "low");
  assert.equal(allowedRisk("low", "medium"), "medium");
  assert.equal(allowedRisk("high", "medium"), "high");
  assert.equal(allowedRisk("medium", undefined), "medium");
});

test("rubricMarkdown: a rubric saved before a criterion existed shows it as n/a", () => {
  const { recorded: _dropped, ...old } = rubric();
  const md = rubricMarkdown(old as Rubric, "low");
  assert.match(md, /\| Recorded \| ➖ \|  \|/);
});

test("rubricEntry: a criterion missing from an old rubric is n/a with no note (what RubricList shows instead of crashing)", () => {
  const { recorded: _dropped, ...old } = rubric({ tests: g("fail", "red") });
  assert.deepEqual(rubricEntry(old as Rubric, "recorded"), { grade: "n/a", note: "" });
  assert.deepEqual(rubricEntry(old as Rubric, "tests"), { grade: "fail", note: "red" });
});

test("fixCites: a fix starts with a rubric criterion or a done-means item in brackets, then says what to fix", () => {
  assert.ok(fixCites("[Builds] tsc fails in src/a.ts"));
  assert.ok(fixCites("[tests pass] the null case is red"));
  assert.ok(fixCites("[Test coverage of the change] nothing covers trialRunEnded"));
  assert.ok(fixCites("[Done: the Lessons tab shows each stage] no badge on retired lessons"));
  assert.ok(!fixCites("Fix the null case"));
  assert.ok(!fixCites("[Builds]"), "a citation alone fixes nothing");
  assert.ok(!fixCites("[Done:] something"), "a done-means item needs its text");
  assert.ok(!fixCites("[Vibes] it feels off"), "only the rubric's criteria");
  assert.ok(!fixCites("Builds: tsc fails"));
});
