import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { concertsOf } from "../src/main/core/config.ts";
import { addToConcertSprint, isEpicType, Jira, pickCloseTransition, pickStoryType, pickSubtaskType, pickTaskType, parseKey, readFeatureJira, writeFeatureJira } from "../src/main/core/jira.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-jira-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** A fake Jira: records calls and answers from a table. */
function fakeFetch(routes: Record<string, (body: any) => [number, unknown]>) {
  const calls: { method: string; path: string; auth: string; body?: any }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    const u = new URL(url);
    const path = u.pathname + u.search;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: init.method!, path, auth: String((init.headers as Record<string, string>).Authorization), body });
    const route = Object.keys(routes).find((r) => `${init.method} ${path}`.startsWith(r));
    const [status, json] = route ? routes[route](body) : [404, { errorMessages: ["no route"] }];
    return new Response(JSON.stringify(json), { status });
  }) as typeof fetch;
  return { fn, calls };
}

const auth = { site: "https://acme.atlassian.net/", email: "me@acme.com", token: "t0k" };

test("keys are found in keys and URLs", () => {
  assert.equal(parseKey("abc-123"), "ABC-123");
  assert.equal(parseKey("https://acme.atlassian.net/browse/ABC-77?focus=1"), "ABC-77");
  assert.equal(parseKey("no key here"), null);
});

test("issues are read with basic auth and get browse URLs", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/ABC-1": () => [200, { key: "ABC-1", fields: { summary: "Big thing", status: { name: "In Progress" }, issuetype: { name: "Story" }, subtasks: [{ key: "ABC-2", fields: { summary: "web" } }] } }],
  });
  const j = new Jira(auth, f.fn);
  const i = await j.issue("ABC-1");
  assert.deepEqual(i, { key: "ABC-1", summary: "Big thing", status: "In Progress", type: "Story", url: "https://acme.atlassian.net/browse/ABC-1", subtasks: [{ key: "ABC-2", summary: "web" }] });
  assert.match(f.calls[0].path, /fields=[^&]*description/);
  assert.equal(f.calls[0].auth, `Basic ${Buffer.from("me@acme.com:t0k").toString("base64")}`);
});

test("subtasks are created with the project's sub-task type under the parent", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes": () => [200, { issueTypes: [{ id: "1", name: "Story" }, { id: "5", name: "Underoppgave", subtask: true }] }],
    "POST /rest/api/3/issue": () => [201, { key: "ABC-9" }],
  });
  const key = await new Jira(auth, f.fn).createSubtask("ABC-1", "web: Big thing");
  assert.equal(key, "ABC-9");
  assert.deepEqual(f.calls.find((c) => c.method === "POST")!.body.fields, { project: { key: "ABC" }, parent: { key: "ABC-1" }, summary: "web: Big thing", issuetype: { id: "5" } });
});

test("a design (or other special) sub-task type is never picked, even when the project lists it first", () => {
  const shop = [
    { id: "1", name: "Story", subtask: false },
    { id: "10305", name: "Design Sub-Task", subtask: true },
    { id: "10003", name: "Sub-task", subtask: true },
  ];
  assert.equal(pickSubtaskType(shop, "SHOP").id, "10003");
  assert.equal(pickSubtaskType([{ id: "9", name: "Dev subtask", subtask: true }, { id: "8", name: "Bug sub-task", subtask: true }].reverse(), "X").id, "9", "the ordinary one");
  assert.throws(() => pickSubtaskType([{ id: "10305", name: "Design Sub-Task", subtask: true }], "SHOP"), /no plain sub-task type \(only Design Sub-Task\)/);
  assert.equal(pickTaskType([{ id: "2", name: "Design Task", subtask: false }, { id: "4", name: "Epic", subtask: false }, { id: "5", name: "Improvement", subtask: false }], "X").id, "5");
});

