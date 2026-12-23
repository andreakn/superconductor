// Manual Jira status: Superconductor moves a feature's issues along with the work, the user can take one over and give
// it back. The real client and Features, against a Jira with a workflow of its own.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { ResolvedLocalConfig } from "../src/main/core/config.ts";
import { Features } from "../src/main/core/features.ts";
import { GitHub } from "../src/main/core/github.ts";
import { Jira, writeFeatureJira } from "../src/main/core/jira.ts";
import { mayMoveFrom, pickForward } from "../src/main/core/jirafollow.ts";
import { Store } from "../src/main/core/store.ts";
import type { Feature, FeatureJira, FeatureOverview, JiraMove, RepoOverview } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-follow-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

type Category = JiraMove["category"];
const CATEGORY: Record<string, Category> = { "To Do": "new", "In Progress": "indeterminate", "In Review": "indeterminate", "In Test": "indeterminate", Blocked: "indeterminate", Done: "done", "Won't Do": "done" };
/** From each status, those Jira offers: Done only from review or test, as strict workflows have it. */
const STRICT: Record<string, string[]> = {
  "To Do": ["Won't Do", "Blocked", "In Progress"],
  "In Progress": ["To Do", "Won't Do", "In Test", "In Review"],
  "In Review": ["In Progress", "In Test", "Won't Do", "Done"],
  "In Test": ["In Progress", "In Review", "Done"],
  Blocked: ["In Progress"],
  Done: ["In Progress"],
  "Won't Do": ["To Do"],
};

/** A Jira with these issues; `moves`: every move made, as "KEY: Status". */
function fakeJira(issues: Record<string, string>, opts: { workflow?: Record<string, string[]>; type?: Record<string, unknown>; subtasks?: Record<string, string[]>; refuse?: () => string | null; onRead?: () => void } = {}) {
  const workflow = opts.workflow ?? STRICT;
  const moves: string[] = [];
  const names = Object.keys(CATEGORY);
  const status = (s: string) => ({ name: s, statusCategory: { key: CATEGORY[s] } });
  let calls = 0;
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls++;
    const [, key, tail] = /\/issue\/([A-Z]+-\d+)(\/transitions)?/.exec(new URL(url).pathname)!;
    const answer = (code: number, json: unknown) => new Response(JSON.stringify(json), { status: code });
    if (!tail) {
      return answer(200, {
        key,
        fields: { summary: key, status: status(issues[key]), issuetype: opts.type ?? { name: "Task" }, subtasks: (opts.subtasks?.[key] ?? []).map((k) => ({ key: k, fields: { summary: k, status: status(issues[k]) } })) },
      });
    }
    if (init.method === "GET") {
      opts.onRead?.();
      return answer(200, { transitions: workflow[issues[key]].map((s) => ({ id: String(names.indexOf(s)), name: s, to: status(s) })) });
    }
    const why = opts.refuse?.();
    if (why) return answer(400, { errorMessages: [why] });
    issues[key] = names[Number((JSON.parse(String(init.body)) as { transition: { id: string } }).transition.id)];
    moves.push(`${key}: ${issues[key]}`);
    return answer(200, {});
  }) as typeof fetch;
  return { jira: new Jira({ site: "https://acme.atlassian.net", email: "e", token: "t" }, fetchFn), issues, moves, calls: () => calls };
}

