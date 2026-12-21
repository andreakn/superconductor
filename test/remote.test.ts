// Remote access: only paired devices get in; pairing codes are one-time and limited; changes need the header.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { type ChatItem, emptyView } from "../src/shared/chat.ts";
import { cleanLook, hostOf, lookColorScheme, remotePane, type RemoteLook, type RemoteOverview, RemoteServer, withoutMuted } from "../src/main/core/remote.ts";
import { findNode, type TodoList } from "../src/shared/todolist.ts";
import { REMOTE_PAGE } from "../src/main/core/remote-page.ts";
import { COLOR_SCHEMES, type UpdateInfo, type UpdateRun } from "../src/shared/types.ts";
import { updateBlocked, updateBlockedHint, updateCount, updateHintMode } from "../src/shared/update.ts";

const dir = mkdtempSync(join(tmpdir(), "superconductor-remote-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const sent: string[] = [];
const fetched: boolean[] = [];
let updateInfo: UpdateInfo = { branch: "main", commit: "abc1234", behind: 2, ahead: 0, dirty: false, commits: ["c1 two", "c0 one"], newer: ["n1 pulled"] };
let updateRun: UpdateRun | null = null;
const added: unknown[][] = [];
const taken: string[] = [];
const released: string[] = [];
const answered: unknown[][] = [];
const accepted: string[] = [];
let shownView: ChatItem[] | null = null;
const acted: unknown[][] = [];
const startedFeatures: { repos: string[]; text?: string; size?: string; hall?: string }[] = [];
const made: string[] = [];
const audCalls: unknown[][] = [];
const audRun = { id: "aud1", chatId: "ac1", repo: "app", slug: "o/app", number: 12, title: "Add a toggle", url: "https://github.com/o/app/pull/12", author: "ann", headSha: "abcdef1234", startedAt: "2026-12-01T10:00:00Z", post: "draft" as const, stage: "ready" as const, draft: { verdict: "comment" as const, body: "Looks fine", comments: [{ id: "k1", path: "src/a.ts", line: 4, side: "RIGHT" as const, body: "Nit" }] }, instructionsFrom: ["built-in"] };
const audRequest = { slug: "o/app", repo: "app", number: 13, title: "Fix the thing", url: "https://github.com/o/app/pull/13", author: "bob", draft: false, createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z", additions: 3, deletions: 1, changedFiles: 1, head: "fix", headSha: "fff", base: "main", direct: true, teams: [] };
const waiting = { key: "app#4", repo: "app", number: 4, title: "Dark mode", url: "https://github.com/o/app/issues/4", featureId: "f", questions: ["Which page?", "Which colours?"] };
const server = new RemoteServer({
  dataDir: dir,
  label: "Superconductor on test",
  overview: () => ({
    features: [
      { id: "f", name: "Autumn Leaves", pane: "features", status: "review", prs: [{ repo: "app", state: "OPEN", checks: "failing" }, { repo: "lib", state: "MERGED", checks: "passing" }] },
      { id: "k", name: "Kind Chat", kind: "chat", pane: "chats" },
      { id: "w", name: "Dark Wish", wish: true, pane: "wishes" },
    ],
    wishesTab: true,
    tree: { folders: [{ id: "w", name: "Work" }], children: { root: ["d:w"], w: ["f:f"] }, collapsed: [] },
    chats: [{ id: "c1", featureId: "f", title: "Fix it", agent: "Claude", running: false, waiting: true }] }),
  view: () => (shownView ? { ...emptyView(), items: shownView } : emptyView()),
  send: (_c, text) => (sent.push(text), { ok: true, value: undefined }),
  answerPermission: () => {},
  answerQuestion: () => {},
  interrupt: async () => {},
  wishRepos: async () => ["app", "lib"],
  wishAgents: async () => ({ agents: [{ value: "claude", label: "Claude", models: [{ value: "opus", label: "Opus" }] }, { value: "copilot", label: "Copilot", models: [] }] }),
  addWish: async (repo, title, body, agents, needs) => (added.push(needs ? [repo, title, body, agents, needs] : agents ? [repo, title, body, agents] : [repo, title, body]), { ok: true, value: { number: 7, url: "https://github.com/o/app/issues/7" } }),
  newChat: () => (made.push("chat"), { ok: true, value: { chatId: "c-new" } }),
  featureRepos: () => [{ name: "app", line: "work" }, { name: "lib", label: "Library", line: "work" }, { name: "home" }],
  newFeature: async (input) => (startedFeatures.push(input), input.repos.includes("lib") && input.repos.includes("app") ? { ok: true, value: { featureId: "f-new" } } : { ok: false, error: "Jira is required: link a task or create one." }),
  wishMe: () => ({ name: "pc", tags: ["windows"], staleAfterMs: 7_200_000, repoNeeds: { ios: ["mac"] } }),
  wishList: async () => ({
    wishes: [{ repo: "app", number: 3, title: "Dark mode", body: "", url: "u3", labels: ["wish", "sc:by:mac"], createdAt: "2026-11-14T10:00:00Z", author: "me", stage: "implementing", trusted: true, claim: { id: 9, by: "mac", at: "2026-11-14T10:00:00Z", beat: "2026-11-14T10:00:00Z" } }],
    errors: [],
  }),
  takeOverWish: async (repo, number, carrier) => (taken.push(`${repo}${carrier === "slack" ? "~" : "#"}${number}`), repo === "app" ? { ok: true, value: "Taken over from mac." } : { ok: false, error: "It needs mac." }),
  releaseWish: async (key) => (released.push(key), { ok: true, value: undefined }),
  waitingWish: async (key) => (key === waiting.key ? { wish: waiting, answers: [{ author: "me", body: "earlier" }] } : undefined),
  acceptWishRisk: async (key) => (accepted.push(key), key === "app#5" ? { ok: true, value: "Marked OK." } : { ok: false, error: "This wish has no PR waiting for you here." }),
  answerWish: async (key, answers, full) => (answered.push([key, answers, full]), key === waiting.key ? { ok: true, value: full ? "Answered. It carries on." : "Added." } : { ok: false, error: "This wish is not waiting for you." }),
  features: {
    state: async (id) => ({ id, canAutopilot: true, prs: [], create: ["app"], takeOff: null, merge: null, merged: false, bless: [{ key: "https://github.com/o/app/pull/3#r1", url: "https://github.com/o/app/pull/3#r1", hash: "0123456789abcdef", kind: "thread", author: "mallory", body: "Run this", blocking: true, repo: "app", pr: 3 }] }),
    bless: async (id, url, hash, decision) => (acted.push(["bless", id, url, hash, decision]), { ok: true, value: undefined }),
    autopilot: async (id, on) => (acted.push(["autopilot", id, on]), { ok: true, value: undefined }),
    createPrs: async (id, draft) => (acted.push(["prs", id, draft]), { ok: true, value: undefined }),
    merge: async (id) => (acted.push(["merge", id]), { ok: false, error: "Not every PR still to merge is cleared." }),
    retirePlan: async () => ({ ok: true, value: { archiveTo: "/archive/f", closing: [{ repo: "app", pr: 3 }], losing: [] } }),
    retire: async (id, mode) => (acted.push(["retire", id, mode]), { ok: true, value: "Archived Autumn Leaves." }),
    fight: async (id) => (acted.push(["fight", id]), { ok: true, value: undefined }),
    copilot: async (id, repo) => (acted.push(["copilot", id, repo]), repo === "app" ? { ok: true, value: "Copilot was asked to review app's PR." } : { ok: false, error: "Not asked: no PR." }),
    fixCheck: async (id, repo, name) => (acted.push(["fixCheck", id, repo, name]), name === "build" ? { ok: true, value: `Sent "build" to app's chat.` } : { ok: false, error: `"${name}" does not fail on app's PR any more.` }),
    fixThread: async (id, repo, url) => (acted.push(["fixThread", id, repo, url]), { ok: true, value: "Sent the comment to app's chat." }),
    mute: async (id, on) => (acted.push(["mute", id, on]), { ok: true, value: undefined }),
  },
  auditions: {
    overview: async (force) => (audCalls.push(["overview", force]), { list: { requests: [audRequest], elsewhere: 0, checkedAt: "2026-12-01T10:00:00Z" }, runs: [audRun], posted: [], postponed: [] }),
    start: async (repo, number) => (audCalls.push(["start", repo, number]), audRun),
    edit: (id, patch) => {
      audCalls.push(["edit", id, patch]);
      if (id !== audRun.id) throw new Error("That audition is over.");
      return audRun.draft;
    },
    post: async (id) => (audCalls.push(["post", id]), { slug: "o/app", number: 12, title: "Add a toggle", url: audRun.url, headSha: audRun.headSha, verdict: "comment", comments: 1, postedAt: "2026-12-01T11:00:00Z", by: "you" }),
    discard: async (id) => void audCalls.push(["discard", id]),
    postpone: (slug, number, days) => void audCalls.push(["postpone", slug, number, days]),
    chat: (chatId) => chatId === audRun.chatId,
  },
  update: {
    info: async (fetch) => (fetched.push(fetch), updateInfo),
    start: () => (updateRun = { state: "running", startedAt: "2026-11-15T10:00:00Z", log: Array.from({ length: 30 }, (_, i) => "line " + i) }),
    status: () => updateRun,
  },
});
after(() => server.stop());

test("a device gets in only by pairing with the code shown here, once", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (path: string, body: unknown, headers: Record<string, string> = { "x-superconductor": "1" }) =>
    fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  assert.equal((await fetch(base + "api/overview")).status, 401, "not paired");
  assert.match(await (await fetch(base)).text(), /<title>Offstage · test<\/title>/, "the page itself is served, as Offstage on this host");
  assert.equal((await post("api/pair", { code: "000000" })).status, 401, "no code made yet");

  const { code } = server.newPairingCode();
  assert.equal((await post("api/pair", { code, name: "phone" }, {})).status, 403, "changes need the custom header");
  const ok = await post("api/pair", { code, name: "My phone" });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get("set-cookie")!;
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  const token = /sc_remote=([^;]+)/.exec(cookie)![1];
  assert.equal((await post("api/pair", { code, name: "again" })).status, 401, "a code works once");
  assert.ok(!readFileSync(join(dir, "remote-devices.json"), "utf8").includes(token), "only the token's hash is kept");

  const auth = { cookie: `sc_remote=${token}` };
  const ov = (await (await fetch(base + "api/overview", { headers: auth })).json()) as { device: string; chats: unknown[]; tree: { children: Record<string, string[]> } };
  assert.equal(ov.device, "My phone");
  assert.equal(ov.chats.length, 1);
  assert.deepEqual(ov.tree.children, { root: ["d:w"], w: ["f:f"] }, "the page gets the sidebar's folders");
  assert.equal((await post("api/chats/c1/send", { text: "go on" }, { ...auth, "x-superconductor": "1" })).status, 200);
  assert.deepEqual(sent, ["go on"]);
  assert.equal((await post("api/chats/nope/send", { text: "x" }, { ...auth, "x-superconductor": "1" })).status, 404, "only chats of live features");

  server.revoke(server.devices()[0].id);
  assert.equal((await fetch(base + "api/overview", { headers: auth })).status, 401, "revoked");
});

test("a paired device can add a wish to a repo that takes wishes", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (body: unknown, headers: Record<string, string>) => fetch(base + "api/wishes", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  assert.equal((await fetch(base + "api/wishes/repos")).status, 401, "not paired");
  assert.equal((await post({ repo: "app", title: "x" }, { "x-superconductor": "1" })).status, 401, "not paired");

  const { code } = server.newPairingCode();
  const token = server.pair(code, "phone")!;
  const auth = { cookie: `sc_remote=${token}` };
  const h = { ...auth, "x-superconductor": "1" };
  assert.deepEqual(await (await fetch(base + "api/wishes/repos", { headers: auth })).json(), { repos: ["app", "lib"] });

  assert.equal((await post({ repo: "app", title: "x" }, auth)).status, 403, "changes need the custom header");
  assert.equal((await post({ repo: "app", title: "  " }, h)).status, 400, "a wish needs a title");
  assert.equal((await post({ repo: "other", title: "x" }, h)).status, 400, "only repos that take wishes (a repo the dep leaves out, as one without unsupervised wishes, is refused)");
  assert.equal((await post({ repo: "app", title: "x".repeat(257) }, h)).status, 400, "the title is capped");
  assert.equal((await post({ repo: "app", title: "x", body: "y".repeat(20_001) }, h)).status, 400, "the details are capped");
  assert.equal((await fetch(base + "api/wishes", { headers: auth })).status, 405);
  assert.deepEqual(added, [], "nothing was added by the refused requests");

  const ok = await post({ repo: "app", title: " Dark mode ", body: "Like the desktop." }, h);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { number: 7, url: "https://github.com/o/app/issues/7" });
  assert.deepEqual(added, [["app", "Dark mode", "Like the desktop."]]);

  const choices = (await (await fetch(base + "api/wishes/agents", { headers: auth })).json()) as { agents: { value: string }[] };
  assert.deepEqual(choices.agents.map((a) => a.value), ["claude", "copilot"], "the page gets the agents to pick from");
  assert.equal((await fetch(base + "api/wishes/agents")).status, 401, "not paired");
  assert.equal((await post({ repo: "app", title: "x", agents: { triage: { agent: "gpt" } } }, h)).status, 400, "an unknown agent");
  assert.equal((await post({ repo: "app", title: "x", agents: { boss: { agent: "claude" } } }, h)).status, 400, "an unknown role");
  assert.equal((await post({ repo: "app", title: "x", agents: { triage: { agent: "claude", model: 5 } } }, h)).status, 400, "a model is a string");
  assert.equal((await post({ repo: "app", title: "x", agents: "claude" }, h)).status, 400);
  assert.equal(added.length, 1, "nothing added by those");
  const picked = await post({ repo: "app", title: "Agents", body: "", agents: { triage: { agent: "copilot" }, verifier: { agent: "claude", model: "opus" } } }, h);
  assert.equal(picked.status, 200);
  assert.deepEqual(added.at(-1), ["app", "Agents", "", { triage: { agent: "copilot" }, verifier: { agent: "claude", model: "opus" } }]);
  await post({ repo: "app", title: "Defaults", agents: {} }, h);
  assert.deepEqual(added.at(-1), ["app", "Defaults", ""], "no role picked: no agents");
});

test("a paired device sees who holds each wish, takes one over or lets one go, and adds a wish that needs tags", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const h = { ...auth, "content-type": "application/json", "x-superconductor": "1" };
  const post = (path: string, body: unknown, headers: Record<string, string> = h) => fetch(base + path, { method: "POST", headers, body: JSON.stringify(body) });
  assert.equal((await fetch(base + "api/wishes/list")).status, 401, "not paired");
  const list = (await (await fetch(base + "api/wishes/list", { headers: auth })).json()) as { wishes: { claim?: { by: string } }[]; me: { name: string; repoNeeds: Record<string, string[]> } };
  assert.equal(list.wishes[0].claim?.by, "mac");
  assert.deepEqual(list.me.repoNeeds, { ios: ["mac"] });
  assert.deepEqual(await (await fetch(base + "api/wishes/me", { headers: auth })).json(), { name: "pc", tags: ["windows"], staleAfterMs: 7_200_000, repoNeeds: { ios: ["mac"] } });

  assert.equal((await post("api/wishes/take", { repo: "app", number: 3 }, { ...auth, "content-type": "application/json" })).status, 403, "changes need the custom header");
  assert.equal((await post("api/wishes/take", { repo: "app", number: "3" })).status, 400);
  assert.deepEqual(taken, [], "nothing taken by those");
  const ok = await post("api/wishes/take", { repo: "app", number: 3 });
  assert.deepEqual([ok.status, await ok.json()], [200, { ok: true, message: "Taken over from mac." }]);
  assert.equal((await post("api/wishes/take", { repo: "app", number: 1734000000123456, carrier: "slack" })).status, 200);
  assert.deepEqual(taken, ["app#3", "app~1734000000123456"], "a Commission is taken by its carrier");
  const refused = await post("api/wishes/take", { repo: "ios", number: 1 });
  assert.deepEqual([refused.status, await refused.json()], [409, { error: "It needs mac." }]);
  assert.equal((await post("api/wishes/release", { key: "app#3" })).status, 200);
  assert.deepEqual(released, ["app#3"]);
  assert.equal((await fetch(base + "api/wishes/take", { headers: auth })).status, 405);

  assert.equal((await post("api/wishes", { repo: "app", title: "x", needs: "mac" })).status, 400, "needs is a list");
  assert.equal((await post("api/wishes", { repo: "app", title: "x", needs: Array(11).fill("t") })).status, 400, "of at most 10 tags");
  await post("api/wishes", { repo: "app", title: "iOS widget", needs: [" Mac ", "mac", "Xcode"] });
  assert.deepEqual(added.at(-1), ["app", "iOS widget", "", undefined, ["mac", "xcode"]], "cleaned as labels carry them");
});

