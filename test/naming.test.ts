// A repo's naming rules, read from its CI, and branch names that pass them.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { branchFor, branchTag, namingRules, namingText, rulesIn } from "../src/main/core/naming.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-naming-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const TITLE = "^(feat|fix|chore)\\((NOJIRA|[A-Z][A-Z0-9]+-[0-9]+)\\): [A-Z].*$";
const BRANCH = "^(feat|fix|chore)/(NOJIRA|[A-Z][A-Z0-9]+-[0-9]+)-[a-z0-9][a-z0-9._-]*$";

// The shape of a real check: the title step, then a branch step that also reads the title (to compare tickets).
const WORKFLOW = `name: PR Naming Check
on:
  pull_request:
jobs:
  pr-naming:
    runs-on: ubuntu-latest
    steps:
      - name: Enforce conventional title with scope
        env:
          PR_TITLE: \${{ github.event.pull_request.title }}
        run: |
          pattern='${TITLE}'
          if [[ ! "$PR_TITLE" =~ $pattern ]]; then
            exit 1
          fi

      - name: Enforce branch name with the title's ticket
        if: \${{ !startsWith(github.head_ref, 'dependabot/') }}
        env:
          BRANCH: \${{ github.head_ref }}
          PR_TITLE: \${{ github.event.pull_request.title }}
        run: |
          pattern='${BRANCH}'
          if [[ ! "$BRANCH" =~ $pattern ]]; then
            exit 1
          fi
`;

test("reads the branch and title regexes from the steps that test them", () => {
  assert.deepEqual(rulesIn(WORKFLOW), { title: TITLE, branch: BRANCH });
});

test("a workflow that checks no names has no rules", () => {
  assert.deepEqual(rulesIn("jobs:\n  build:\n    steps:\n      - run: npm test\n"), {});
});

test("finds the rules in the repo's workflows, and none without", () => {
  const repo = join(tmp, "shop");
  mkdirSync(join(repo, ".github", "workflows"), { recursive: true });
  writeFileSync(join(repo, ".github", "workflows", "ci.yml"), "jobs: {}\n");
  writeFileSync(join(repo, ".github", "workflows", "pr-naming.yml"), WORKFLOW);
  assert.deepEqual(namingRules(repo), { title: TITLE, branch: BRANCH, file: ".github/workflows/pr-naming.yml" });
  assert.equal(namingRules(join(tmp, "nowhere")), null);
});

test("keeps the usual branch name where the repo has no rule or it passes", () => {
  assert.equal(branchFor(null, "feature", "imagine", "SHOP-1", 1), "feature/SHOP-1-imagine");
  assert.equal(branchFor({ branch: "^feature/", file: "x" }, "feature", "imagine", undefined, 2), "feature/imagine-p2");
});

test("picks a prefix (and a no-key placeholder) the repo's rule accepts", () => {
  const rules = { branch: BRANCH, file: "x" };
  assert.equal(branchFor(rules, "feature", "imagine", "SHOP-8716", 1), "feat/SHOP-8716-imagine");
  assert.equal(branchFor(rules, "feature", "imagine", undefined, 1), "feat/NOJIRA-imagine");
  assert.equal(branchFor(rules, "fix", "imagine", "SHOP-2", 3), "fix/SHOP-2-imagine-p3");
});

test("tags song-only branch names so features with the same song stay apart; a Jira key needs no tag", () => {
  assert.equal(branchTag("1f712307-9d36-401c-a85f-bf8374566fce"), "1f71");
  assert.equal(branchFor(null, "feature", "imagine", undefined, 1, "1f71"), "feature/imagine-1f71");
  assert.equal(branchFor(null, "feature", "imagine", undefined, 2, "1f71"), "feature/imagine-1f71-p2");
  assert.equal(branchFor(null, "feature", "imagine", "SHOP-1", 1, "1f71"), "feature/SHOP-1-imagine");
  assert.equal(branchFor({ branch: BRANCH, file: "x" }, "feature", "imagine", undefined, 1, "1f71"), "feat/NOJIRA-imagine-1f71");
});

test("falls back to the usual name when nothing passes", () => {
  assert.equal(branchFor({ branch: "^release/", file: "x" }, "feature", "imagine", "SHOP-1", 1), "feature/SHOP-1-imagine");
});

test("tells the agent the rules and that the repo's win", () => {
  assert.equal(namingText("shop", null), "");
  const text = namingText("shop", { title: TITLE, branch: BRANCH, file: ".github/workflows/pr-naming.yml" });
  assert.match(text, /PR titles must match/);
  assert.match(text, /cannot be renamed/);
  assert.match(text, /the repo's win/);
});
