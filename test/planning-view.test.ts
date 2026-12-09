// The Planning screen's status filter and heading counts (src/shared/planning.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { filterByStatus, statusesOf, uniqueCount } from "../src/shared/planning.ts";
import type { PlanningGroup, PlanningIssue } from "../src/shared/types.ts";

const issue = (key: string, status: string, category: PlanningIssue["category"] = "indeterminate"): PlanningIssue => ({
  key,
  summary: `About ${key}`,
  status,
  category,
  type: "Task",
  url: `https://acme.atlassian.net/browse/${key}`,
});

const a1 = issue("A-1", "To Do", "new");
const a2 = issue("A-2", "In Progress");
const a3 = issue("A-3", "Code Review");
const a4 = issue("A-4", "Backlog", "new");
const a5 = issue("A-5", "Resolved", "done");
const assigned: PlanningGroup[] = [
  { concert: "Web", issues: [a1, a2] },
  { concert: "App", issues: [a2, a3] },
  { issues: [a4] },
];
const testing: PlanningGroup[] = [{ line: "shop", issues: [a1, a5, issue("S-1", "In Progress")] }];

test("statusesOf: every status in both lists, counted by distinct issue, ordered by category then name", () => {
  assert.deepEqual(statusesOf([assigned, testing]), [
    { status: "Backlog", category: "new", count: 1 },
    { status: "To Do", category: "new", count: 1 },
    { status: "Code Review", category: "indeterminate", count: 1 },
    { status: "In Progress", category: "indeterminate", count: 2 },
    { status: "Resolved", category: "done", count: 1 },
  ]);
  assert.deepEqual(statusesOf([[], []]), []);
});

test("filterByStatus: hidden statuses go, the groups stay", () => {
  const f = filterByStatus(assigned, new Set(["In Progress", "Backlog"]));
  assert.deepEqual(
    f.map((g) => [g.concert, g.issues.map((i) => i.key)]),
    [
      ["Web", ["A-1"]],
      ["App", ["A-3"]],
      [undefined, []],
    ],
  );
  assert.equal(filterByStatus(assigned, new Set()), assigned, "nothing hidden: the same groups");
  assert.equal(assigned[0].issues.length, 2, "the groups given are not changed");
});

test("uniqueCount: an issue in two concerts counts once", () => {
  assert.equal(uniqueCount(assigned), 4);
  assert.equal(uniqueCount(filterByStatus(assigned, new Set(["To Do"]))), 3);
  assert.equal(uniqueCount([]), 0);
});