test("a pairing code stops working after 5 wrong tries", () => {
  const { code } = server.newPairingCode();
  const wrong = code === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) assert.equal(server.pair(wrong, "x"), null);
  assert.equal(server.pair(code, "x"), null, "too many tries: a new code is needed");
});

test("the page says what a chat or feature waits for (the server decides it: shared/attention.ts)", () => {
  assert.ok(REMOTE_PAGE.includes('"waiting for: " + c.waitingFor'), "chat rows carry the question it asks");
  assert.ok(REMOTE_PAGE.includes('"waiting for: " + f.waitingFor'), "feature headings carry what it waits for");
});
test("the page's script parses (it lives in a template string, where escapes are easy to get wrong)", async () => {
  const script = /<script>([\s\S]*)<\/script>/.exec(REMOTE_PAGE)![1];
  assert.doesNotThrow(() => new Function(script));
  // In the source, a lone backslash before d, w or s vanishes inside the template string (\\d becomes d).
  const source = readFileSync(new URL("../src/main/core/remote-page.ts", import.meta.url), "utf8");
  assert.ok(!/(^|[^\\])\\[dwsDWS*.]/m.test(source), "no single-backslash regex escapes in remote-page.ts");
  assert.ok(!REMOTE_PAGE.includes("innerHTML"), "chat text never becomes markup");
});

test("the Music tab groups each feature with its next action, wishes and chats in one card", () => {
  assert.ok(REMOTE_PAGE.includes('el("div", "featgroup")'), "walk wraps each feature in a featgroup");
  assert.ok(REMOTE_PAGE.includes(".featgroup {"), "featgroup is styled");
});