let n = 0;
/** Features with one live feature "f" (more with `add`), in a manual orchestra unless `line` says otherwise. */
function setup(jira: Jira | null, links: FeatureJira, repos: string[], line = "Hand") {
  const dir = join(tmp, String(n++));
  const store = new Store(join(dir, "state.json"));
  const config = {
    featuresRoot: dir, archiveRoot: dir, branchPrefix: "feature", repos: [], jira: { level: "optional" }, defaultAgent: "claude", defaultMode: "bypassPermissions",
    lines: { Hand: { jiraStatus: "manual" }, Auto: {} },
  } as ResolvedLocalConfig;
  const features = new Features(store, config, join(dir, "logs"), () => jira, new GitHub(async () => "[]"));
  const add = (id: string, l: FeatureJira, names: string[], onLine = line, more: Partial<Feature> = {}) => {
    const folder = join(dir, id);
    mkdirSync(folder, { recursive: true });
    writeFeatureJira(folder, l);
    const f = { id, name: id, folder, createdAt: "2026-12-01T00:00:00Z", archived: false, port: 45000, line: onLine, repos: names.map((name) => ({ name, branch: "b1", path: folder, source: folder, baseRef: "origin/main", setup: "done" })), ...more } as unknown as Feature;
    store.update((s) => ({ ...s, features: [...s.features, f] }));
  };
  add("f", links, repos);
  return { features, store, add, log: () => readFileSync(join(dir, "f", "log.md"), "utf8"), track: (id = "f") => features.get(id)!.jiraTrack };
}

const local = (aheadBase = 0, uncommitted = 0) => ({ uncommitted, ahead: 0, aheadBase, behindBase: 0, pushed: false });
const IDLE = { local: local(), pr: null } as Partial<RepoOverview>;
const STARTED = { local: local(1), pr: null } as Partial<RepoOverview>;
const pr = (state: string) => ({ local: local(1), pr: { number: 1, state } }) as Partial<RepoOverview>;
const MERGED = { local: local(), pr: { number: 1, state: "MERGED" } } as Partial<RepoOverview>;
const ov = (repos: Record<string, Partial<RepoOverview>>, branch = "b1"): Pick<FeatureOverview, "repos"> => ({ repos: Object.entries(repos).map(([name, r]) => ({ name, branch, ...r }) as RepoOverview) });

test("the task and the repos' subtasks move with the work: started, PR open, merged; each once per stage", async () => {
  const j = fakeJira({ "SH-1": "To Do", "SH-2": "To Do", "SH-3": "To Do" });
  const { features, log } = setup(j.jira, { task: "SH-1", subtasks: { web: "SH-2", api: "SH-3" } }, ["web", "api"]);
  assert.equal(await features.followJira("f", ov({ web: IDLE, api: IDLE })), false);
  assert.equal(j.calls(), 0, "nothing has started: Jira is not asked");

  assert.equal(await features.followJira("f", ov({ web: STARTED, api: IDLE })), true);
  assert.deepEqual(j.moves.splice(0), ["SH-2: In Progress", "SH-1: In Progress"], "api's subtask waits for api's work; Blocked and Won't Do are never picked");
  const asked = j.calls();
  assert.equal(await features.followJira("f", ov({ web: STARTED, api: IDLE })), false);
  assert.equal(j.calls(), asked, "the same stage again asks Jira nothing");

  await features.followJira("f", ov({ web: pr("DRAFT"), api: STARTED }));
  assert.deepEqual(j.moves.splice(0), ["SH-2: In Review", "SH-3: In Progress", "SH-1: In Review"]);

  await features.followJira("f", ov({ web: { local: local(), pr: { state: "MERGED" } } as Partial<RepoOverview>, api: pr("OPEN") }));
  assert.deepEqual(j.moves.splice(0), ["SH-2: Done", "SH-3: In Review"], "the task is not done before api is");
  await features.followJira("f", ov({ web: { local: local(), pr: { state: "MERGED" } } as Partial<RepoOverview>, api: { local: local(), pr: { state: "MERGED" } } as Partial<RepoOverview> }));
  assert.deepEqual(j.moves, ["SH-3: Done", "SH-1: Done"]);
  assert.match(log(), /SH-2 moved to In Review in Jira: a PR is open\./);
});

