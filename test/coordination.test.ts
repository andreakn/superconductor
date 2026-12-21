// The central chat breaking out repo chats, notes from the user, status reports, with a fake agent.
import type { Options, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { ClaudeProvider, type QueryLike } from "../src/main/core/agents/claude.ts";
import { Chats } from "../src/main/core/chats.ts";
import { Comments } from "../src/main/core/comments.ts";
import { Coordinator, kickoff } from "../src/main/core/coordination.ts";
import { readLog } from "../src/main/core/docs.ts";
import { superconductorHandlers, superconductorInstructions } from "../src/main/core/mcp.ts";
import { Sites } from "../src/main/core/sites.ts";
import { Store } from "../src/main/core/store.ts";
import type { Feature } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-coord-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** An agent that answers every message with "ok: <first line>", slowly when told "slow". */
function fakeAgent() {
  const sessions: { options: Options; prompts: string[] }[] = [];
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const fn = ({ prompt, options }: { prompt: AsyncIterable<SDKUserMessage>; options: Options }): QueryLike => {
    const s = { options, prompts: [] as string[] };
    sessions.push(s);
    async function* run(): AsyncGenerator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: `s${sessions.length}` } as SDKMessage;
      let n = 0;
      for await (const m of prompt) {
        const text = String(m.message.content);
        s.prompts.push(text);
        n++;
        if (text.includes("slow")) await gate;
        yield { type: "assistant", uuid: `${sessions.length}-${n}`, parent_tool_use_id: null, message: { content: [{ type: "text", text: `ok: ${text.split("\n")[0]}` }] } } as SDKMessage;
        yield { type: "result", subtype: "success", is_error: false, uuid: `r${sessions.length}-${n}`, duration_ms: 1, num_turns: 1, result: "" } as SDKMessage;
      }
    }
    const gen = run();
    return Object.assign(gen, { interrupt: async () => {}, setModel: async () => {}, setPermissionMode: async () => {}, applyFlagSettings: async () => {}, close: () => void gen.return(undefined) });
  };
  return { fn, sessions, release: () => release() };
}

const folder = join(tmp, "finse");
for (const r of ["web", "api"]) mkdirSync(join(folder, r), { recursive: true });
const feature: Feature = {
  id: "f1", name: "finse", title: "Checkout v2", folder, createdAt: "", archived: false, port: 41000,
  repos: [
    { name: "web", source: "/src/web", path: join(folder, "web"), branch: "superconductor/ABC-2-finse", baseRef: "origin/main", setup: "none" },
    { name: "api", source: "/src/api", path: join(folder, "api"), branch: "superconductor/ABC-3-finse", baseRef: "origin/main", setup: "none" },
  ],
};