test("new tasks prefer the Task type", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes": () => [200, { values: [{ id: "1", name: "Story" }, { id: "3", name: "Task" }, { id: "5", name: "Sub-task", subtask: true }] }],
    "POST /rest/api/3/issue": () => [201, { key: "ABC-10" }],
  });
  assert.equal(await new Jira(auth, f.fn).createTask("ABC", "Do it"), "ABC-10");
  assert.equal(f.calls.find((c) => c.method === "POST")!.body.fields.issuetype.id, "3");
});

test("errors say what went wrong", async () => {
  const f = fakeFetch({ "GET /rest/api/3/myself": () => [401, {}] });
  await assert.rejects(new Jira(auth, f.fn).myself(), /email or API token is wrong/);
  assert.throws(() => new Jira({ ...auth, site: "http://acme.atlassian.net" }), /https/);
  assert.doesNotThrow(() => new Jira({ ...auth, site: "http://localhost:1234" }));
});

test("jira.txt round-trips and tolerates hand edits", () => {
  writeFeatureJira(tmp, { task: "ABC-1", subtasks: { "family-app": "ABC-2", sheets: "ABC-3" } });
  assert.equal(readFileSync(join(tmp, "jira.txt"), "utf8"), "ABC-1\nfamily-app: ABC-2\nsheets: ABC-3\n");
  assert.deepEqual(readFeatureJira(tmp), { task: "ABC-1", subtasks: { "family-app": "ABC-2", sheets: "ABC-3" } });
  writeFileSync(join(tmp, "jira.txt"), "# feature\nhttps://acme.atlassian.net/browse/ABC-5\n\nweb : https://acme.atlassian.net/browse/ABC-6\n");
  assert.deepEqual(readFeatureJira(tmp), { task: "ABC-5", subtasks: { web: "ABC-6" } });
  writeFeatureJira(tmp, { subtasks: {} });
  assert.deepEqual(readFeatureJira(tmp), { subtasks: {} });
});

test("a typed key or issue link is a key; a summary that mentions one is not", async () => {
  const { parseKeyLike } = await import("../src/shared/jirakey.ts");
  assert.equal(parseKeyLike(" abc-123 "), "ABC-123");
  assert.equal(parseKeyLike("https://acme.atlassian.net/browse/ABC-77?focus=1"), "ABC-77");
  assert.equal(parseKeyLike("Fix ABC-12 again"), null);
  assert.equal(parseKeyLike("Gift receipts"), null);
});

