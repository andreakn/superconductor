import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { applyConfigInput, plainCodec } from "../src/main/core/config.ts";
import { currentIssues, dedupeAcrossSetups, groupByConcert, loadPlanning, newKeys, type PlanningSetup, PlanningWatch } from "../src/main/core/planning.ts";
import { Store } from "../src/main/core/store.ts";
import type { PlanningIssue, PlanningNews } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-planning-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const issue = (key: string): PlanningIssue => ({ key, summary: `About ${key}`, status: "To Do", category: "new", type: "Task", url: `https://acme.atlassian.net/browse/${key}` });

/** A Jira that answers searches from a table of JQL fragments to keys; `fail` makes every search throw. */
function fakeJira(table: [string, string[]][], fail?: string) {
  const asked: string[] = [];
  return {
    asked,
    search: async (jql: string) => {
      asked.push(jql);
      if (fail) throw new Error(fail);
      // The most specific fragment that matches (a concert's beats the plain assignee search).
      const hit = table.filter(([frag]) => jql.includes(frag)).sort((a, b) => b[0].length - a[0].length)[0];
      return (hit?.[1] ?? []).map(issue);
    },
  };
}

test("issues go under each concert they are in, and the rest under Other", () => {
  const groups = groupByConcert(["Web", "App"], { Web: [issue("A-1"), issue("A-2")], App: [issue("A-2"), issue("A-9")] }, [issue("A-1"), issue("A-2"), issue("A-3")]);
  assert.deepEqual(
    groups.map((g) => [g.concert, g.issues.map((i) => i.key)]),
    [
      ["Web", ["A-1", "A-2"]],
      ["App", ["A-2", "A-9"]],
      [undefined, ["A-3"]],
    ],
  );
  // Nothing outside the concerts: no Other; no concerts at all: everything is Other.
  assert.equal(groupByConcert(["Web"], { Web: [issue("A-1")] }, [issue("A-1")]).length, 1);
  assert.deepEqual(groupByConcert([], {}, [issue("A-1")]), [{ issues: [issue("A-1")] }]);
});

test("planning asks per concert (filter, else JQL) and for the tester field, and groups by orchestra", async () => {
  const general = fakeJira([
    ["assignee = currentUser()", ["G-1", "G-2", "G-3"]],
    ["filter = 100 AND assignee", ["G-1"]],
    ["(labels = app) AND assignee", ["G-2"]],
    ['"Tester" = currentUser()', ["G-7"]],
    ['filter = 100 AND "Tester"', []],
    ['(labels = app) AND "Tester"', []],
  ]);
  const shop = fakeJira([["assignee = currentUser()", ["S-1"]]]);
  const setups: PlanningSetup[] = [
    {
      id: "|g",
      jira: general,
      concerts: [
        { name: "Web", filterId: "100", jql: "ignored" },
        { name: "App", jql: "labels = app ORDER BY rank" },
        { name: "Empty" },
      ],
      testerField: "Tester",
    },
    { id: "shop|s", line: "shop", jira: shop },
  ];
  const v = await loadPlanning(setups, 42);
  assert.deepEqual(v.errors, []);
  assert.equal(v.fetchedAt, 42);
  assert.deepEqual(
    v.assigned.map((g) => [g.line, g.concert, g.issues.map((i) => i.key)]),
    [
      [undefined, "Web", ["G-1"]],
      [undefined, "App", ["G-2"]],
      [undefined, undefined, ["G-3"]],
      ["shop", undefined, ["S-1"]],
    ],
  );
  assert.deepEqual(
    v.testing.map((g) => g.issues.map((i) => i.key)),
    [[], [], ["G-7"]],
    "the tester list is grouped the same way",
  );
  assert.deepEqual(v.noTester, ["shop"]);
  assert.ok(general.asked.every((q) => q.includes("statusCategory != Done")), "only open issues");
  assert.equal(general.asked.length, 6, "all + 2 concerts, for assigned and for tester (Empty is skipped)");
});