test("a stage that was missed goes through the statuses in between, and never backwards", async () => {
  const j = fakeJira({ "SH-1": "To Do" });
  const { features } = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  const merged = { local: local(), pr: { state: "MERGED" } } as Partial<RepoOverview>;
  await features.followJira("f", ov({ web: merged }));
  assert.deepEqual(j.moves.splice(0), ["SH-1: In Progress", "SH-1: In Review", "SH-1: Done"]);
  await features.followJira("f", ov({ web: STARTED }));
  await features.followJira("f", ov({ web: pr("OPEN") }));
  assert.deepEqual(j.moves, []);
});

test("an issue the user set is held: nothing moves it until it is given back, then it catches up", async () => {
  const j = fakeJira({ "SH-1": "To Do", "SH-2": "To Do" });
  const { features, track, log, add } = setup(j.jira, { task: "SH-1", subtasks: { web: "SH-2" } }, ["web"]);
  await features.followJira("f", ov({ web: STARTED }));
  j.moves.length = 0;
  const inTest = await features.jiraMoves("f", "SH-2").then((r) => (r.ok ? r.value.find((m) => m.status === "In Test")! : assert.fail(r.error)));
  assert.deepEqual(await features.setJiraStatus("f", "SH-2", inTest.id), { ok: true, value: "In Test" });
  assert.deepEqual(track()?.["SH-2"], { held: true, stage: "active", status: "In Test" });
  assert.match(log(), /SH-2 set to In Test by you/);
  j.moves.length = 0;
  await features.followJira("f", ov({ web: pr("OPEN") }));
  assert.deepEqual(j.moves.splice(0), ["SH-1: In Review"], "only the task, which is not held");
  // Another feature with the same issue leaves it too.
  add("g", { task: "SH-2", subtasks: {} }, ["web"]);
  await features.followJira("g", ov({ web: pr("OPEN") }));
  assert.deepEqual(j.moves, []);

  assert.deepEqual(await features.giveBackJira("f", "SH-2"), { ok: true, value: undefined });
  assert.deepEqual(track()?.["SH-2"], { status: "In Test" });
  await features.followJira("f", ov({ web: pr("OPEN") }));
  assert.deepEqual(j.moves, ["SH-2: In Review"]);
});

test("a pick Jira refuses holds nothing, and an automatic move under way stops at a hold", async () => {
  let why: string | null = "Resolution is required.";
  let onRead = () => {};
  const j = fakeJira({ "SH-1": "To Do" }, { refuse: () => why, onRead: () => onRead() });
  const { features, track, store } = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  const r = await features.setJiraStatus("f", "SH-1", "1");
  assert.match(r.ok ? "" : r.error, /Resolution is required/);
  assert.equal(track(), undefined);
  why = null;
  onRead = () => store.update((s) => ({ ...s, features: s.features.map((f) => ({ ...f, jiraTrack: { "SH-1": { held: true as const } } })) }));
  await features.followJira("f", ov({ web: STARTED }));
  assert.deepEqual(j.moves, []);
  assert.deepEqual(track(), { "SH-1": { held: true } });
});

test("a status someone picked in Jira stays, and is no licence to move it at the next stage", async () => {
  const j = fakeJira({ "SH-1": "To Do" });
  const { features } = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  await features.followJira("f", ov({ web: STARTED }));
  j.issues["SH-1"] = "In Test";
  j.moves.length = 0;
  await features.followJira("f", ov({ web: pr("OPEN") }));
  await features.followJira("f", ov({ web: { local: local(), pr: { state: "MERGED" } } as Partial<RepoOverview> }));
  assert.deepEqual(j.moves, []);
  assert.equal(mayMoveFrom({ status: "In Test", category: "indeterminate" }, "In Test"), true, "unless it was left there");
});