test("fields the project requires on new issues: the parent's value, else the user for a person field, else a clear error", async () => {
  const meta = {
    fields: [
      { fieldId: "summary", name: "Summary", required: true },
      { fieldId: "reporter", name: "Reporter", required: true, hasDefaultValue: true },
      { fieldId: "customfield_11882", name: "Owner", required: true, schema: { type: "user" } },
      { fieldId: "customfield_200", name: "Team", required: true, schema: { type: "option" }, allowedValues: [{ id: "77", value: "Commerce" }] },
    ],
  };
  const f = fakeFetch({
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes/5": () => [200, meta],
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes": () => [200, { issueTypes: [{ id: "3", name: "Task" }, { id: "5", name: "Sub-task", subtask: true }] }],
    "GET /rest/api/3/issue/ABC-1?fields=customfield_11882,customfield_200": () => [200, { fields: { customfield_11882: { accountId: "owner-1", displayName: "Ola" }, customfield_200: { id: "77", value: "Commerce" } } }],
    "POST /rest/api/3/issue": () => [201, { key: "ABC-9" }],
  });
  assert.equal(await new Jira(auth, f.fn).createSubtask("ABC-1", "web: Big thing"), "ABC-9");
  assert.deepEqual(f.calls.find((c) => c.method === "POST")!.body.fields, {
    project: { key: "ABC" },
    parent: { key: "ABC-1" },
    summary: "web: Big thing",
    issuetype: { id: "5" },
    customfield_11882: { accountId: "owner-1" },
    customfield_200: { id: "77" },
  }, "copied from the parent task");

  // A new task has no parent: a person field gets the user; anything else cannot be guessed.
  const g = fakeFetch({
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes/3": () => [200, { fields: [meta.fields[2]] }],
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes": () => [200, { issueTypes: [{ id: "3", name: "Task" }] }],
    "GET /rest/api/3/myself": () => [200, { accountId: "me-42" }],
    "POST /rest/api/3/issue": () => [201, { key: "ABC-10" }],
  });
  assert.equal(await new Jira(auth, g.fn).createTask("ABC", "Do it"), "ABC-10");
  assert.deepEqual(g.calls.find((c) => c.method === "POST")!.body.fields.customfield_11882, { accountId: "me-42" });
  const h = fakeFetch({
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes/3": () => [200, { fields: [meta.fields[3]] }],
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes": () => [200, { issueTypes: [{ id: "3", name: "Task" }] }],
  });
  await assert.rejects(new Jira(auth, h.fn).createTask("ABC", "Do it"), /Jira project ABC requires Team \(customfield_200\) on a new Task, which Superconductor cannot fill in\. Give the feature's concert a value for it in Configure \(e\.g\. "customfield_200": \{ "id": "77" \} for Commerce\)/);
});

test("a description that starts with a key names the task", async () => {
  const { leadingKey } = await import("../src/shared/jirakey.ts");
  assert.equal(leadingKey("SHOP-8259 Feature toggle for the orders API"), "SHOP-8259");
  assert.equal(leadingKey("  shop-8259: toggle"), "SHOP-8259");
  assert.equal(leadingKey("Feature toggle for SHOP-8259"), null, "only at the start");
  assert.equal(leadingKey("UTF-8 everywhere"), "UTF-8", "looks like one: creating the feature checks it with Jira");
});

test("an issue goes back in progress through a transition to an in-progress status, preferring \"In Progress\"", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/ABC-1?fields=status": () => [200, { fields: { status: { name: "Done", statusCategory: { key: "done" } } } }],
    "GET /rest/api/3/issue/ABC-1/transitions": () => [
      200,
      {
        transitions: [
          { id: "11", name: "Review", to: { name: "In Review", statusCategory: { key: "indeterminate" } } },
          { id: "21", name: "Reopen", to: { name: "In Progress", statusCategory: { key: "indeterminate" } } },
          { id: "31", name: "Close", to: { name: "Closed", statusCategory: { key: "done" } } },
        ],
      },
    ],
    "POST /rest/api/3/issue/ABC-1/transitions": () => [200, {}],
    "GET /rest/api/3/issue/ABC-2?fields=status": () => [200, { fields: { status: { name: "In Progress", statusCategory: { key: "indeterminate" } } } }],
  });
  const j = new Jira(auth, f.fn);
  assert.equal(await j.startProgress("ABC-1"), "In Progress");
  assert.deepEqual(f.calls.at(-1)!.body, { transition: { id: "21" } });
  assert.equal(await j.startProgress("ABC-2"), null, "already in progress: nothing to do");
});

test("a concert's project, labels and fields go on a new task, and count as given for required fields", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/createmeta/SHOP/issuetypes/3": () => [200, { fields: [{ fieldId: "customfield_11801", name: "Team", required: true, schema: { type: "team" } }] }],
    "GET /rest/api/3/issue/createmeta/SHOP/issuetypes": () => [200, { issueTypes: [{ id: "3", name: "Task" }] }],
    "POST /rest/api/3/issue": () => [201, { key: "SHOP-10" }],
  });
  const team = "1f560787-ae7e-43d9-8e74-5b6892b32afb";
  assert.equal(await new Jira(auth, f.fn).createTask("SHOP", "Do it", { labels: ["storefront"], fields: { customfield_11801: team, project: { key: "EVIL" } } }), "SHOP-10");
  assert.deepEqual(f.calls.find((c) => c.method === "POST")!.body.fields, {
    project: { key: "SHOP" },
    summary: "Do it",
    issuetype: { id: "3" },
    labels: ["storefront"],
    customfield_11801: team,
  });
  const made = f.calls.findIndex((c) => c.method === "POST");
  assert.ok(!f.calls.slice(0, made).some((c) => c.path.includes("/myself")), "the required Team was not filled in by guessing");
});