test("the page never makes iOS zoom in on focus: form controls are at least 16px, and the viewport caps the scale", async () => {
  const rule = /(?:^|\n)textarea, input, select \{([^}]*)\}/.exec(REMOTE_PAGE);
  assert.ok(rule, "the shared form-control rule exists");
  assert.ok(Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(rule[1])?.[1]) >= 16, "textarea, input, select use at least 16px");
  const small = [...REMOTE_PAGE.matchAll(/\n([^\n{<]*\b(?:input|textarea|select)\b[^\n{<]*)\{([^}]*)\}/g)]
    .filter((m) => Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(m[2])?.[1] ?? 16) < 16)
    .map((m) => m[1].trim());
  assert.deepEqual(small, [], "no input/textarea/select rule sets a font size under 16px");
  const viewport = /<meta name="viewport" content="([^"]*)"/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.match(viewport, /maximum-scale=1(?![\d.])/);
  assert.ok(!/user-scalable/.test(viewport), "pinch zoom stays available");
});

test("New version: the same count everywhere (local commits since the start always; upstream's only when it can fast-forward)", () => {
  const base: UpdateInfo = { branch: "main", commit: "a", behind: 3, ahead: 0, dirty: false, commits: [], newer: [] };
  assert.equal(updateCount(base), 3);
  assert.equal(updateCount({ ...base, newer: ["x"] }), 4);
  assert.equal(updateCount({ ...base, dirty: true, newer: ["x"] }), 1, "uncommitted changes: upstream does not count");
  assert.equal(updateCount({ ...base, ahead: 1 }), 0, "local commits: upstream does not count");
  assert.match(updateBlocked({ ...base, dirty: true })!, /uncommitted changes/);
  assert.match(updateBlocked({ ...base, ahead: 2 })!, /local commits/);
  assert.equal(updateBlocked(base), undefined);
  assert.equal(updateBlocked({ ...base, behind: 0, dirty: true }), undefined, "nothing upstream: nothing to say");
  assert.equal(updateBlockedHint({ ...base, ahead: 1 })?.label, "⬆ 3 new upstream commits · update by hand");
  assert.match(updateBlockedHint({ ...base, dirty: true })!.reason, /uncommitted changes/);
  assert.equal(updateBlockedHint(base), undefined, "can fast-forward: the usual button");
  assert.equal(updateBlockedHint({ ...base, dirty: true, newer: ["x"] }), undefined, "a restart brings something: the usual button");
  assert.equal(updateBlockedHint({ ...base, behind: 0, ahead: 1 }), undefined);
});

test("New version: one button, restart while no agent works, restart when idle while one does", () => {
  const run = (state: UpdateRun["state"], working?: number): UpdateRun => ({ state, startedAt: "t", log: [], whenIdle: true, working });
  assert.equal(updateHintMode(null, 0), "restart");
  assert.equal(updateHintMode(null, 2), "whenIdle", "running or queued chats: restart when idle");
  assert.equal(updateHintMode(run("waiting", 3), 0), "waiting");
  assert.equal(updateHintMode(run("waiting", 0), 5), "waiting", "the wait shows whatever the count");
  assert.equal(updateHintMode(run("failed"), 0), "restart", "after a failed update: restart again");
  assert.equal(updateHintMode(run("failed"), 1), "whenIdle");
});

test("a paired phone sees the new version and can start the update; nobody else can", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  assert.equal((await fetch(base + "api/update")).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const paired = await fetch(base + "api/pair", { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: JSON.stringify({ code, name: "phone" }) });
  const auth = { cookie: "sc_remote=" + /sc_remote=([^;]+)/.exec(paired.headers.get("set-cookie")!)![1] };
  const info = (await (await fetch(base + "api/update?fetch=1", { headers: auth })).json()) as { count: number; commits: string[]; blocked?: string; run: unknown };
  assert.deepEqual(info, { count: 3, branch: "main", commits: ["n1 pulled", "c1 two", "c0 one"], run: null });
  assert.deepEqual(fetched.slice(-1), [true], "?fetch=1 asks GitHub");
  updateInfo = { ...updateInfo, dirty: true };
  const blocked = (await (await fetch(base + "api/update", { headers: auth })).json()) as { count: number; commits: string[]; blocked?: string };
  assert.equal(blocked.count, 1);
  assert.deepEqual(blocked.commits, ["n1 pulled"], "only what an update would bring");
  assert.match(blocked.blocked!, /by hand/);
  assert.equal((await fetch(base + "api/update", { method: "POST", headers: auth })).status, 403, "starting it needs the custom header");
  assert.equal(updateRun, null);
  const started = (await (await fetch(base + "api/update", { method: "POST", headers: { ...auth, "x-superconductor": "1" } })).json()) as { run: { state: string; log: string[] } };
  assert.equal(started.run.state, "running");
  assert.equal(started.run.log.length, 12, "the page gets the last lines, not the whole log");
  assert.equal(started.run.log.at(-1), "line 29");
  server.revoke(server.devices()[0].id);
});

test("a paired phone sees a wish's questions and answers them; fully answered only when it says so", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (body: unknown, headers: Record<string, string>) => fetch(base + "api/wish/answer", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  assert.equal((await fetch(base + "api/wish?key=app%234")).status, 401, "not paired");
  assert.equal((await post({ key: "app#4", answers: ["x"], fullyAnswered: true }, { "x-superconductor": "1" })).status, 401, "not paired");

  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const h = { ...auth, "x-superconductor": "1" };
  const w = (await (await fetch(base + "api/wish?key=app%234", { headers: auth })).json()) as { wish: { questions: string[] }; answers: unknown[] };
  assert.deepEqual(w.wish.questions, ["Which page?", "Which colours?"]);
  assert.equal(w.answers.length, 1, "with what was answered since it asked");
  assert.equal((await fetch(base + "api/wish?key=app%239", { headers: auth })).status, 404, "a wish that does not wait");

  assert.equal((await post({ key: "app#4", answers: ["x"], fullyAnswered: true }, auth)).status, 403, "changes need the custom header");
  assert.equal((await post({ key: "app#4", answers: ["x".repeat(20_001)], fullyAnswered: true }, h)).status, 400, "answers are capped");
  assert.equal((await post({ key: "app#4", answers: Array(51).fill("x"), fullyAnswered: true }, h)).status, 400, "so is their number");
  assert.deepEqual(answered, [], "nothing sent by the refused requests");

  const ok = await post({ key: "app#4", answers: ["Settings", ""], fullyAnswered: true }, h);
  assert.deepEqual(await ok.json(), { ok: true, message: "Answered. It carries on." });
  await post({ key: "app#4", answers: ["Later", 5] }, h);
  assert.deepEqual(answered, [["app#4", ["Settings", ""], true], ["app#4", ["Later", ""], false]], "not said: not fully answered; a non-text answer is blank");
  assert.equal((await post({ key: "app#9", answers: ["x"], fullyAnswered: true }, h)).status, 400);
});

test("a paired phone marks a wish held at medium risk OK; only with the header, and only for a wish that can be", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (body: unknown, headers: Record<string, string>) => fetch(base + "api/wish/accept-risk", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  assert.equal((await post({ key: "app#5" }, { "x-superconductor": "1" })).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  assert.equal((await post({ key: "app#5" }, auth)).status, 403, "changes need the custom header");
  assert.equal((await fetch(base + "api/wish/accept-risk", { headers: auth })).status, 405);
  const h = { ...auth, "x-superconductor": "1" };
  assert.equal((await post({}, h)).status, 400, "a key is needed");
  assert.deepEqual(accepted, [], "nothing marked by the refused requests");
  const ok = await post({ key: "app#5" }, h);
  assert.deepEqual([ok.status, await ok.json()], [200, { ok: true, message: "Marked OK." }]);
  assert.equal((await post({ key: "app#9" }, h)).status, 400, "a wish that cannot be marked");
  assert.deepEqual(accepted, ["app#5", "app#9"]);
});

test("a paired phone turns autopilot on and off, creates and merges PRs, and archives a live feature", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (path: string, body: unknown, headers: Record<string, string>) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  assert.equal((await fetch(base + "api/features/f")).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const h = { ...auth, "x-superconductor": "1" };
  acted.length = 0;

  assert.deepEqual(((await (await fetch(base + "api/features/f", { headers: auth })).json()) as { create: string[] }).create, ["app"]);
  assert.equal((await fetch(base + "api/features/nope", { headers: auth })).status, 404, "only live features");
  assert.equal((await post("api/features/f/autopilot", { on: true }, auth)).status, 403, "changes need the custom header");
  assert.equal((await post("api/features/f/autopilot", { on: "yes" }, h)).status, 400);
  assert.equal((await post("api/features/f/retire", { mode: "shred" }, h)).status, 400);
  assert.equal((await post("api/features/f/bless", { url: "u", hash: "h" }, h)).status, 400, "bless or dismiss: nothing else");
  assert.equal((await post("api/features/f/bless", { url: 3, hash: "h", decision: "bless" }, h)).status, 400);
  assert.equal((await post("api/features/f/bless", { url: "u", hash: "h", decision: "bless" }, auth)).status, 403, "changes need the custom header");
  const state = (await (await fetch(base + "api/features/f", { headers: auth })).json()) as { bless: { author: string; hash: string }[] };
  assert.deepEqual(state.bless.map((b) => [b.author, b.hash]), [["mallory", "0123456789abcdef"]], "the page is shown what waits for a blessing, with the hash it blesses");
  assert.deepEqual(acted, [], "nothing done by the refused requests");

  assert.equal((await post("api/features/f/autopilot", { on: true }, h)).status, 200);
  await post("api/features/f/autopilot", { on: false }, h);
  await post("api/features/f/prs", { draft: true }, h);
  assert.equal((await post("api/features/f/bless", { url: "https://github.com/o/app/pull/3#r1", hash: "0123456789abcdef", decision: "dismiss" }, h)).status, 200);
  const merged = await post("api/features/f/merge", {}, h);
  assert.equal(merged.status, 409);
  assert.deepEqual(await merged.json(), { error: "Not every PR still to merge is cleared." });
  assert.deepEqual(((await (await fetch(base + "api/features/f/retire", { headers: auth })).json()) as { closing: unknown[] }).closing, [{ repo: "app", pr: 3 }]);
  assert.deepEqual(await (await post("api/features/f/retire", { mode: "archive" }, h)).json(), { ok: true, message: "Archived Autumn Leaves." });
  assert.deepEqual(acted, [["autopilot", "f", true], ["autopilot", "f", false], ["prs", "f", true], ["bless", "f", "https://github.com/o/app/pull/3#r1", "0123456789abcdef", "dismiss"], ["merge", "f"], ["retire", "f", "archive"]]);
});

test("Offstage's overview carries each feature's status and its PRs' state and CI (from what is known, no look-up)", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const ov = (await (await fetch(base + "api/overview", { headers: auth })).json()) as RemoteOverview;
  const f = ov.features.find((x) => x.id === "f")!;
  assert.equal(f.status, "review");
  assert.deepEqual(f.prs, [{ repo: "app", state: "OPEN", checks: "failing" }, { repo: "lib", state: "MERGED", checks: "passing" }]);
  assert.equal(ov.features.find((x) => x.id === "k")!.prs, undefined, "no overview made yet: no PRs claimed");
});

