// A repo's .devtools/wish.md: its sections, and the lines each step of the wish pipeline is told.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWishFile, wishImplementLines, wishTriageLines, wishVerifyLines } from "../src/shared/wishfile.ts";

test("every section is read, headings in any case; text before the first heading and unknown sections are ignored", () => {
  const w = parseWishFile(
    [
      "# Wishes in this repo",
      "Preamble, ignored.",
      "## Triage",
      "Look at docs/ too.",
      "",
      "Second paragraph.",
      "## PLAN",
      "Name the migrations.",
      "## Something else",
      "ignored as well",
      "## implement ##",
      "Run npm run lint.",
      "### A sub-heading stays in its section",
      "## Verify",
      "Open the app.",
      "## Rubric",
      "- CHANGELOG.md has an entry",
      "* No new dependencies",
      "1. Errors are logged",
      "## Done   Means",
      "- [ ] npm run lint passes",
      "- [x] the docs page is updated,",
      "  with an example",
    ].join("\r\n"),
  );
  assert.deepEqual(w, {
    triage: "Look at docs/ too.\n\nSecond paragraph.",
    plan: "Name the migrations.",
    implement: "Run npm run lint.\n### A sub-heading stays in its section",
    verify: "Open the app.",
    rubric: ["CHANGELOG.md has an entry", "No new dependencies", "Errors are logged"],
    done: ["npm run lint passes", "the docs page is updated, with an example"],
  });
});

test("missing and empty sections are absent; no file is no sections", () => {
  assert.deepEqual(parseWishFile(undefined), { rubric: [], done: [] });
  assert.deepEqual(parseWishFile(""), { rubric: [], done: [] });
  assert.deepEqual(parseWishFile("Just text, no headings.\n- a list"), { rubric: [], done: [] }, "a preamble only");
  assert.deepEqual(parseWishFile("## Triage\n\n   \n## Verify\nCheck it.\n## Rubric\nprose, not a list\n## Done means\n"), { verify: "Check it.", rubric: [], done: [] });
});

test("a heading inside a fenced code block does not start a section", () => {
  const w = parseWishFile("## Implement\nLike this:\n```md\n## Verify\nnot a section\n```\nDone.");
  assert.equal(w.implement, "Like this:\n```md\n## Verify\nnot a section\n```\nDone.");
  assert.equal(w.verify, undefined);
});

test("each step's lines say they come from the repo's .devtools/wish.md, and are empty when there is nothing", () => {
  assert.deepEqual(wishTriageLines(undefined), []);
  assert.deepEqual(wishTriageLines({ rubric: ["x"], done: [] }), [], "the rubric is the verifier's");
  assert.deepEqual(wishImplementLines({ rubric: [], done: [], triage: "t" }), []);
  assert.deepEqual(wishVerifyLines(undefined), []);
  const w = parseWishFile("## Triage\nT\n## Plan\nP\n## Implement\nI\n## Verify\nV\n## Done means\n- d1\n- d2");
  const triage = wishTriageLines(w).join("\n");
  assert.match(triage, /\.devtools\/wish\.md adds to triage:\n\nT/);
  assert.match(triage, /\.devtools\/wish\.md says about the plan you write:\n\nP/);
  assert.match(triage, /start your done list from these items, adapted to this wish[^\n]*\n- d1\n- d2$/);
  assert.equal(wishImplementLines(w).join("\n"), "\nThis repo's .devtools/wish.md adds to implementing:\n\nI");
  assert.equal(wishVerifyLines(w).join("\n"), "\nThis repo's .devtools/wish.md adds to verifying:\n\nV");
});