test("a concert's fields go on a subtask only where the sub-task type has them; its labels always do", async () => {
  const routes = (subMeta: unknown[]) =>
    fakeFetch({
      "GET /rest/api/3/issue/createmeta/SHOP/issuetypes/5": () => [200, { fields: subMeta }],
      "GET /rest/api/3/issue/createmeta/SHOP/issuetypes": () => [200, { issueTypes: [{ id: "3", name: "Task" }, { id: "5", name: "Sub-task", subtask: true }] }],
      "POST /rest/api/3/issue": () => [201, { key: "SHOP-11" }],
    });
  const extra = { labels: ["marketing-bau"], fields: { customfield_11801: "team-1" } };
  const without = routes([{ fieldId: "summary", required: true }]);
  await new Jira(auth, without.fn).createSubtask("SHOP-10", "web: Do it", extra);
  assert.deepEqual(without.calls.find((c) => c.method === "POST")!.body.fields, {
    project: { key: "SHOP" },
    parent: { key: "SHOP-10" },
    summary: "web: Do it",
    issuetype: { id: "5" },
    labels: ["marketing-bau"],
  });
  const withTeam = routes([{ fieldId: "customfield_11801", name: "Team" }]);
  await new Jira(auth, withTeam.fn).createSubtask("SHOP-10", "web: Do it", extra);
  assert.equal(withTeam.calls.find((c) => c.method === "POST")!.body.fields.customfield_11801, "team-1");
});

test("a concert's issues are picked by its filter over its JQL, and its JQL loses any ORDER BY", async () => {
  const { concertClause } = await import("../src/main/core/jira.ts");
  assert.equal(concertClause({ filterId: "10234", jql: "project = ABC" }), "filter = 10234");
  assert.equal(concertClause({ jql: "project = ABC AND labels = web ORDER BY rank" }), "(project = ABC AND labels = web)");
  assert.equal(concertClause({ filterId: " ", jql: "" }), null);
});

test("the tester clause takes a field's name or its customfield id", async () => {
  const { testerClause } = await import("../src/main/core/jira.ts");
  assert.equal(testerClause("Tester"), '"Tester" = currentUser()');
  assert.equal(testerClause('QA "lead"'), '"QA \\"lead\\"" = currentUser()');
  assert.equal(testerClause("customfield_10050"), "cf[10050] = currentUser()");
  assert.equal(testerClause("cf[10050]"), "cf[10050] = currentUser()");
  assert.equal(testerClause("  "), null);
  assert.equal(testerClause(undefined), null);
});

test("search maps status categories and gives browse URLs", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/search/jql": () => [
      200,
      {
        issues: [
          { key: "ABC-1", fields: { summary: "One", status: { name: "In Progress", statusCategory: { key: "indeterminate" } }, issuetype: { name: "Task" }, updated: "2026-11-01T10:00:00.000+0100" } },
          { key: "ABC-2", fields: { summary: "Two", status: { name: "Open", statusCategory: { key: "undefined" } }, issuetype: { name: "Bug" } } },
        ],
      },
    ],
  });
  const found = await new Jira(auth, f.fn).search("assignee = currentUser()");
  assert.deepEqual(found, [
    { key: "ABC-1", summary: "One", status: "In Progress", category: "indeterminate", type: "Task", url: "https://acme.atlassian.net/browse/ABC-1", updated: "2026-11-01T10:00:00.000+0100" },
    { key: "ABC-2", summary: "Two", status: "Open", category: "new", type: "Bug", url: "https://acme.atlassian.net/browse/ABC-2" },
  ]);
  const q = new URL(`https://x${f.calls[0].path}`).searchParams;
  assert.equal(q.get("jql"), "assignee = currentUser()");
  assert.equal(q.get("maxResults"), "100");
  assert.match(q.get("fields")!, /updated/);
});