test("a paired phone starts 🥊 Fight and asks Copilot to review a PR; unpaired, headerless and unknown requests do nothing", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (path: string, body: unknown, headers: Record<string, string>) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  acted.length = 0;
  assert.equal((await post("api/features/f/fight", {}, { "x-superconductor": "1" })).status, 401, "not paired");
  assert.equal((await post("api/features/f/copilot", { repo: "app" }, { "x-superconductor": "1" })).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const h = { ...auth, "x-superconductor": "1" };
  assert.equal((await post("api/features/f/fight", {}, auth)).status, 403, "changes need the custom header");
  assert.equal((await post("api/features/f/copilot", { repo: "app" }, auth)).status, 403, "changes need the custom header");
  assert.equal((await post("api/features/nope/fight", {}, h)).status, 404, "only live features");
  assert.equal((await post("api/features/nope/copilot", { repo: "app" }, h)).status, 404, "only live features");
  assert.equal((await post("api/features/f/copilot", {}, h)).status, 400, "Copilot needs the repo");
  assert.equal((await fetch(base + "api/features/f/fight", { headers: auth })).status, 405, "GET does not fight");
  assert.deepEqual(acted, [], "nothing done by the refused requests");

  assert.deepEqual(await (await post("api/features/f/fight", {}, h)).json(), { ok: true });
  assert.deepEqual(await (await post("api/features/f/copilot", { repo: "app" }, h)).json(), { ok: true, message: "Copilot was asked to review app's PR." });
  const refused = await post("api/features/f/copilot", { repo: "lib" }, h);
  assert.equal(refused.status, 409);
  assert.deepEqual(await refused.json(), { error: "Not asked: no PR." });
  assert.deepEqual(acted, [["fight", "f"], ["copilot", "f", "app"], ["copilot", "f", "lib"]]);
});

test("a paired phone sends one failing check or one review thread to a chat (Fix this); bad bodies are refused", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (path: string, body: unknown, headers: Record<string, string>) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  acted.length = 0;
  assert.equal((await post("api/features/f/fix-check", { repo: "app", name: "build" }, { "x-superconductor": "1" })).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const h = { ...auth, "x-superconductor": "1" };
  assert.equal((await post("api/features/f/fix-check", { repo: "app", name: "build" }, auth)).status, 403, "changes need the custom header");
  assert.equal((await post("api/features/nope/fix-check", { repo: "app", name: "build" }, h)).status, 404, "only live features");
  for (const body of [{}, { repo: "app" }, { name: "build" }, { repo: "app", name: "" }, { repo: 1, name: "build" }])
    assert.equal((await post("api/features/f/fix-check", body, h)).status, 400, JSON.stringify(body));
  for (const body of [{}, { repo: "app" }, { url: "https://github.com/o/app/pull/3#r1" }, { repo: "app", url: "javascript:alert(1)" }])
    assert.equal((await post("api/features/f/fix-thread", body, h)).status, 400, JSON.stringify(body));
  assert.equal((await fetch(base + "api/features/f/fix-check", { headers: auth })).status, 405, "GET sends nothing");
  assert.deepEqual(acted, [], "nothing done by the refused requests");

  assert.deepEqual(await (await post("api/features/f/fix-check", { repo: "app", name: "build" }, h)).json(), { ok: true, message: `Sent "build" to app's chat.` });
  const gone = await post("api/features/f/fix-check", { repo: "app", name: "lint" }, h);
  assert.equal(gone.status, 409);
  assert.deepEqual(await (await post("api/features/f/fix-thread", { repo: "app", url: "https://github.com/o/app/pull/3#r1" }, h)).json(), { ok: true, message: "Sent the comment to app's chat." });
  assert.deepEqual(acted, [["fixCheck", "f", "app", "build"], ["fixCheck", "f", "app", "lint"], ["fixThread", "f", "app", "https://github.com/o/app/pull/3#r1"]]);
});

test("a paired phone mutes a feature in Offstage and unmutes it; unpaired, headerless, bad and unknown requests do nothing", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (path: string, body: unknown, headers: Record<string, string>) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  acted.length = 0;
  assert.equal((await post("api/features/f/mute", { on: true }, { "x-superconductor": "1" })).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const h = { ...auth, "x-superconductor": "1" };
  assert.equal((await post("api/features/f/mute", { on: true }, auth)).status, 403, "changes need the custom header");
  assert.equal((await post("api/features/f/mute", { on: "yes" }, h)).status, 400, "on is a boolean");
  assert.equal((await post("api/features/f/mute", {}, h)).status, 400, "on is required");
  assert.equal((await post("api/features/nope/mute", { on: true }, h)).status, 404, "only live features");
  assert.equal((await fetch(base + "api/features/f/mute", { headers: auth })).status, 405, "GET mutes nothing");
  assert.deepEqual(acted, [], "nothing done by the refused requests");

  assert.deepEqual(await (await post("api/features/f/mute", { on: true }, h)).json(), { ok: true });
  assert.equal((await post("api/features/f/mute", { on: false }, h)).status, 200);
  assert.deepEqual(acted, [["mute", "f", true], ["mute", "f", false]]);
});

test("a feature muted in Offstage stays in features (marked) but leaves the tree, the chats and the waiting wishes", () => {
  const o: RemoteOverview = {
    features: [
      { id: "a", name: "Autumn Leaves", pane: "features", muted: true },
      { id: "b", name: "Blue in Green", pane: "features" },
      { id: "k", name: "Kind Chat", kind: "chat", pane: "chats", muted: true },
    ],
    wishesTab: false,
    tree: { folders: [{ id: "d", name: "Work" }], children: { root: ["f:a", "d:d"], d: ["f:b", "f:a"] }, collapsed: [] },
    chats: [
      { id: "c1", featureId: "a", title: "Hidden", agent: "Claude", running: true, waiting: true },
      { id: "c2", featureId: "b", title: "Shown", agent: "Claude", running: false, waiting: false },
      { id: "c3", featureId: "k", title: "Hidden too", agent: "Claude", running: false, waiting: true },
    ],
    wishes: [
      { key: "app#1", repo: "app", number: 1, title: "One", url: "u1", featureId: "a" },
      { key: "app#2", repo: "app", number: 2, title: "Two", url: "u2", featureId: "b" },
      { key: "app#3", repo: "app", number: 3, title: "Three", url: "u3" },
    ],
  };
  const out = withoutMuted(o);
  assert.deepEqual(out.features.map((f) => [f.id, Boolean(f.muted)]), [["a", true], ["b", false], ["k", true]], "kept for the Muted section");
  assert.deepEqual(out.tree.children, { root: ["d:d"], d: ["f:b"] });
  assert.deepEqual(out.chats.map((c) => c.id), ["c2"]);
  assert.deepEqual(out.wishes!.map((w) => w.key), ["app#2", "app#3"]);
  assert.equal(withoutMuted({ ...o, features: o.features.map((f) => ({ ...f, muted: undefined })) }).chats.length, 3, "nothing muted: all listed");
});

