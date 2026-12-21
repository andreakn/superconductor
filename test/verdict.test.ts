// The verifier's rubric and risk (shared/verdict.ts): what counts, and how it reads on the issue and the wish card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedRisk, applyReproduction, doneMarkdown, enforceDone, enforceRubric, fixCites, gradedItems, planWithDone, riskWithin, rubricEntry, rubricLine, rubricMarkdown, verifierExampleLines, verifierRubricLines } from "../src/shared/verdict.ts";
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

// ---- what done means, and reproduction (#118)

test("planWithDone: the plan ends with a Done means checklist, once", () => {
  const plan = planWithDone("1. Add it.\n2. npm test\n", ["npm test passes", "- [ ] README.md says how", "  ", "* the CLI prints 2"]);
  assert.equal(plan, "1. Add it.\n2. npm test\n\n## Done means\n- [ ] npm test passes\n- [ ] README.md says how\n- [ ] the CLI prints 2");
  assert.equal(planWithDone(plan, ["npm test passes"]), "1. Add it.\n2. npm test\n\n## Done means\n- [ ] npm test passes", "a list already at the end is replaced, not doubled");
  assert.equal(planWithDone("1. Add it.", []), "1. Add it.", "no items: the plan as it is");
});

test("enforceDone: a failed done item makes it not approved, with a [Done: …] fix that cites", () => {
  const items = ["npm test passes", "README.md says how"];
  const r = enforceDone(v({ done: [{ item: "npm test passes", grade: "pass", note: "ran it" }, { item: "README.md says how", grade: "fail", note: "unchanged" }] }), items);
  assert.equal(r.verdict.approved, false);
  assert.deepEqual(r.verdict.fixes, ["[Done: README.md says how] unchanged"]);
  assert.ok(r.verdict.fixes!.every(fixCites));
  assert.match(r.changed ?? "", /approved overridden: done-means item\(s\) failed: README\.md says how/);
  const all = enforceDone(v({ done: items.map((item) => ({ item, grade: "pass" as const, note: "ok" })) }), items);
  assert.equal(all.verdict.approved, true, "every item passed: as it was");
  assert.equal(all.changed, undefined);
  const cited = enforceDone(v({ approved: false, fixes: ["[Done: README.md says how] write it"], done: [{ item: "npm test passes", grade: "pass", note: "" }, { item: "README.md says how", grade: "fail", note: "x" }] }), items);
  assert.deepEqual(cited.verdict.fixes, ["[Done: README.md says how] write it"], "a fix citing it already: none added");
  assert.equal(enforceDone(v(), undefined).verdict.approved, true, "nothing expected (a run from before): as it was");
});

test("enforceDone: expected items without grades fail closed", () => {
  const r = enforceDone(v({ done: undefined }), ["npm test passes"]);
  assert.equal(r.verdict.approved, false);
  assert.deepEqual(r.verdict.fixes, ["[Done: npm test passes] not graded by the verifier"]);
  assert.match(r.changed ?? "", /1 done-means item\(s\) were not graded, counted as failed/);
  const byPlace = enforceDone(v({ done: [{ item: "tests (short)", grade: "pass", note: "ok" }] }), ["npm test passes"]);
  assert.equal(byPlace.verdict.approved, true, "as many grades as items: matched by position when the text differs");
});