test("an epic is known by its level in the hierarchy (else its type's name), and said so on the issue", async () => {
  assert.equal(isEpicType({ name: "Epic", hierarchyLevel: 1 }), true);
  assert.equal(isEpicType({ name: "Initiative", hierarchyLevel: 2 }), true);
  assert.equal(isEpicType({ name: "Feature", hierarchyLevel: 1 }), true, "a renamed epic level");
  assert.equal(isEpicType({ name: "Story", hierarchyLevel: 0 }), false);
  assert.equal(isEpicType({ name: "Epic" }), true, "no level given: by name");
  assert.equal(isEpicType({ name: "Task" }), false);
  const f = fakeFetch({
    "GET /rest/api/3/issue/SHOP-8006": () => [200, { key: "SHOP-8006", fields: { summary: "Shop - Product & Checkout", status: { name: "Work in progress" }, issuetype: { name: "Epic", hierarchyLevel: 1 } } }],
    "GET /rest/api/3/issue/SHOP-1": () => [200, { key: "SHOP-1", fields: { summary: "A story", status: { name: "To Do" }, issuetype: { name: "Story", hierarchyLevel: 0 } } }],
  });
  const j = new Jira(auth, f.fn);
  assert.equal((await j.issue("SHOP-8006")).epic, true);
  assert.equal((await j.issue("SHOP-1")).epic, undefined);
});

test("a story under an epic: Story (else Task), in the epic's project, with the epic as its parent", async () => {
  assert.equal(pickStoryType([{ id: "3", name: "Task", subtask: false }, { id: "1", name: "Story", subtask: false }, { id: "4", name: "Epic", subtask: false }], "X").id, "1");
  assert.equal(pickStoryType([{ id: "4", name: "Epic", subtask: false }, { id: "3", name: "Task", subtask: false }], "X").id, "3");
  assert.throws(() => pickStoryType([{ id: "4", name: "Epic", subtask: false }, { id: "5", name: "Sub-task", subtask: true }], "X"), /no story or task issue type \(only Epic\)/);
  const f = fakeFetch({
    "GET /rest/api/3/issue/createmeta/SHOP/issuetypes": () => [200, { issueTypes: [{ id: "10000", name: "Epic" }, { id: "10001", name: "Story" }, { id: "5", name: "Sub-task", subtask: true }] }],
    "POST /rest/api/3/issue": () => [201, { key: "SHOP-9001" }],
  });
  assert.equal(await new Jira(auth, f.fn).createStory("SHOP-8006", "Show loyalty points when the loyalty API times out", { labels: ["storefront"] }), "SHOP-9001");
  assert.deepEqual(f.calls.find((c) => c.method === "POST")!.body.fields, {
    project: { key: "SHOP" },
    parent: { key: "SHOP-8006" },
    summary: "Show loyalty points when the loyalty API times out",
    issuetype: { id: "10001" },
    labels: ["storefront"],
  });
});

test("a new task goes into the board's active sprint, looked up each time", async () => {
  const f = fakeFetch({
    "GET /rest/agile/1.0/board/919/sprint?state=active": () => [200, { values: [{ id: 7883, name: "NWP Commerce - Sprint 24" }] }],
    "POST /rest/agile/1.0/sprint/7883/issue": () => [200, ""],
  });
  const warning = await addToConcertSprint(new Jira(auth, f.fn), { boardId: 919, addToSprint: true }, "NWP-9059");
  assert.equal(warning, undefined);
  assert.deepEqual(f.calls.find((c) => c.method === "POST")!.body, { issues: ["NWP-9059"] });
});