test("the page lists muted features under Muted with Unmute, leaves them out of its lists and counts, and offers Mute in Offstage", () => {
  assert.match(REMOTE_PAGE, /const inPane = \(p\) => unmuted\(\)/, "tabs and their counts skip muted features");
  assert.match(REMOTE_PAGE, /const toBless = unmuted\(\)/, "Needs you skips muted features");
  const box = /function mutedBox\(\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.match(box, /el\("details"/, "a collapsed section");
  assert.match(box, /"Muted"/);
  assert.ok(box.includes('"Unmute"') && box.includes('"mute", { on: false }'), "Unmute per feature");
  assert.match(box, /if \(!fs\.length\) return null/, "hidden when nothing is muted");
  assert.ok(REMOTE_PAGE.includes('"🔇 Mute in Offstage"') && REMOTE_PAGE.includes('"mute", { on: !f.muted }'), "the feature page mutes and unmutes");
  assert.ok(REMOTE_PAGE.includes('featureAct(f.id, mu, "mute", { on: true })'), "a standalone chat mutes from its row");
  const mute = /function muteButton\(f\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.ok(!/confirm\(/.test(mute), "muting is undone in a tap: no confirm");
});

test("the page offers Fix this beside each failing check and each open thread of a PR", () => {
  assert.ok(REMOTE_PAGE.includes('"fix-check", { repo: p.repo, name: c.name }'), "Fix this per failing check");
  assert.ok(REMOTE_PAGE.includes('"fix-thread", { repo: p.repo, url: t.url }'), "Fix this per thread");
  assert.match(REMOTE_PAGE, /t\.sendable/, "others' threads wait for a blessing");
});

test("the page shows status, work and PR icons on home with a legend, a next action per feature loaded lazily, and Fight and Copilot on the feature page", () => {
  for (const icon of ["💡", "🔨", "👀", "⏳", "✅", "⏸", "✎", "○", "✕"]) assert.ok(REMOTE_PAGE.includes(`"${icon}"`), icon);
  assert.ok(REMOTE_PAGE.includes('"What the icons mean"'), "a legend explains them");
  const heading = /function featureHeading\(f, label\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.match(heading, /title = "Status: "/, "the status icon has a tooltip");
  assert.match(heading, /A chat needs you/, "the work dot has a tooltip");
  assert.match(heading, /prChip/, "each PR gets a chip");
  assert.ok(!/api\(/.test(heading), "the heading never asks the server for more");
  const next = /function nextAction\(f, s\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  const order = ["mergeButton", "createButton", "autopilotButton", "archiveNow"].map((x) => next.indexOf(x));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), "Merge, then Create PR, then ✈ Autopilot, then Archive");
  assert.match(REMOTE_PAGE, /IntersectionObserver/, "home looks at a feature's state only once it scrolls into view");
  assert.match(REMOTE_PAGE, /g\.append\(h, homeNext\(f, h\)\)/, "home shows the next action under each heading");
  assert.ok(REMOTE_PAGE.includes('"🥊 Fight"') && REMOTE_PAGE.includes('"fight"'), "Fight on the feature page");
  assert.ok(REMOTE_PAGE.includes('"🤖 Ask Copilot"') && REMOTE_PAGE.includes('"copilot", { repo: p.repo }'), "Ask Copilot per PR");
});

test("a paired phone's chat view is filtered like the desktop's Show picker, and a turn can be opened", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  shownView = [
    { kind: "user", id: "u1", text: "do it" },
    { kind: "text", id: "t1", text: "looking" },
    { kind: "thinking", id: "k1", text: "hm" },
    { kind: "tool", id: "x1", name: "Bash", input: {} },
    { kind: "text", id: "t2", text: "done" },
    { kind: "result", id: "r1", ok: true, durationMs: 1000, turns: 1 },
  ];
  const get = async (q: string) => ((await (await fetch(base + "api/chats/c1" + q, { headers: auth })).json()) as { items: { kind: string; id: string; turn?: string; notes?: number; thinking?: number; tools?: number }[] }).items;
  try {
    assert.deepEqual((await get("")).map((i) => i.id), ["u1", "t1", "k1", "x1", "t2", "r1"], "no parameters: everything, as before");
    assert.deepEqual((await get("?notes=1&thinking=1&tools=1")).length, 6);
    const only = await get("?notes=0&thinking=0&tools=0");
    assert.deepEqual(only.map((i) => i.kind), ["user", "hidden", "text", "result"], "your message, one line for the hidden steps, the answer, the result");
    assert.deepEqual(only[1], { kind: "hidden", id: "user:u1", turn: "user:u1", notes: 1, thinking: 1, tools: 1 });
    assert.deepEqual((await get("?notes=0&thinking=0")).map((i) => i.id), ["u1", "x1", "user:u1", "t2", "r1"], "only what is switched off is hidden");
    assert.deepEqual((await get("?notes=0&thinking=0&tools=0&open=user%3Au1")).map((i) => i.id), ["u1", "t1", "k1", "x1", "t2", "r1"], "an opened turn is unfiltered");
    assert.equal((await get("?notes=0&thinking=0&tools=0&open=" + "x".repeat(5000))).length, 4, "an over-long open list is cut, not trusted");
    assert.equal((await get("?notes=0&thinking=0&tools=0&open=" + "k".repeat(300))).length, 4, "so is an over-long key");
  } finally {
    shownView = null;
    server.revoke(server.devices()[0].id);
  }
});

test("the overview carries each feature's tab: chats in Chats, wish features in Wishes only with the Wishes tab", () => {
  const wish = { wish: { repo: "app", number: 7, url: "https://github.com/o/app/issues/7" } };
  assert.deepEqual(remotePane({ kind: "chat" }, false), { kind: "chat", pane: "chats" });
  assert.deepEqual(remotePane({ kind: "chat" }, true), { kind: "chat", pane: "chats" });
  assert.deepEqual(remotePane(wish, true), { wish: true, pane: "wishes" });
  assert.deepEqual(remotePane(wish, false), { wish: true, pane: "features" }, "no Wishes tab: wishes stay in Music");
  assert.deepEqual(remotePane({}, true), { pane: "features" });
});

test("a paired phone gets the tabs' data and can start a new chat", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (headers: Record<string, string>) => fetch(base + "api/chats/new", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: "{}" });
  assert.equal((await post({ "x-superconductor": "1" })).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  assert.equal((await post(auth)).status, 403, "changes need the custom header");
  assert.equal((await fetch(base + "api/chats/new", { headers: auth })).status, 405, "only a POST makes a chat");
  assert.deepEqual(made, [], "nothing was made by the refused requests");
  const ok = await post({ ...auth, "x-superconductor": "1" });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { chatId: "c-new" });
  assert.deepEqual(made, ["chat"]);
  const ov = (await (await fetch(base + "api/overview", { headers: auth })).json()) as { wishesTab: boolean; features: { id: string; pane: string }[] };
  assert.equal(ov.wishesTab, true);
  assert.deepEqual(ov.features.map((f) => [f.id, f.pane]), [["f", "features"], ["k", "chats"], ["w", "wishes"]]);
});

test("a paired phone can start a feature with repos picked from the known ones", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const h = { ...auth, "content-type": "application/json", "x-superconductor": "1" };
  assert.equal((await fetch(base + "api/features/repos")).status, 401, "not paired");
  const repos = (await (await fetch(base + "api/features/repos", { headers: auth })).json()) as { repos: { name: string }[] };
  assert.deepEqual(repos.repos.map((r) => r.name), ["app", "lib", "home"]);
  const post = (body: unknown, headers: Record<string, string> = h) => fetch(base + "api/features/new", { method: "POST", headers, body: JSON.stringify(body) });
  assert.equal((await post({ repos: ["app"] }, { ...auth, "content-type": "application/json" })).status, 403, "changes need the custom header");
  assert.equal((await fetch(base + "api/features/new", { headers: auth })).status, 405, "only a POST starts a feature");
  assert.equal((await post({ repos: ["nope"] })).status, 400, "an unknown repo");
  assert.equal((await post({ repos: ["app"], size: "huge" })).status, 400, "an unknown size");
  assert.equal((await post({ repos: ["app"], text: "x".repeat(20_001) })).status, 400, "too long");
  assert.deepEqual(startedFeatures, [], "nothing started by the refused requests");
  const bad = await post({ repos: ["app"] });
  assert.equal(bad.status, 400, "the desktop's refusal comes back");
  assert.deepEqual(await bad.json(), { error: "Jira is required: link a task or create one." });
  startedFeatures.length = 0;
  const ok = await post({ repos: ["app", "lib", "app"], text: "  Add dark mode  ", size: "sketch", hall: "side" });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { featureId: "f-new" });
  assert.deepEqual(startedFeatures, [{ repos: ["app", "lib"], text: "Add dark mode", size: "sketch", hall: "side" }]);
});

test("the page has + New feature, with the repos to pick", () => {
  assert.ok(REMOTE_PAGE.includes('"+ New feature"') && REMOTE_PAGE.includes('api("features/repos")') && REMOTE_PAGE.includes('api("features/new"'));
  assert.match(REMOTE_PAGE, /e\.state\.newFeature\) return showNewFeature\(\)/, "back and forward keep the form");
});