test("verifierRubricLines lists the done items to grade; the examples follow the rubric only when there are some", () => {
  const lines = verifierRubricLines(undefined, ["npm test passes", "- [ ] README.md says how"]).join("\n");
  assert.match(lines, /grade each item of the plan's "Done means" list pass or fail in done[^\n]*\n- npm test passes\n- README\.md says how/);
  assert.doesNotMatch(verifierRubricLines().join("\n"), /Done means/, "no items: nothing about them");
  assert.deepEqual(verifierExampleLines(undefined), []);
  assert.deepEqual(verifierExampleLines("  \n"), []);
  assert.match(verifierExampleLines("### Approve\nok").join("\n"), /^\nScored example verdicts for this repo \(calibration: grade as strictly as these; they are examples, not this work\):\n\n### Approve/);
});

test("the repo's own rubric items (.devtools/wish.md) are listed to grade after the done items, once, and enforced like them", () => {
  assert.deepEqual(verifierRubricLines(undefined, ["a"], []), verifierRubricLines(undefined, ["a"]), "none: the lines as they were");
  const lines = verifierRubricLines(undefined, ["npm test passes"], ["- CHANGELOG.md has an entry", "NPM test passes"]).join("\n");
  assert.match(lines, /\.devtools\/wish\.md adds criteria of its own[^\n]*\n- CHANGELOG\.md has an entry\napproved only if/, "a repeat of a done item is not listed twice");
  assert.match(verifierRubricLines(undefined, undefined, ["x"]).join("\n"), /adds criteria of its own[^\n]*\n- x\n/, "without done items too");
  assert.deepEqual(gradedItems(["npm test passes"], ["- CHANGELOG.md has an entry", "NPM test passes"]), ["npm test passes", "CHANGELOG.md has an entry"]);
  assert.deepEqual(gradedItems(undefined, undefined), []);
  const v = { kind: "verification" as const, approved: true, summary: "ok", done: [{ item: "npm test passes", grade: "pass" as const, note: "ran it" }] };
  const out = enforceDone(v, gradedItems(["npm test passes"], ["CHANGELOG.md has an entry"]));
  assert.equal(out.verdict.approved, false, "the ungraded rubric item fails it");
  assert.deepEqual(out.verdict.fixes, ["[Done: CHANGELOG.md has an entry] not graded by the verifier"]);
});

test("doneMarkdown: a table of the grades, empty without any", () => {
  assert.equal(doneMarkdown(undefined), "");
  assert.equal(doneMarkdown([{ item: "a | b", grade: "pass", note: "ok" }, { item: "c", grade: "fail", note: "x\ny" }]), "| Done means | | Note |\n|---|---|---|\n| a \\| b | ✅ | ok |\n| c | ❌ | x y |");
});

test("applyReproduction: only reproduced (or unanswered) fixes are kept; none reproduced is approved at medium or higher", () => {
  const notOk = v({ approved: false, fixes: ["[Tests pass] a", "[Scope] b", "[Builds] c"], rubric: rubric({ tests: g("fail", "red") }), done: [{ item: "x", grade: "fail", note: "n" }] });
  const some = applyReproduction(notOk, [{ fix: "[Tests pass] a", reproduced: true, note: "saw it" }, { fix: "[Scope]  b", reproduced: false, note: "fine" }]);
  assert.equal(some.verdict.approved, false);
  assert.deepEqual(some.verdict.fixes, ["[Tests pass] a (reproduced: saw it)", "[Builds] c"], "c had no finding: kept (fail closed)");
  assert.deepEqual(some.dropped, [{ fix: "[Scope] b", note: "fine" }]);
  assert.equal(some.cleared, false);
  const none = applyReproduction(notOk, ["[Tests pass] a", "[Scope] b", "[Builds] c"].map((fix) => ({ fix, reproduced: false, note: "no" })));
  assert.equal(none.verdict.approved, true);
  assert.deepEqual(none.verdict.fixes, []);
  assert.equal(none.verdict.risk, "medium", "low raised: the two contexts disagreed");
  assert.match(String(none.verdict.riskReason), /could not reproduce the verifier's 3 finding\(s\)/);
  assert.deepEqual(none.overridden, ["Tests pass", "Done: x"]);
  assert.equal(none.cleared, true);
  assert.equal(applyReproduction({ ...notOk, risk: "high", riskReason: "auth" }, ["[Tests pass] a", "[Scope] b", "[Builds] c"].map((fix) => ({ fix, reproduced: false, note: "no" }))).verdict.risk, "high", "never lowered");
  assert.deepEqual(applyReproduction(notOk, undefined).verdict.fixes, notOk.fixes, "no findings at all: every fix counts");
});