function setup() {
  const store = new Store(join(tmp, `${Math.random()}`, "state.json"));
  store.update((s) => ({ ...s, features: [feature] }));
  const agent = fakeAgent();
  const chats = new Chats(store, join(tmp, `${Math.random()}`), { claude: new ClaudeProvider(agent.fn) }, () => {});
  const added: string[] = [];
  const coord = new Coordinator({
    store, chats, jiraOf: () => ({ task: "ABC-1", subtasks: { web: "ABC-2", api: "ABC-3" } }),
    repos: () => [{ name: "web", path: "/src/web" }, { name: "api", path: "/src/api" }, { name: "cms", path: "/src/cms" }, { name: "bff", path: "/src/bff" }],
    addRepo: async (_f, name) => (name === "bff" ? { ok: false, error: "no access" } : (added.push(name), { ok: true, value: undefined })),
    setTitle: () => ({ ok: true, value: undefined }),
    facts: async (r) => ({ uncommitted: r.name === "web" ? 2 : 0, ahead: 1, pushed: false, pr: null }),
  });
  return { store, chats, coord, agent, added };
}
const until = async (fn: () => boolean) => {
  for (let i = 0; i < 400 && !fn(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(fn(), "timed out");
};

test("a repo chat works in its worktree, reads the feature folder, and starts with a standalone kickoff", async () => {
  const { chats, coord, agent } = setup();
  const r = coord.startRepoChat("f1", "web", "Add the gift-receipt toggle to the cart.");
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.value.repo, "web");
  assert.equal(r.value.title, "web");
  await until(() => agent.sessions[0]?.prompts.length === 1);
  const s = agent.sessions[0];
  assert.equal(s.options.cwd, join(folder, "web"));
  assert.deepEqual(s.options.additionalDirectories, [folder]);
  const kickoff = s.prompts[0];
  assert.match(kickoff, /agent for the web repo in the feature "Checkout v2"/);
  assert.ok(kickoff.includes(`${folder}/briefs/web.md`), "names the repo's brief");
  assert.match(kickoff, /mcp__superconductor__ReportStatus/);
  assert.match(kickoff, /Add the gift-receipt toggle/);
  assert.match(readLog(folder).at(-1)!.text, /Started a chat for web/);

  // A second start for the same repo goes to the existing chat.
  const again = coord.startRepoChat("f1", "web", "Also the receipt PDF.");
  assert.ok(again.ok && again.value.id === r.value.id);
  await until(() => s.prompts.length === 2);
  assert.match(s.prompts[1], /^Message from the coordinator:\nAlso the receipt PDF\./);
  await until(() => !chats.state(r.value.id).running);
  assert.match(coord.repoChat("f1", "web"), /is idle[\s\S]*ok: Message from the coordinator:/);
});

test("a kickoff names only the feature files there are, and says so on a blank feature", () => {
  const blank = join(tmp, "blank");
  mkdirSync(join(blank, "web"), { recursive: true });
  const f = { ...feature, folder: blank };
  const r = { ...feature.repos[0], path: join(blank, "web") };

  const none = kickoff(f, r, "Add the toggle.", "claude", "you");
  assert.match(none, /no brief or plan yet, and no brief for web: do not go looking for them/);
  assert.match(none, /in its central chat \(mcp__superconductor__GetCentralChat\): read it/);
  assert.ok(none.includes(`write your part to ${blank}/briefs/web.md`), "tells it where to write its part");
  assert.doesNotMatch(none, /Read the feature's files first/);

  const empty = kickoff(f, r, "  ", "claude", "you");
  assert.match(empty, /No task was given yet\. Ask the user what to do in web with AskUserQuestion/);
  assert.doesNotMatch(empty, /Your task/);

  writeFileSync(join(blank, "brief.md"), "# Goal\n");
  const goalOnly = kickoff(f, r, "Add the toggle.", "copilot", "you");
  assert.doesNotMatch(goalOnly, /GetCentralChat|get_central_chat/, "with a brief, the instructions mention the central chat, not the kickoff");
  assert.ok(goalOnly.includes(`Read the feature's files first: ${blank}/brief.md (the goal).`));
  assert.match(goalOnly, /There is no brief for web yet: your part is the task below\./);
  assert.ok(!goalOnly.includes("plan.md"), "no plan, so none named");

  mkdirSync(join(blank, "briefs"), { recursive: true });
  writeFileSync(join(blank, "plan.md"), "- [ ] a\n");
  writeFileSync(join(blank, "briefs", "web.md"), "Do the web part.\n");
  const all = kickoff(f, r, "Do your part.", "claude", "you");
  assert.ok(all.includes(`${blank}/brief.md (the goal), ${blank}/plan.md, ${blank}/briefs/web.md (your part).`));
  assert.doesNotMatch(all, /no brief/i);
});

test("a repo chat catches up on the central chat: what the user said there, newest last, without tool calls", async () => {
  const { chats, coord, agent } = setup();
  assert.match(coord.centralChat("f1"), /no central chat/);
  const central = chats.create("f1", "claude");
  assert.ok(central.ok);
  chats.send(central.value.id, "Plan changed: drop the receipt PDF, do the toggle only.", "you");
  await until(() => agent.sessions[0]?.prompts.length === 1 && !chats.state(central.value.id).running);
  const text = coord.centralChat("f1");
  assert.match(text, /^The central chat \(claude, 1 message\(s\) from the user\) is idle\./);
  assert.match(text, /## You[\s\S]*Plan changed: drop the receipt PDF[\s\S]*ok: Plan changed/, "the user's word, then the reply");
  assert.doesNotMatch(text, /🔧/);
  assert.match(coord.centralChat("f1", 30), /^The central chat[\s\S]*\(the start is cut; its last 30 characters\)/);
});

test("messages to a busy repo chat are queued; a repo with no chat says so", async () => {
  const { chats, coord, agent } = setup();
  const r = coord.startRepoChat("f1", "api", "slow task");
  assert.ok(r.ok);
  await until(() => chats.state(r.value.id).running);
  const sent = coord.messageRepoChat("f1", "api", "One more thing");
  assert.ok(sent.ok && /Queued/.test(sent.value));
  agent.release();
  await until(() => agent.sessions[0].prompts.length === 2);
  const none = coord.messageRepoChat("f1", "web", "hi");
  assert.equal(none.ok, false);
});

test("notes from the user are logged and reach the chats they are for", async () => {
  const { chats, coord, agent } = setup();
  const central = chats.create("f1");
  assert.ok(central.ok);
  const web = coord.startRepoChat("f1", "web", "task");
  assert.ok(web.ok);
  await until(() => agent.sessions.length === 1 && !chats.state(web.value.id).running);

  const toApi = coord.noteFromUser("f1", "api", "Keep the v1 endpoint.");
  assert.ok(toApi.ok);
  assert.deepEqual(toApi.value, [central.value.id], "api has no chat: the central chat gets it");
  const toAll = coord.noteFromUser("f1", "all", "Demo on Friday.");
  assert.ok(toAll.ok);
  assert.deepEqual(new Set(toAll.value), new Set([central.value.id, web.value.id]));
  await until(() => agent.sessions.length === 2 && agent.sessions[1].prompts.length === 2);
  assert.deepEqual(agent.sessions[1].prompts, ["Note from the user (about api):\nKeep the v1 endpoint.", "Note from the user:\nDemo on Friday."]);
  const log = readLog(folder).slice(-2);
  assert.deepEqual(log.map((e) => [e.from, e.to]), [["you", "api"], ["you", undefined]]);
});

test("status reports come from repo chats (or name the repo), and the overview shows them", async () => {
  const { store, chats, coord } = setup();
  const web = chats.create("f1", "claude", "web");
  const central = chats.create("f1");
  assert.ok(web.ok && central.ok);
  const ctx = (id: string) => ({ coord, chat: () => store.get().chats.find((c) => c.id === id) });
  const comments = new Comments(store);
  const inWeb = superconductorHandlers(() => feature, comments, undefined, ctx(web.value.id));
  const inCentral = superconductorHandlers(() => feature, comments, undefined, ctx(central.value.id));

  assert.equal(inWeb.reportStatus({ status: "needs-input", note: "Which currency?" }), "Logged: web is needs-input.");
  assert.match(inCentral.reportStatus({ status: "working", note: "x" }), /Say which repo/);
  assert.equal(inCentral.reportStatus({ status: "working", note: "Starting.", repo: "api" }), "Logged: api is working.");
  assert.equal(inCentral.log({ text: "Contract: amount in øre." }), "Logged.");
  assert.equal(readLog(folder).at(-1)!.from, "coordinator");

  const status = await inCentral.featureStatus();
  assert.match(status, /Feature finse — Checkout v2 \[active\] · Jira ABC-1/);
  assert.match(status, /- web \(superconductor\/ABC-2-finse\): reported needs-input \([^)]*: Which currency\?\) · chat idle · 2 uncommitted, 1 commit\(s\) ahead, not pushed · no PR · Jira ABC-2/);
  assert.match(status, /- api \(superconductor\/ABC-3-finse\): reported working/);
  assert.match(status, /Recent log:[\s\S]*coordinator: Contract: amount in øre\./);
});

test("the central chat and repo chats get their own system notes", () => {
  const central = superconductorInstructions(feature, "copilot");
  assert.match(central, /central chat of the feature "Checkout v2"/);
  assert.match(central, /superconductor_start_repo_chat/);
  const repo = superconductorInstructions(feature, "claude", { id: "c", featureId: "f1", repo: "api", title: "api", model: "default", effort: "high", mode: "acceptEdits", createdAt: "" });
  assert.match(repo, /agent for the api repo/);
  assert.match(repo, /You work in .*[\\/]api, a git worktree on branch superconductor\/ABC-3-finse/);
  assert.doesNotMatch(repo, /This is the central chat/);
  assert.match(repo, /catch up with mcp__superconductor__GetCentralChat/);
});

test("the central chat is told what its repo chats are, how to read them, and that they act on their own", () => {
  const claude = superconductorInstructions(feature, "claude");
  assert.match(claude, /Each repo of the feature \(web, api\) has its own chat/);
  assert.match(claude, /ListAgents/);
  assert.match(claude, /mcp__superconductor__GetRepoChat/);
  assert.match(claude, /deferred tools: load them with ToolSearch \(query "select:mcp__superconductor__GetRepoChat,mcp__superconductor__MessageRepoChat"\)/);
  assert.match(claude, /without you asking[\s\S]*you get a message from Superconductor[\s\S]*did not make is therefore most likely its repo chat's/);
  const copilot = superconductorInstructions(feature, "copilot");
  assert.match(copilot, /superconductor_get_repo_chat/);
  assert.doesNotMatch(copilot, /ToolSearch/, "Copilot's tools are not deferred");
  assert.doesNotMatch(superconductorInstructions({ ...feature, repos: [] }, "claude"), /has its own chat/, "no repos, no repo chats");
  assert.doesNotMatch(superconductorInstructions(feature, "claude", { id: "c", featureId: "f1", repo: "api", title: "api", model: "default", effort: "high", mode: "acceptEdits", createdAt: "" }), /has its own chat/, "a repo chat is not told this");
});

test("repo proposals: shown as a card, only real repos, answered with confirm / correct / decline", async () => {
  const { chats, coord, agent, added } = setup();
  const central = chats.create("f1");
  assert.ok(central.ok);
  const unknown = coord.proposeRepos("f1", central.value.id, [{ name: "nope", reason: "x" }]);
  assert.ok(!unknown.ok && /Not repos this feature can have: nope\. The repos it can have are: web, api, cms, bff/.test(unknown.error));
  assert.equal(coord.proposeRepos("f1", central.value.id, [{ name: "web", reason: "already there" }]).ok, false);

  const r = coord.proposeRepos("f1", central.value.id, [
    { name: "cms", reason: "content model" },
    { name: "web", reason: "already in" },
    { name: "bff", reason: "API" },
  ]);
  assert.ok(r.ok && /confirm, correct or decline/.test(r.value));
  const view = chats.events(central.value.id);
  const card = view.find((e) => e.t === "proposal");
  assert.ok(card && card.t === "proposal");
  assert.deepEqual(card.repos.map((x) => x.name), ["cms", "bff"], "repos already in the feature are left out");

  // The user unticks cms and adds api (a correction), and bff fails to add.
  const answer = await coord.answerProposal("f1", central.value.id, card.id, ["api", "bff"]);
  assert.ok(answer.ok);
  assert.deepEqual(added, []); // api is already in the fixture feature, so nothing to add for it
  await until(() => agent.sessions[0]?.prompts.length === 1);
  assert.match(agent.sessions[0].prompts[0], /Not cms\.\nCould not add: bff \(no access\)\./);
  assert.equal((await coord.answerProposal("f1", central.value.id, card.id, [])).ok, false, "answered once only");

  const r2 = coord.proposeRepos("f1", central.value.id, [{ name: "cms", reason: "content" }]);
  assert.ok(r2.ok);
  const card2 = chats.events(central.value.id).filter((e) => e.t === "proposal").at(-1)!;
  await coord.answerProposal("f1", central.value.id, (card2 as { id: string }).id, ["cms"]);
  assert.deepEqual(added, ["cms"]);
  await until(() => agent.sessions[0].prompts.length === 2);
  assert.match(agent.sessions[0].prompts[1], /^I added cms to the feature\./);
});

test("answering a site ask stores the site where the user chose, tells the chat, and is answered once", async () => {
  const { store, chats, agent } = setup();
  const hallDir = join(tmp, `hall-${Math.random()}`);
  const sites = new Sites({ features: () => store.get().features, hallOf: () => "home", halls: () => ["home"], stateDir: () => hallDir });
  const coord = new Coordinator({ store, chats, jiraOf: () => ({ subtasks: {} }), sites });
  const central = chats.create("f1");
  assert.ok(central.ok);
  const id = central.value.id;
  const ask = (url: string) => {
    const r = coord.askSite("f1", id, new URL(url).origin, url);
    assert.ok(r.ok);
    return r.value;
  };
  const first = ask("https://example.com/a");
  assert.equal(ask("https://example.com/b"), first, "the open ask is reused");

  assert.ok(coord.answerSiteAsk("f1", id, first, "feature").ok);
  assert.deepEqual(JSON.parse(readFileSync(join(folder, "sites.json"), "utf8")), { sites: ["https://example.com"] });
  assert.deepEqual(sites.list("f1"), [{ site: "https://example.com", scope: "feature" }]);
  assert.equal(coord.answerSiteAsk("f1", id, first, null).ok, false, "answered once only");
  await until(() => agent.sessions[0]?.prompts.length === 1);
  assert.match(agent.sessions[0].prompts[0], /^I allowed https:\/\/example\.com for this feature.*Retry https:\/\/example\.com\/a\./);
  assert.match(readLog(folder).at(-1)!.text, /Allowed agents to open https:\/\/example\.com for this feature/);

  const second = ask("https://docs.api.dev/x");
  assert.notEqual(second, first);
  assert.ok(coord.answerSiteAsk("f1", id, second, { repo: "api" }).ok);
  assert.deepEqual(JSON.parse(readFileSync(join(hallDir, "sites.json"), "utf8")), { repos: { api: ["https://docs.api.dev"] } });
  await until(() => agent.sessions[0].prompts.length === 2);
  assert.match(agent.sessions[0].prompts[1], /for the api repo \(in every feature that has it\)/);

  const third = ask("https://nope.org/");
  assert.ok(coord.answerSiteAsk("f1", id, third, null).ok);
  assert.ok(!sites.allowedFor("f1").includes("https://nope.org"), "Don't allow stores nothing");
  await until(() => agent.sessions[0].prompts.length === 3);
  assert.match(agent.sessions[0].prompts[2], /^Not allowed: agents may not open https:\/\/nope\.org/);
  assert.equal(chats.events(id).filter((e) => e.t === "site_answer").length, 3);
  rmSync(join(folder, "sites.json"), { force: true });
});

test("AddRepo: adds a listed repo straight away, logs why, and points at its worktree", async () => {
  const { coord, added } = setup();
  const unknown = await coord.addRepo("f1", "nope");
  assert.ok(!unknown.ok && /Not repos this feature can have: nope/.test(unknown.error));
  const had = await coord.addRepo("f1", "web");
  assert.ok(had.ok && had.value.includes(join(folder, "web")), "a repo already there: where to work");
  const failed = await coord.addRepo("f1", "bff");
  assert.ok(!failed.ok && failed.error === "no access");
  const r = await coord.addRepo("f1", "cms", "content model");
  assert.ok(r.ok && /Added cms: its worktree is/.test(r.value) && /never in the main checkout/.test(r.value));
  assert.deepEqual(added, ["cms"]);
  assert.match(readFileSync(join(folder, "log.md"), "utf8"), /· agent\n\nAdded cms: content model\./);
  assert.ok(!(await coord.addRepo("nope", "cms")).ok, "unknown feature");
});

test("the central note lists the repos that can be added; an empty feature is told to propose them", () => {
  const empty = { ...feature, repos: [] };
  const note = superconductorInstructions(empty, "claude", undefined, [{ name: "web", path: "/src/web" }, { name: "cms", path: "/src/cms" }]);
  assert.match(note, /has no repos yet/);
  assert.match(note, /- web: \/src\/web\n- cms: \/src\/cms/);
  assert.match(note, /mcp__superconductor__ProposeRepos/);
  assert.match(note, /add it with mcp__superconductor__AddRepo if you are sure which one it is/);
  assert.match(note, /mcp__superconductor__SetFeatureTitle/);
  const withRepos = superconductorInstructions(feature, "claude", undefined, [{ name: "web", path: "/src/web" }, { name: "cms", path: "/src/cms" }]);
  assert.doesNotMatch(withRepos, /- web: \/src\/web/, "repos already in the feature are not offered");
  assert.match(withRepos, /- cms: \/src\/cms/);
});

test("every chat is told how PRs are written here; without instructions, nothing is said", () => {
  const f = { id: "f9", name: "finse", folder: mkdtempSync(join(tmpdir(), "superconductor-pr-")), createdAt: "", archived: false, port: 45000, repos: [] } as Feature;
  const told = superconductorInstructions(f, "copilot", undefined, [], [], "Title: <KEY> - summary.\nList the tests run.");
  assert.match(told, /open or edit a pull request[\s\S]*Title: <KEY> - summary\.\nList the tests run\./);
  assert.doesNotMatch(superconductorInstructions(f, "claude", undefined, [], [], "  "), /pull request \(its title/);
});