test("a failing Jira setup is an error entry while the others still load", async () => {
  const v = await loadPlanning([
    { id: "|g", jira: fakeJira([], "Jira: the email or API token is wrong") },
    { id: "shop|s", line: "shop", jira: fakeJira([["assignee", ["S-1"]]]) },
    { id: "cafe|c", line: "cafe", jira: { error: "it is not set up: add the site, email and API token in Configure." } },
  ]);
  assert.deepEqual(v.errors, ["Jira: the email or API token is wrong", "The cafe orchestra's Jira: it is not set up: add the site, email and API token in Configure."]);
  assert.deepEqual(
    v.assigned.map((g) => g.issues.map((i) => i.key)),
    [["S-1"]],
  );
  assert.deepEqual(Object.keys(v.assignedBy), ["shop|s"]);
});

test("a concert whose search fails is an error; the rest of its Jira loads", async () => {
  const jira = {
    search: async (jql: string) => {
      if (jql.startsWith("filter = 999")) throw new Error("Jira: not found");
      return [issue("G-1")];
    },
  };
  const v = await loadPlanning([{ id: "|g", jira, concerts: [{ name: "Gone", filterId: "999" }] }]);
  assert.deepEqual(v.errors, ["Concert Gone in Jira: not found"]);
  assert.deepEqual(
    v.assigned.map((g) => [g.concert, g.issues.map((i) => i.key)]),
    [[undefined, ["G-1"]]],
  );
});

test("an issue both the general Jira and an orchestra's find (same site) is shown once, under the orchestra", async () => {
  // The general search has no project limit, so on the same site it finds the orchestra's S-1 too.
  const general = fakeJira([
    ["assignee = currentUser()", ["G-1", "S-1", "S-2"]],
    ['"Tester" = currentUser()', ["S-1"]],
  ]);
  const shop = fakeJira([
    ["assignee = currentUser()", ["S-1", "S-2"]],
    ["(labels = web) AND assignee", ["S-1"]],
    ['"Tester" = currentUser()', ["S-1"]],
    ['(labels = web) AND "Tester"', ["S-1"]],
  ]);
  const v = await loadPlanning(
    [
      { id: "|g", jira: general, testerField: "Tester" },
      { id: "shop|s", line: "shop", jira: shop, concerts: [{ name: "Web", jql: "labels = web" }], testerField: "Tester" },
    ],
    Date.now(),
    [issue("S-1").url],
  );
  // A marked issue the two setups share is current once, under the orchestra and its concert.
  assert.deepEqual(v.current.map((i) => [i.key, i.line, i.concert]), [["S-1", "shop", "Web"]]);
  assert.deepEqual(
    v.assigned.map((g) => [g.line, g.concert, g.issues.map((i) => i.key)]),
    [
      [undefined, undefined, ["G-1"]],
      ["shop", "Web", ["S-1"]],
      ["shop", undefined, ["S-2"]],
    ],
  );
  // The general tester list held only S-1: it is left with one empty Other.
  assert.deepEqual(
    v.testing.map((g) => [g.line, g.concert, g.issues.map((i) => i.key)]),
    [
      [undefined, undefined, []],
      ["shop", "Web", ["S-1"]],
    ],
  );
  // The new-issue watch still sees each setup's own.
  assert.deepEqual(
    v.assignedBy["|g"].map((i) => i.key),
    ["G-1", "S-1", "S-2"],
  );
});

test("dedupeAcrossSetups: the same key on another site is another issue; untouched groups stay", () => {
  const at = (key: string, site: string) => ({ ...issue(key), url: `https://${site}.atlassian.net/browse/${key}` });
  const groups = [
    { concert: "Ops", issues: [at("S-1", "acme")] },
    { concert: "Empty", issues: [] },
    { issues: [at("S-1", "other"), at("G-1", "acme")] },
    { line: "shop", issues: [at("S-1", "acme")] },
  ];
  assert.deepEqual(
    dedupeAcrossSetups(groups).map((g) => [g.line, g.concert, g.issues.map((i) => i.url)]),
    [
      // Ops held only the orchestra's issue: it goes. Empty was empty before: it stays.
      [undefined, "Empty", []],
      [undefined, undefined, ["https://other.atlassian.net/browse/S-1", "https://acme.atlassian.net/browse/G-1"]],
      ["shop", undefined, ["https://acme.atlassian.net/browse/S-1"]],
    ],
  );
  // No orchestra's groups: nothing changes.
  const general = groups.slice(0, 3);
  assert.equal(dedupeAcrossSetups(general), general);
});