test("no active sprint (or a Kanban board): the task stays, with a warning, and nothing throws", async () => {
  const none = fakeFetch({ "GET /rest/agile/1.0/board/919/sprint?state=active": () => [200, { values: [] }] });
  const w1 = await addToConcertSprint(new Jira(auth, none.fn), { boardId: 919, addToSprint: true }, "NWP-1");
  assert.match(w1!, /NWP-1 was not put in a sprint: board 919 has no active sprint/);
  assert.equal(none.calls.some((c) => c.method === "POST"), false);
  const kanban = fakeFetch({ "GET /rest/agile/1.0/board/5/sprint": () => [400, { errorMessages: ["The board does not support sprints"] }] });
  const w2 = await addToConcertSprint(new Jira(auth, kanban.fn), { boardId: 5, addToSprint: true }, "NWP-2");
  assert.match(w2!, /does not support sprints/);
});

test("without a board id or the switch, Jira is not called", async () => {
  const f = fakeFetch({});
  const j = new Jira(auth, f.fn);
  assert.equal(await addToConcertSprint(j, { addToSprint: true }, "NWP-1"), undefined);
  assert.equal(await addToConcertSprint(j, { boardId: 919 }, "NWP-1"), undefined);
  assert.equal(await addToConcertSprint(j, undefined, "NWP-1"), undefined);
  assert.equal(f.calls.length, 0);
});

test("a concert keeps its board id and sprint switch only when they make sense", () => {
  const [a, b, c] = concertsOf([
    { name: "A", boardId: 919, addToSprint: true },
    { name: "B", addToSprint: true },
    { name: "C", boardId: "x" as unknown as number },
  ]);
  assert.deepEqual([a.boardId, a.addToSprint], [919, true]);
  assert.deepEqual([b.boardId, b.addToSprint], [undefined, undefined]);
  assert.equal(c.boardId, undefined);
});

test("a new task is assigned to the user, unless the concert names an assignee or Jira refuses", async () => {
  const routes = {
    "GET /rest/api/3/issue/createmeta/ABC/issuetypes": () => [200, { issueTypes: [{ id: "1", name: "Task" }] }] as [number, unknown],
    "POST /rest/api/3/issue": () => [201, { key: "ABC-10" }] as [number, unknown],
    "GET /rest/api/3/myself": () => [200, { accountId: "me-1" }] as [number, unknown],
    "PUT /rest/api/3/issue/ABC-10/assignee": () => [200, ""] as [number, unknown],
  };
  const f = fakeFetch(routes);
  assert.equal(await new Jira(auth, f.fn).createTask("ABC", "Do it"), "ABC-10");
  assert.deepEqual(f.calls.find((c) => c.method === "PUT")!.body, { accountId: "me-1" });

  const named = fakeFetch(routes);
  await new Jira(auth, named.fn).createTask("ABC", "Do it", { fields: { assignee: { accountId: "other" } } });
  assert.equal(named.calls.some((c) => c.method === "PUT"), false);

  const refused = fakeFetch({ ...routes, "PUT /rest/api/3/issue/ABC-10/assignee": () => [403, { errorMessages: ["no"] }] });
  assert.equal(await new Jira(auth, refused.fn).createTask("ABC", "Do it"), "ABC-10");
});

test("the moves Jira offers for an issue are listed, and a picked one is made", async () => {
  const offered = [
    { id: "11", name: "Send to test", to: { name: "In Test", statusCategory: { key: "indeterminate" } } },
    { id: "21", name: "Done", to: { name: "Done", statusCategory: { key: "done" } } },
    { id: "31", name: "Reopen" },
  ];
  const f = fakeFetch({
    "GET /rest/api/3/issue/ABC-1/transitions": () => [200, { transitions: offered }],
    "POST /rest/api/3/issue/ABC-1/transitions": () => [200, {}],
    "GET /rest/api/3/issue/ABC-2/transitions": () => [200, {}],
  });
  const j = new Jira(auth, f.fn);
  assert.deepEqual(await j.transitions("ABC-1"), [
    { id: "11", name: "Send to test", status: "In Test", category: "indeterminate" },
    { id: "21", name: "Done", status: "Done", category: "done" },
    { id: "31", name: "Reopen", status: "Reopen", category: "new" },
  ]);
  assert.deepEqual(await j.transitions("ABC-2"), []);
  assert.equal(await j.transition("ABC-1", "11"), "In Test");
  assert.deepEqual(f.calls.filter((c) => c.method === "POST").map((c) => c.body), [{ transition: { id: "11" } }]);
});