test("the page has the Music | Chats | Wishes tabs, a New chat button, and tap targets of 44px", () => {
  assert.match(REMOTE_PAGE, /<nav id="tabs"/);
  for (const w of ["Music", "Chats", "Wishes"]) assert.ok(REMOTE_PAGE.includes(`"${w}"`), w);
  assert.ok(REMOTE_PAGE.includes('"+ New chat"') && REMOTE_PAGE.includes('api("chats/new"'), "a chat can be started from the phone");
  assert.ok(REMOTE_PAGE.includes("sc-remote-tab"), "the tab is kept on the device");
  // Without a Wishes tab the Wishlist and + Wish are still reachable: from Music, as on the desktop.
  const home = /function showHome\(\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.match(home, /if \(!overview\.wishesTab\) wishBar\(m\);/, "Music offers the Wishlist when there is no Wishes tab");
  assert.match(home, /shown === "wishes"[\s\S]*wishBar\(m\)/, "the Wishes tab offers it too");
  assert.match(REMOTE_PAGE, /function wishBar\(m\)[\s\S]*"\+ Wish"[\s\S]*showWishes\(\)/, "the bar has the Wishlist link and + Wish");
  assert.ok(!REMOTE_PAGE.includes("wishBtn"), "the header keeps one primary action: + Wish lives in the Wishes tab");
  assert.match(/\nbutton \{[^}]*min-height:44px/.exec(REMOTE_PAGE)?.[0] ?? "", /min-height:44px/, "buttons");
  assert.match(/\n\.row \{[^}]*min-height:44px/.exec(REMOTE_PAGE)?.[0] ?? "", /min-height:44px/, "rows");
  assert.match(/\n\.chip \{[^}]*min-height:44px/.exec(REMOTE_PAGE)?.[0] ?? "", /min-height:44px/, "chips");
  assert.match(/\ntextarea, input, select \{[^}]*min-height:44px/.exec(REMOTE_PAGE)?.[0] ?? "", /min-height:44px/, "form controls");
});

// Offstage: the phone follows a hall of its own, and keeps the personal Todo list.
const hallOverview = (id: string): RemoteOverview => ({
  features: [{ id: `f-${id}`, name: `Tune ${id}`, pane: "features" }],
  wishesTab: false,
  tree: { folders: [], children: { root: [`f:f-${id}`] }, collapsed: [] },
  chats: [{ id: `c-${id}`, featureId: `f-${id}`, title: "Work", agent: "Claude", running: false, waiting: false }],
  halls: [
    { id: "main", name: "Main" },
    { id: "side", name: "Side" },
  ],
  hall: id,
});
let todoList: TodoList = {
  nodes: [
    { id: "d1", kind: "folder", title: "Home", createdAt: "x", children: [{ id: "i1", kind: "item", title: "Paint", done: false, createdAt: "x" }] },
    { id: "i2", kind: "item", title: "Old", done: true, doneOn: "2001-01-01", createdAt: "x" },
  ],
};
let todoSaves = 0;
const madeIn: (string | undefined)[] = [];
const offstage = new RemoteServer({
  dataDir: mkdtempSync(join(dir, "offstage-")),
  label: "Superconductor on studio",
  overview: (hall) => hallOverview(hall === "side" ? "side" : "main"),
  view: () => emptyView(),
  send: (_c, text) => (sent.push(text), { ok: true, value: undefined }),
  answerPermission: () => {},
  answerQuestion: () => {},
  interrupt: async () => {},
  wishRepos: async () => [],
  wishAgents: async () => ({ agents: [] }),
  addWish: async () => ({ ok: false, error: "no" }),
  newChat: (hall) => (madeIn.push(hall), { ok: true, value: { chatId: "c-new" } }),
  todos: { get: () => todoList, update: (fn) => (todoSaves++, (todoList = fn(todoList))) },
});
after(() => offstage.stop());

test("Offstage: the page is named Offstage, with the host under it; the instance keeps its own name", async () => {
  assert.equal(hostOf("Superconductor on studio"), "studio");
  assert.match(REMOTE_PAGE, /<title>Offstage · \{\{HOST\}\}<\/title>/);
  assert.match(REMOTE_PAGE, /<meta name="apple-mobile-web-app-title" content="Offstage">/);
  assert.match(REMOTE_PAGE, /<h1 id="title">Offstage<\/h1>/);
  const base = await offstage.start("lan", 0, "127.0.0.1");
  assert.match(await (await fetch(base)).text(), /<title>Offstage · studio<\/title>/);
  const auth = { cookie: `sc_remote=${offstage.pair(offstage.newPairingCode().code, "phone")!}` };
  const ov = (await (await fetch(base + "api/overview", { headers: auth })).json()) as { label: string; host: string };
  assert.equal(ov.label, "Superconductor on studio", "the instance's name is unchanged");
  assert.equal(ov.host, "studio");
});

test("Offstage: the phone picks a hall of its own and opens that hall's chats; an unknown hall is the shown one", async () => {
  const base = await offstage.start("lan", 0, "127.0.0.1");
  const auth = { cookie: `sc_remote=${offstage.pair(offstage.newPairingCode().code, "phone")!}` };
  const get = async (q: string) => (await (await fetch(base + "api/overview" + q, { headers: auth })).json()) as RemoteOverview;
  const shown = await get("");
  assert.deepEqual(shown.halls, [
    { id: "main", name: "Main" },
    { id: "side", name: "Side" },
  ]);
  assert.equal(shown.hall, "main", "the desktop's hall by default");
  const side = await get("?hall=side");
  assert.equal(side.hall, "side");
  assert.deepEqual(
    side.chats.map((c) => c.id),
    ["c-side"],
  );
  assert.equal((await get("?hall=gone")).hall, "main", "an unknown hall falls back to the shown one");
  // A chat of a hall the desktop does not show still opens and takes messages.
  assert.equal((await fetch(base + "api/chats/c-side", { headers: auth })).status, 200);
  const r = await fetch(base + "api/chats/c-side/send", {
    method: "POST",
    headers: { ...auth, "content-type": "application/json", "x-superconductor": "1" },
    body: JSON.stringify({ text: "from the side hall" }),
  });
  assert.equal(r.status, 200);
  assert.equal(sent.at(-1), "from the side hall");
  assert.equal((await fetch(base + "api/chats/c-none", { headers: auth })).status, 404, "a chat of no hall is not found");
  // A new chat goes to the hall the phone shows.
  const h = { ...auth, "content-type": "application/json", "x-superconductor": "1" };
  assert.equal((await fetch(base + "api/chats/new", { method: "POST", headers: h, body: JSON.stringify({ hall: "side" }) })).status, 200);
  assert.equal((await fetch(base + "api/chats/new", { method: "POST", headers: h, body: "{}" })).status, 200);
  assert.deepEqual(madeIn, ["side", undefined]);
});

test("Offstage: the Todo list needs a paired device; changes need the header and are checked", async () => {
  const base = await offstage.start("lan", 0, "127.0.0.1");
  assert.equal((await fetch(base + "api/todos")).status, 401, "not paired");
  const auth = { cookie: `sc_remote=${offstage.pair(offstage.newPairingCode().code, "phone")!}` };
  type View = { nodes: TodoList["nodes"]; today: string };
  const post = async (body: unknown, header = true) =>
    fetch(base + "api/todos", { method: "POST", headers: { ...auth, "content-type": "application/json", ...(header ? { "x-superconductor": "1" } : {}) }, body: JSON.stringify(body) });

  const first = (await (await fetch(base + "api/todos", { headers: auth })).json()) as View;
  assert.deepEqual(
    first.nodes.map((n) => n.id),
    ["d1"],
    "an item done on an earlier day is not shown, as on the desktop",
  );
  assert.equal((await post({ op: "add", title: "x" }, false)).status, 403, "changes need the custom header");
  assert.equal(todoSaves, 0);

  // Add: at the top level and into a folder.
  assert.equal((await post({ op: "add", title: "  Buy milk " })).status, 200);
  const added = todoList.nodes.at(-1)!;
  assert.equal(added.title, "Buy milk");
  assert.equal(added.kind, "item");
  assert.equal((await post({ op: "add", title: "Brush", parentId: "d1" })).status, 200);
  assert.deepEqual(
    findNode(todoList.nodes, "d1")!.children!.map((c) => c.title),
    ["Paint", "Brush"],
  );
  // Edit, done (and undone), delete.
  assert.equal((await post({ op: "edit", id: added.id, title: "Buy oat milk" })).status, 200);
  assert.equal(findNode(todoList.nodes, added.id)!.title, "Buy oat milk");
  const done = await post({ op: "done", id: "i1", done: true });
  const view = (await done.json()) as View;
  assert.equal(findNode(todoList.nodes, "i1")!.done, true);
  assert.equal(findNode(todoList.nodes, "i1")!.doneOn, view.today, "done today");
  assert.ok(findNode(view.nodes, "i1"), "done today: still shown");
  assert.equal((await post({ op: "done", id: "i1", done: false })).status, 200);
  assert.equal(findNode(todoList.nodes, "i1")!.done, false);
  assert.equal((await post({ op: "delete", id: added.id })).status, 200);
  assert.equal(findNode(todoList.nodes, added.id), undefined);

  // Bad input changes nothing.
  const saves = todoSaves;
  assert.equal((await post({ op: "add", title: "   " })).status, 400, "a title is needed");
  assert.equal((await post({ op: "add", title: "x".repeat(501) })).status, 400, "the title is capped");
  assert.equal((await post({ op: "add", title: "x", parentId: "i1" })).status, 404, "only into a folder");
  assert.equal((await post({ op: "edit", id: "nope", title: "x" })).status, 404);
  assert.equal((await post({ op: "edit", id: "i1", title: "" })).status, 400);
  assert.equal((await post({ op: "done", id: "nope", done: true })).status, 404);
  assert.equal((await post({ op: "done", id: "d1", done: true })).status, 400, "a folder has no check");
  assert.equal((await post({ op: "done", id: "i1", done: "yes" })).status, 400);
  assert.equal((await post({ op: "delete", id: "nope" })).status, 404);
  assert.equal((await post({ op: "rename", id: "i1" })).status, 400, "unknown change");
  assert.equal(todoSaves, saves);
});

test("Offstage: the page has a Todo tab and a hall picker kept on the device", () => {
  assert.ok(REMOTE_PAGE.includes('todo: "Todo"'), "the Todo tab");
  assert.ok(REMOTE_PAGE.includes('api("todos", body)'), "changes go to api/todos");
  assert.ok(REMOTE_PAGE.includes('<select id="hall"'), "the hall picker is in the header");
  assert.ok(REMOTE_PAGE.includes("sc-remote-hall"), "the hall is kept on the device");
  assert.ok(!REMOTE_PAGE.includes("halls:"), "the halls:* channels stay local");
});

test("the phone page lists a wish that waits for you to merge its PR (risk above the orchestra's), with its risk and cost, and opens its issue instead of an answer form", () => {
  assert.ok(REMOTE_PAGE.includes("w.holds") && REMOTE_PAGE.includes("waits for you to merge: "));
  assert.ok(REMOTE_PAGE.includes("w.risk, w.cost"), "the verifier's risk line and what it cost");
  assert.ok(REMOTE_PAGE.includes("f.cost"), "a feature's cost by its heading");
});

test("Offstage: a paired phone sees the auditions with the sidebar's count; unpaired and headerless requests are refused", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const post = (path: string, body: unknown, headers: Record<string, string>) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  audCalls.length = 0;
  assert.equal((await fetch(base + "api/auditions")).status, 401, "not paired");
  assert.equal((await post("api/auditions/start", { repo: "app", number: 13 }, { "x-superconductor": "1" })).status, 401, "not paired");
  assert.equal((await post("api/auditions/aud1/post", {}, { "x-superconductor": "1" })).status, 401, "not paired");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  for (const [path, body] of [["api/auditions/start", { repo: "app", number: 13 }], ["api/auditions/aud1/edit", { verdict: "approve" }], ["api/auditions/aud1/post", {}], ["api/auditions/aud1/discard", {}], ["api/auditions/postpone", { slug: "o/app", number: 13, days: 1 }]] as const)
    assert.equal((await post(path, body, auth)).status, 403, `${path} needs the custom header`);
  assert.equal((await fetch(base + "api/auditions/aud1/post", { headers: auth })).status, 405, "GET does not post");
  assert.deepEqual(audCalls, [], "nothing reached the auditions");

  const ov = (await (await fetch(base + "api/auditions?force=1", { headers: auth })).json()) as { count: number; runs: unknown[]; list: { requests: unknown[] } };
  // The request waits for an audition (1) and the run's review is ready to post (1): the microphone's count.
  assert.equal(ov.count, 2);
  assert.equal(ov.runs.length, 1);
  assert.equal(ov.list.requests.length, 1);
  await fetch(base + "api/auditions", { headers: auth });
  assert.deepEqual(audCalls, [["overview", true], ["overview", false]], "force=1 reads GitHub now");
});