test("newKeys: nothing on the first look, then only keys not seen before", () => {
  assert.deepEqual(newKeys(undefined, ["A-1", "A-2"]), []);
  assert.deepEqual(newKeys(["A-1", "A-2"], ["A-2", "A-1"]), []);
  assert.deepEqual(newKeys(["A-1", "A-2"], ["A-1", "A-3", "A-3"]), ["A-3"]);
  assert.deepEqual(newKeys([], ["A-1"]), ["A-1"]);
});

test("the watch notes what it sees, announces only newly assigned issues, and keeps that across restarts", async () => {
  const file = join(tmp, "watch", "state.json");
  const keys = ["A-1"];
  const jira = { search: async () => keys.map(issue) };
  const news: PlanningNews[] = [];
  const watch = () => new PlanningWatch({ store: new Store(file), setups: () => [{ id: "|a", jira }], notify: (n) => news.push(n) });
  const w = watch();
  assert.deepEqual(await w.poll(), [], "first look: nothing is new");
  keys.push("A-2");
  assert.deepEqual(
    (await w.poll()).map((i) => i.key),
    ["A-2"],
  );
  assert.equal(news.length, 1);
  assert.deepEqual(await w.poll(), []);
  // After a restart the seen keys are still there.
  keys.push("A-3");
  const again = watch();
  await again.load();
  assert.deepEqual(
    news.map((n) => n.issues.map((i) => i.key)),
    [["A-2"], ["A-3"]],
  );
  // A setup that fails is left as it was seen.
  const failing = new PlanningWatch({ store: new Store(file), setups: () => [{ id: "|a", jira: { search: async () => Promise.reject(new Error("offline")) } }], notify: (n) => news.push(n) });
  await failing.poll();
  assert.deepEqual(new Store(file).get().planningSeen, { "|a": ["A-1", "A-2", "A-3"] });
});

test("a Jira setup's tester field is saved, trimmed", () => {
  const saved = applyConfigInput({}, { jira: { level: "optional", site: "https://acme.atlassian.net", testerField: " Tester " }, lines: { shop: { jira: { level: "optional", testerField: "" } } } }, plainCodec);
  assert.equal(saved.jira?.testerField, "Tester");
  assert.equal(saved.lines?.shop?.jira?.testerField, undefined);
});

test("current issues: the marked ones, once each, in list order, with their orchestra and concert", () => {
  const url = (k: string) => issue(k).url;
  const groups = [
    { line: "shop", concert: "Web", issues: [issue("A-1"), issue("A-2")] },
    { line: "shop", issues: [issue("A-2"), issue("A-3")] },
  ];
  assert.deepEqual(
    currentIssues([url("A-3"), url("A-2"), url("Z-9")], groups).map((i) => [i.key, i.line, i.concert]),
    [
      ["A-2", "shop", "Web"],
      ["A-3", "shop", undefined],
    ],
  );
  assert.deepEqual(currentIssues([], groups), []);
});

test("marks as current are kept across restarts, can be removed, and are dropped only after a full, clean load", async () => {
  const file = join(tmp, "current", "state.json");
  const keys = ["A-1", "A-2"];
  const jira = { search: async () => keys.map(issue) };
  let fail = false;
  const watch = () =>
    new PlanningWatch({
      store: new Store(file),
      setups: () => [{ id: "|a", jira: fail ? { error: "offline" } : jira, testerField: "Tester" }],
      notify: () => {},
    });
  const w = watch();
  w.setCurrent(issue("A-1").url, true);
  w.setCurrent(issue("A-1").url, true);
  w.setCurrent(issue("A-2").url, true);
  assert.deepEqual(new Store(file).get().planningCurrent, [issue("A-1").url, issue("A-2").url], "once each, kept by a new Store");
  assert.deepEqual((await watch().load()).current.map((i) => i.key), ["A-1", "A-2"]);
  w.setCurrent(issue("A-2").url, false);
  assert.deepEqual((await watch().load()).current.map((i) => i.key), ["A-1"]);
  // A Jira that cannot be read must not lose the marks.
  fail = true;
  const broken = await watch().load();
  assert.ok(broken.errors.length);
  assert.deepEqual(new Store(file).get().planningCurrent, [issue("A-1").url]);
  // Once the issue is no longer open, a clean load drops the mark.
  fail = false;
  keys.splice(0, keys.length);
  assert.deepEqual((await watch().load()).current, []);
  assert.deepEqual(new Store(file).get().planningCurrent, []);
});