test("not followed: an automatic orchestra, an archived feature, an old overview, an epic, no connection", async () => {
  const work = ov({ web: STARTED });
  const j = fakeJira({ "SH-1": "To Do" });
  const auto = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"], "Auto");
  await auto.features.followJira("f", work);
  const hand = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  await hand.features.followJira("f", ov({ web: pr("MERGED") }, "the-last-movement"));
  hand.add("old", { task: "SH-1", subtasks: {} }, ["web"], "Hand", { archived: true });
  await hand.features.followJira("old", work);
  assert.equal(j.calls(), 0);
  const epic = fakeJira({ "SH-1": "To Do" }, { type: { name: "Epic", hierarchyLevel: 1 } });
  await setup(epic.jira, { task: "SH-1", subtasks: {} }, ["web"]).features.followJira("f", work);
  assert.deepEqual(epic.moves, []);
  const none = setup(null, { task: "SH-1", subtasks: {} }, ["web"]);
  assert.equal(await none.features.followJira("f", work), false);
  assert.equal(none.track(), undefined, "it is moved once Jira is connected");
});

test("a task is done only when its subtasks are, and no other feature still works on it", async () => {
  const merged = ov({ web: { local: local(), pr: { state: "MERGED" } } as Partial<RepoOverview> });
  const j = fakeJira({ "SH-1": "In Review", "SH-9": "To Do" }, { subtasks: { "SH-1": ["SH-9"] } });
  const a = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  await a.features.followJira("f", merged);
  assert.deepEqual(j.moves, [], "SH-9, someone else's, is not done");
  assert.equal(a.track(), undefined, "tried again later");

  const k = fakeJira({ "SH-1": "In Review" });
  const b = setup(k.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  b.add("g", { task: "SH-1", subtasks: {} }, ["web"], "Hand", { status: "active" });
  await b.features.followJira("f", merged);
  assert.deepEqual(k.moves, []);
  b.store.update((s) => ({ ...s, features: s.features.map((f) => (f.id === "g" ? { ...f, status: "done" as const } : f)) }));
  await b.features.followJira("f", merged);
  assert.deepEqual(k.moves, ["SH-1: Done"]);
});

test("a task that waited for a subtask is done as soon as the subtask is", async () => {
  const j = fakeJira({ "SH-1": "To Do", "SH-2": "To Do", "SH-3": "To Do" }, { subtasks: { "SH-1": ["SH-2", "SH-3"] } });
  const { features } = setup(j.jira, { task: "SH-1", subtasks: { web: "SH-2", api: "SH-3" } }, ["web", "api"]);
  await features.followJira("f", ov({ web: pr("OPEN"), api: IDLE }));
  await features.followJira("f", ov({ web: MERGED, api: IDLE }));
  assert.equal(j.issues["SH-1"], "In Review", "all there is so far is merged, but SH-3 is open");
  const asked = j.calls();
  await features.followJira("f", ov({ web: MERGED, api: IDLE }));
  assert.equal(j.calls(), asked, "waiting: Jira is not asked with every overview");
  for (const api of [STARTED, pr("OPEN"), MERGED]) await features.followJira("f", ov({ web: MERGED, api }));
  assert.deepEqual(j.issues, { "SH-1": "Done", "SH-2": "Done", "SH-3": "Done" });
});

test("a task that waited for a held subtask is done once that is given back, or set to done by the user", async () => {
  const start = async () => {
    const j = fakeJira({ "SH-1": "To Do", "SH-2": "To Do" }, { subtasks: { "SH-1": ["SH-2"] } });
    const { features } = setup(j.jira, { task: "SH-1", subtasks: { web: "SH-2" } }, ["web"]);
    const pick = async (status: string) => {
      const r = await features.jiraMoves("f", "SH-2");
      assert.ok(r.ok && (await features.setJiraStatus("f", "SH-2", r.value.find((m) => m.status === status)!.id)).ok);
    };
    await features.followJira("f", ov({ web: STARTED }));
    await pick("In Test");
    await features.followJira("f", ov({ web: MERGED }));
    assert.deepEqual(j.issues, { "SH-1": "In Progress", "SH-2": "In Test" });
    return { j, features, pick };
  };
  const back = await start();
  await back.features.giveBackJira("f", "SH-2");
  await back.features.followJira("f", ov({ web: MERGED }));
  assert.deepEqual(back.j.issues, { "SH-1": "Done", "SH-2": "Done" });

  const byHand = await start();
  await byHand.pick("Done");
  await byHand.features.followJira("f", ov({ web: MERGED }));
  assert.deepEqual(byHand.j.issues, { "SH-1": "Done", "SH-2": "Done" });
});

test("the last pass before archiving also tries what is left alone for a while, after a pass under way", async () => {
  // The subtask is finished in Jira itself, which nothing here hears of.
  const j = fakeJira({ "SH-1": "In Review", "SH-9": "To Do" }, { subtasks: { "SH-1": ["SH-9"] } });
  const waited = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  await waited.features.followJira("f", ov({ web: MERGED }));
  j.issues["SH-9"] = "Done";
  await waited.features.followJira("f", ov({ web: MERGED }));
  assert.equal(j.issues["SH-1"], "In Review", "left alone for now");
  await waited.features.followJira("f", ov({ web: MERGED }), true);
  assert.equal(j.issues["SH-1"], "Done");

  let why: string | null = "Estimate is required.";
  const k = fakeJira({ "SH-1": "To Do" }, { refuse: () => why });
  const refused = setup(k.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  await refused.features.followJira("f", ov({ web: STARTED }));
  why = null;
  // An ordinary pass is under way (it leaves SH-1 alone): the last one still runs, and is waited for.
  const [, last] = [refused.features.followJira("f", ov({ web: STARTED })), refused.features.followJira("f", ov({ web: STARTED }), true)];
  assert.equal(await last, true);
  assert.equal(k.issues["SH-1"], "In Progress");
});

test("every status changed from here is told of, before the window can hear of it", async () => {
  const j = fakeJira({ "SH-1": "To Do" });
  const { features, track } = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  const told: unknown[] = [];
  features.onJiraMoved = (key) => told.push([key, track()?.[key]?.status]);
  await features.followJira("f", ov({ web: STARTED }));
  const r = await features.jiraMoves("f", "SH-1");
  await features.setJiraStatus("f", "SH-1", r.ok ? r.value.find((m) => m.status === "In Test")!.id : "");
  assert.deepEqual(told, [["SH-1", undefined], ["SH-1", "In Progress"]]);
});

test("a move Jira refuses is said once in the log and left alone for a while", async () => {
  const j = fakeJira({ "SH-1": "To Do" }, { refuse: () => "Estimate is required." });
  const { features, log, track } = setup(j.jira, { task: "SH-1", subtasks: {} }, ["web"]);
  await features.followJira("f", ov({ web: STARTED }));
  const asked = j.calls();
  await features.followJira("f", ov({ web: STARTED }));
  assert.equal(j.calls(), asked);
  assert.equal(log().split("Could not move SH-1 on in Jira").length, 2);
  assert.match(log(), /Estimate is required/);
  assert.equal(track(), undefined);
});

test("without a review status an issue stays in progress; a dropped end is never picked", () => {
  const move = (status: string, category: Category): JiraMove => ({ id: status, name: status, status, category });
  const from = { status: "In Progress", category: "indeterminate" as const };
  assert.equal(pickForward([move("In Test", "indeterminate"), move("Done", "done")], from, 2), undefined);
  assert.equal(pickForward([move("Cancelled", "done"), move("Duplicate", "done")], from, 3), undefined);
  assert.equal(pickForward([move("Cancelled", "done"), move("Released", "done"), move("Closed", "done")], from, 3)?.status, "Closed");
  assert.equal(pickForward([move("Blocked", "indeterminate"), move("Under utvikling", "indeterminate")], { status: "To Do", category: "new" }, 1)?.status, "Under utvikling");
});
