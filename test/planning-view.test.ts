// The Planning screen's status filter, search and heading counts (src/shared/planning.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { concertFoldId, filterByQuery, filterByStatus, foldIds, lineFoldId, matchesQuery, statusesOf, uniqueCount } from "../src/shared/planning.ts";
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

const keys = (groups: PlanningGroup[]) => groups.map((g) => g.issues.map((i) => i.key));
const searched: PlanningGroup[] = [
  { line: "shop", concert: "Checkout", issues: [{ ...issue("PROJ-12", "In Progress"), summary: "Fix the Basket total", type: "Bug" }, { ...issue("PROJ-123", "To Do", "new"), summary: "Basket badge" }] },
  { line: "shop", concert: "Search", issues: [{ ...issue("PROJ-7", "Code Review"), summary: "Faster results" }] },
  { issues: [{ ...issue("GEN-1", "To Do", "new"), summary: "Tidy the README" }] },
];

test("filterByQuery: part of a key matches as a substring, case-insensitively", () => {
  assert.deepEqual(keys(filterByQuery(searched, "PROJ-12")), [["PROJ-12", "PROJ-123"], [], []]);
  assert.deepEqual(keys(filterByQuery(searched, "proj-7")), [[], ["PROJ-7"], []]);
  assert.deepEqual(keys(filterByQuery(searched, "proj12")), [[], [], []], "the dash is not skipped");
});

test("filterByQuery: summary words, case-insensitive, every term needed", () => {
  assert.deepEqual(keys(filterByQuery(searched, "basket")), [["PROJ-12", "PROJ-123"], [], []]);
  assert.deepEqual(keys(filterByQuery(searched, "  TOTAL basket ")), [["PROJ-12"], [], []]);
  assert.deepEqual(keys(filterByQuery(searched, "basket readme")), [[], [], []]);
});

test("filterByQuery: status and type match", () => {
  assert.deepEqual(keys(filterByQuery(searched, "code review")), [[], ["PROJ-7"], []]);
  assert.deepEqual(keys(filterByQuery(searched, "bug")), [["PROJ-12"], [], []]);
  assert.deepEqual(keys(filterByQuery(searched, "to do")), [["PROJ-123"], [], ["GEN-1"]]);
});

test("filterByQuery: the group's concert and orchestra match", () => {
  assert.deepEqual(keys(filterByQuery(searched, "checkout")), [["PROJ-12", "PROJ-123"], [], []]);
  assert.deepEqual(keys(filterByQuery(searched, "shop faster")), [[], ["PROJ-7"], []]);
  assert.equal(matchesQuery(searched[1].issues[0], "search"), false, "without the group, no concert to match");
  assert.equal(matchesQuery(searched[1].issues[0], "search", searched[1]), true);
});

test("filterByQuery: an empty or blank query gives the same groups; empty groups stay, so indices line up", () => {
  assert.equal(filterByQuery(searched, ""), searched);
  assert.equal(filterByQuery(searched, "   \t "), searched);
  assert.equal(matchesQuery(searched[0].issues[0], " "), true);
  const f = filterByQuery(searched, "readme");
  assert.equal(f.length, searched.length);
  assert.deepEqual(f.map((g) => [g.line, g.concert]), searched.map((g) => [g.line, g.concert]));
  assert.equal(searched[0].issues.length, 2, "the groups given are not changed");
  assert.equal(uniqueCount(filterByQuery(filterByStatus(searched, new Set(["To Do"])), "basket")), 1, "after the status filter");
});

test("foldIds: one orchestra, so no orchestra headings: the section and each concert (the empty Other ends in |)", () => {
  assert.deepEqual(foldIds("assigned", assigned), ["assigned", "assigned||Web", "assigned||App", "assigned||"]);
});

test("foldIds: several orchestras: each orchestra, then its concerts", () => {
  const groups: PlanningGroup[] = [
    { concert: "Web", issues: [a1] },
    { line: "shop", concert: "Checkout", issues: [a2] },
    { line: "shop", issues: [] },
    { concert: "App", issues: [] },
  ];
  assert.deepEqual(foldIds("testing", groups), ["testing", "testing|", "testing||Web", "testing||App", "testing|shop", "testing|shop|Checkout", "testing|shop|"]);
});

test("foldIds: a section without any issue folds only itself", () => {
  assert.deepEqual(foldIds("testing", []), ["testing"]);
  assert.deepEqual(foldIds("testing", [{ concert: "Web", issues: [] }]), ["testing"]);
});

test("fold ids: the ids the screen's headings use (and the ones kept in localStorage before)", () => {
  assert.equal(lineFoldId("assigned", "shop"), "assigned|shop");
  assert.equal(lineFoldId("assigned", undefined), "assigned|");
  assert.equal(lineFoldId("assigned", ""), "assigned|");
  assert.equal(concertFoldId("assigned", "shop", "Web"), "assigned|shop|Web");
  assert.equal(concertFoldId("assigned", "", undefined), "assigned||");
  for (const id of foldIds("testing", testing)) assert.ok(id === "testing" || id === concertFoldId("testing", testing[0]?.line, testing[0]?.concert));
});