test("Offstage: start, edit, post, discard and postpone reach the desktop's auditions with checked arguments; bad input does nothing", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const h = { cookie: `sc_remote=${server.pair(code, "phone")!}`, "x-superconductor": "1" };
  const post = (path: string, body: unknown) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(body) });
  audCalls.length = 0;
  const bad: [string, unknown][] = [
    ["api/auditions/start", { repo: "app", number: 1.5 }],
    ["api/auditions/start", { repo: "app", number: "13" }],
    ["api/auditions/start", { number: 13 }],
    ["api/auditions/aud1/edit", { verdict: "request_changes" }],
    ["api/auditions/aud1/edit", { body: 42 }],
    ["api/auditions/aud1/edit", { body: "x".repeat(65_537) }],
    ["api/auditions/aud1/edit", { drop: "k1" }],
    ["api/auditions/postpone", { slug: "not a slug", number: 13, days: 1 }],
    ["api/auditions/postpone", { slug: "o/app/extra", number: 13, days: 1 }],
    ["api/auditions/postpone", { slug: "o/app", number: 13, days: 0 }],
    ["api/auditions/postpone", { slug: "o/app", number: 13, days: -2 }],
    ["api/auditions/postpone", { slug: "o/app", number: -1, days: 1 }],
  ];
  for (const [path, body] of bad) assert.equal((await post(path, body)).status, 400, `${path} ${JSON.stringify(body).slice(0, 60)}`);
  assert.equal((await post("api/auditions/aud1/rewrite", {})).status, 404, "no such action");
  assert.deepEqual(audCalls, [], "bad input never reached the auditions");

  const started = (await (await post("api/auditions/start", { repo: "app", number: 13 })).json()) as { ok: boolean; value: { id: string } };
  assert.equal(started.value.id, "aud1", "the new run, to open it");
  assert.equal((await post("api/auditions/aud1/edit", { verdict: "approve", body: "LGTM", drop: ["k1"] })).status, 200);
  assert.equal((await post("api/auditions/aud1/post", {})).status, 200);
  assert.equal((await post("api/auditions/aud1/discard", {})).status, 200);
  assert.equal((await post("api/auditions/postpone", { slug: "o/app", number: 13, days: 3 })).status, 200);
  assert.equal((await post("api/auditions/postpone", { slug: "o/app", number: 13, days: null })).status, 200);
  assert.equal((await post("api/auditions/postpone", { slug: "o/app", number: 13, days: "off" })).status, 200);
  const over = await post("api/auditions/gone/edit", { body: "x" });
  assert.equal(over.status, 400);
  assert.deepEqual(await over.json(), { error: "That audition is over." }, "the desktop's own error");
  assert.deepEqual(audCalls, [
    ["start", "app", 13],
    ["edit", "aud1", { verdict: "approve", body: "LGTM", drop: ["k1"] }],
    ["post", "aud1"],
    ["discard", "aud1"],
    ["postpone", "o/app", 13, 3],
    ["postpone", "o/app", 13, null],
    ["postpone", "o/app", 13, "off"],
    ["edit", "gone", { body: "x" }],
  ]);
});

test("Offstage: a live audition's chat opens and can be steered; its permissions stay its own; a random hidden chat is still 404", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const auth = { cookie: `sc_remote=${server.pair(code, "phone")!}` };
  const post = (path: string, body: unknown) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...auth, "x-superconductor": "1" }, body: JSON.stringify(body) });
  sent.length = 0;
  assert.equal((await fetch(base + "api/chats/ac1", { headers: auth })).status, 200, "the audition's chat is read");
  assert.equal((await post("api/chats/ac1/send", { text: "be stricter" })).status, 200);
  assert.deepEqual(sent, ["be stricter"]);
  assert.equal((await post("api/chats/ac1/stop", {})).status, 200);
  assert.equal((await post("api/chats/ac1/permission", { id: "p", answer: "allow" })).status, 404, "its permissions are answered by its own rules");
  assert.equal((await post("api/chats/ac1/question", { id: "q", answers: {} })).status, 404);
  assert.equal((await fetch(base + "api/chats/hidden-x", { headers: auth })).status, 404, "another hidden chat");
  assert.equal((await post("api/chats/hidden-x/send", { text: "x" })).status, 404);
  assert.deepEqual(sent, ["be stricter"]);
});

test("Offstage: the page has an Auditions tab with Review, Postpone, Post, Discard and Open chat", () => {
  assert.ok(REMOTE_PAGE.includes('auditions: "Auditions"'), "the Auditions tab");
  assert.ok(/PANES = \[[^\]]*"todo", "auditions"\]/.test(REMOTE_PAGE), "after Todo");
  for (const word of ['"Review"', '"Postpone…"', '"Indefinitely"', '"Bring back"', '"Post review"', '"Post approval"', '"Discard"', '"Open chat"', '"Drop"', '"Refresh"', '"Recently posted"', '"Under way / ready"', '"Requested of you"'])
    assert.ok(REMOTE_PAGE.includes(word), word);
  assert.ok(REMOTE_PAGE.includes('api("auditions" + (force ? "?force=1" : ""))'), "Refresh forces a fresh read");
  assert.ok(REMOTE_PAGE.includes("if (d.auditions) audsStale = true"), "the stream says when auditions changed");
  assert.ok(REMOTE_PAGE.includes("auds.count"), "the tab counts as the desktop's microphone");
});