test("a move Jira no longer offers is refused without a call, and Jira's own refusal says why", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/ABC-1/transitions": () => [200, { transitions: [{ id: "21", name: "Done", to: { name: "Done", statusCategory: { key: "done" } } }] }],
    "POST /rest/api/3/issue/ABC-1/transitions": () => [400, { errors: { resolution: "Resolution is required." } }],
  });
  const j = new Jira(auth, f.fn);
  await assert.rejects(j.transition("ABC-1", "11"), /no longer offers that status for ABC-1/);
  assert.equal(f.calls.some((c) => c.method === "POST"), false);
  await assert.rejects(j.transition("ABC-1", "21"), /HTTP 400 \(resolution: Resolution is required\.\)/);
});

test("closing picks a Won't Do kind of done transition before Done, and never one out of done", () => {
  const t = (id: string, name: string, to: string, cat: string) => ({ id, name, to: { name: to, statusCategory: { key: cat } } });
  const start = t("1", "Start", "In Progress", "indeterminate");
  const done = t("2", "Finish", "Done", "done");
  const wont = t("3", "Drop it", "Won't Do", "done");
  const resolved = t("4", "Resolve", "Resolved", "done");
  assert.equal(pickCloseTransition([start, done, wont])?.id, "3");
  assert.equal(pickCloseTransition([start, done, resolved])?.id, "2");
  assert.equal(pickCloseTransition([start, resolved])?.id, "4");
  assert.equal(pickCloseTransition([t("5", "Cancel", "Cancelled", "indeterminate")]), undefined);
  assert.equal(pickCloseTransition([start, t("6", "Close", "Closed", "done"), done])?.id, "6");
});

test("close moves the issue through the chosen transition and answers with the new status", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/ABC-5/transitions": () => [200, { transitions: [{ id: "11", name: "Done", to: { name: "Done", statusCategory: { key: "done" } } }, { id: "31", name: "Won't do", to: { name: "Won't Do", statusCategory: { key: "done" } } }] }],
    "POST /rest/api/3/issue/ABC-5/transitions": () => [200, {}],
  });
  assert.equal(await new Jira(auth, f.fn).close("ABC-5"), "Won't Do");
  assert.deepEqual(f.calls.find((c) => c.method === "POST")!.body, { transition: { id: "31" } });
});

test("close without a transition to a done status says so and moves nothing", async () => {
  const f = fakeFetch({
    "GET /rest/api/3/issue/ABC-6/transitions": () => [200, { transitions: [{ id: "21", name: "Start", to: { name: "In Progress", statusCategory: { key: "indeterminate" } } }] }],
    "GET /rest/api/3/issue/ABC-6?fields=status": () => [200, { fields: { status: { name: "To Do" } } }],
  });
  await assert.rejects(new Jira(auth, f.fn).close("ABC-6"), /ABC-6 \(To Do\) has no transition to a done status/);
  assert.equal(f.calls.filter((c) => c.method === "POST").length, 0);
});

test("one issue's status is read from the issue itself, as the search gives it", async () => {
  const issue = { key: "ABC-7", fields: { summary: "Gift receipts", status: { name: "In Test", statusCategory: { key: "indeterminate" } }, assignee: { displayName: "Kim" } } };
  const f = fakeFetch({ "GET /rest/api/3/issue/ABC-7?fields=summary,status,assignee,issuetype": () => [200, issue] });
  const s = await new Jira(auth, f.fn).statusNow("ABC-7");
  assert.deepEqual([s.key, s.status, s.category, s.assignee, s.summary], ["ABC-7", "In Test", "indeterminate", "Kim", "Gift receipts"]);
});