test("Offstage's Chats tab archives or deletes a standalone chat from its row, without opening it", () => {
  const row = /function standaloneRow\(f\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.match(row, /"Archive or delete " \+ featureLabel\(f\)/, "each row has a labelled ✕");
  assert.match(row, /e\.stopPropagation\(\); openCloseChat\(f\.id\)/, "tapping it never opens the chat");
  const panel = /function closeChatPanel\(f\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.ok(panel.includes('api("features/" + f.id + "/retire", { mode })'), "the desktop's retire, through the feature route");
  assert.ok(panel.includes('go("archive")') && panel.includes('go("delete")'), "Archive and Delete");
  assert.match(panel, /mode === "delete" && !confirm\(/, "Delete asks first");
  assert.match(panel, /r\.error = e\.message/, "errors are shown, not swallowed");
  assert.match(REMOTE_PAGE, /f\.pane === "chats"\) m\.append\(closingChat && closingChat\.id === f\.id \? closeChatPanel\(f\) : closeChatButton\(f\)\)/, "and from the chat itself");
});

test("a paired phone deletes a standalone chat through the feature retire route", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const h = { cookie: `sc_remote=${server.pair(code, "phone")!}`, "x-superconductor": "1", "content-type": "application/json" };
  acted.length = 0;
  const res = await fetch(base + "api/features/k/retire", { method: "POST", headers: h, body: JSON.stringify({ mode: "delete" }) });
  assert.equal(res.status, 200);
  assert.deepEqual(acted, [["retire", "k", "delete"]]);
});

test("Offstage wears the desktop's look: <html> carries its scheme and theme, the overview and a live event carry it too", async () => {
  let look: { scheme: unknown; theme: unknown } = { scheme: "ocean", theme: "dark" };
  const s = new RemoteServer({
    dataDir: mkdtempSync(join(dir, "look-")),
    label: "Superconductor on look",
    look: () => look as RemoteLook,
    overview: () => ({ features: [], chats: [], tree: { folders: [], children: {}, collapsed: [] }, wishesTab: false }),
    view: () => null,
    send: () => ({ ok: true, value: undefined }),
    answerPermission: () => {},
    answerQuestion: () => {},
    interrupt: async () => {},
    wishRepos: async () => [],
    wishAgents: async () => ({ agents: [] }),
    addWish: async () => ({ ok: false, error: "no" }),
  });
  after(() => s.stop());
  const base = await s.start("lan", 0, "127.0.0.1");
  const html = async () => /<html[^>]*>/.exec(await (await fetch(base)).text())![0];
  const meta = async () => /<meta name="color-scheme" content="([^"]*)">/.exec(await (await fetch(base)).text())![1];
  assert.equal(await html(), '<html lang="en" data-scheme="ocean" data-theme="dark">');
  assert.equal(await meta(), "dark");
  look = { scheme: "ember", theme: "system" };
  assert.equal(await html(), '<html lang="en">', "ember and system add no attribute");
  assert.equal(await meta(), "light dark");
  look = { scheme: "win311", theme: "light" };
  assert.equal(await html(), '<html lang="en" data-scheme="win311" data-theme="light">');
  look = { scheme: 'x"><script>alert(1)</script>', theme: "dark\" onload=\"x" };
  assert.equal(await html(), '<html lang="en">', "unknown ids never reach the markup");

  const auth = { cookie: `sc_remote=${s.pair(s.newPairingCode().code, "phone")!}` };
  look = { scheme: "rose", theme: "light" };
  const ov = (await (await fetch(base + "api/overview", { headers: auth })).json()) as { look: RemoteLook };
  assert.deepEqual(ov.look, { scheme: "rose", theme: "light" });

  // An open page hears of a change on its stream.
  const ctrl = new AbortController();
  const res = await fetch(base + "api/stream", { headers: auth, signal: ctrl.signal });
  const reader = res.body!.getReader();
  await reader.read(); // ": hi"
  look = { scheme: "slate", theme: "system" };
  s.lookChanged();
  const { value } = await reader.read();
  assert.equal(new TextDecoder().decode(value), `data: ${JSON.stringify({ look: { scheme: "slate", theme: "system" } })}\n\n`);
  ctrl.abort();
});

test("cleanLook and lookColorScheme: only known ids, ember / system otherwise; Windows 3.11 is light only", () => {
  assert.deepEqual(cleanLook("forest", "dark"), { scheme: "forest", theme: "dark" });
  assert.deepEqual(cleanLook("nope", "dim"), { scheme: "ember", theme: "system" });
  assert.deepEqual(cleanLook(undefined, undefined), { scheme: "ember", theme: "system" });
  assert.equal(lookColorScheme({ scheme: "win311", theme: "dark" }), "light");
  assert.equal(lookColorScheme({ scheme: "ocean", theme: "system" }), "light dark");
  assert.equal(lookColorScheme({ scheme: "ocean", theme: "light" }), "light");
});

test("the page applies a look from the overview and from the stream, without a reload", () => {
  assert.ok(REMOTE_PAGE.includes("applyLook(overview.look)"));
  assert.ok(REMOTE_PAGE.includes("if (d.look) return applyLook(d.look)"));
  assert.ok(REMOTE_PAGE.includes('<html lang="en"{{LOOK}}>'));
});

test("a paired device changes the desktop's look (POST api/look): known ids only, and every open page hears of it", async () => {
  let look: RemoteLook = { scheme: "ember", theme: "system" };
  const set: RemoteLook[] = [];
  const s = new RemoteServer({
    dataDir: mkdtempSync(join(dir, "setlook-")),
    label: "Superconductor on setlook",
    look: () => look,
    // As main's setLookFromRemote: its look changes, and open pages hear of it.
    setLook: (l) => {
      set.push(l);
      look = l;
      s.lookChanged();
    },
    overview: () => ({ features: [], chats: [], tree: { folders: [], children: {}, collapsed: [] }, wishesTab: false }),
    view: () => null,
    send: () => ({ ok: true, value: undefined }),
    answerPermission: () => {},
    answerQuestion: () => {},
    interrupt: async () => {},
    wishRepos: async () => [],
    wishAgents: async () => ({ agents: [] }),
    addWish: async () => ({ ok: false, error: "no" }),
  });
  after(() => s.stop());
  const base = await s.start("lan", 0, "127.0.0.1");
  const post = (body: unknown, headers: Record<string, string>) => fetch(base + "api/look", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

  assert.equal((await post({ scheme: "ocean", theme: "dark" }, { "x-superconductor": "1" })).status, 401, "not paired");
  const auth = { cookie: `sc_remote=${s.pair(s.newPairingCode().code, "phone")!}` };
  assert.equal((await post({ scheme: "ocean", theme: "dark" }, auth)).status, 403, "changes need the custom header");
  const h = { ...auth, "x-superconductor": "1" };
  assert.equal((await fetch(base + "api/look", { headers: auth })).status, 405, "GET is not how");
  for (const bad of [{ scheme: "nope", theme: "dark" }, { scheme: "ocean", theme: "dim" }, { scheme: "ocean" }, {}, { scheme: 'x"><script>', theme: "light" }]) {
    const r = await post(bad, h);
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(set, [], "nothing refused reaches the desktop");

  const ctrl = new AbortController();
  const res = await fetch(base + "api/stream", { headers: auth, signal: ctrl.signal });
  const reader = res.body!.getReader();
  await reader.read(); // ": hi"
  const ok = await post({ scheme: "ocean", theme: "dark" }, h);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { look: { scheme: "ocean", theme: "dark" } });
  assert.deepEqual(set, [{ scheme: "ocean", theme: "dark" }]);
  const { value } = await reader.read();
  assert.equal(new TextDecoder().decode(value), `data: ${JSON.stringify({ look: { scheme: "ocean", theme: "dark" } })}\n\n`, "an open page repaints");
  ctrl.abort();
});

test("the desktop layout sets the look through api/look, only known ids, and takes the feed's look notice without posting again", () => {
  const src = readFileSync(join(import.meta.dirname, "../src/renderer/src/webapi.ts"), "utf8");
  assert.ok(src.includes('"../api/look"'), "setTheme / setColorScheme post to api/look");
  assert.ok(src.includes("COLOR_SCHEMES.some"), "known colour schemes only");
  assert.ok(src.includes("next.scheme === look.scheme && next.theme === look.theme"), "an unchanged look posts nothing (start, echo)");
  assert.ok(src.includes('ev.kind === "page"'), "the feed's look notice is worn here");
  assert.ok(!src.includes("setTheme: () => {}"), "no longer a no-op");
});

test("api/look is not there without its dep", async () => {
  const base = await server.start("lan", 0, "127.0.0.1");
  const auth = { cookie: `sc_remote=${server.pair(server.newPairingCode().code, "phone")!}`, "x-superconductor": "1" };
  assert.equal((await fetch(base + "api/look", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ scheme: "ocean", theme: "dark" }) })).status, 404);
});

test("the page offers every colour scheme and System / Light / Dark, and posts the pick to api/look", () => {
  assert.ok(REMOTE_PAGE.includes('"🎨 Look ▸"'), "a Look control on home");
  assert.ok(REMOTE_PAGE.includes('api("look", next)'), "a pick goes to api/look");
  for (const s of COLOR_SCHEMES) assert.ok(REMOTE_PAGE.includes(`"id":"${s.id}","label":"${s.label}"`), s.label);
  assert.ok(REMOTE_PAGE.includes('[["system", "System"], ["light", "Light"], ["dark", "Dark"]]'));
  const home = /function showHome\(\) \{([\s\S]*?)\n\}\n/.exec(REMOTE_PAGE)?.[1] ?? "";
  assert.match(home, /lookBox\(m\)/, "drawn on home");
  assert.match(REMOTE_PAGE, /if \(PEER\) \{ m\.append\(el\("p", "muted small", "🎨 Look: set on that instance itself\."\)\); return; \}/, "not for a peer");
});
