import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Comments } from "../src/main/core/comments.ts";
import { noAlignment } from "../src/main/core/features.ts";
import { copilotResult, HAND_OVER_TEXT, mcpContent, type PageBrowser, type ProgramRunner, superconductorCopilotTools, superconductorHandlers, superconductorInstructions, toolNamesFor } from "../src/main/core/mcp.ts";
import { guardWebview, knownPageUrl, previewUrlOf } from "../src/shared/pageurls.ts";
import { Coordinator } from "../src/main/core/coordination.ts";
import { Chats } from "../src/main/core/chats.ts";
import { Store } from "../src/main/core/store.ts";
import { commentsMessage } from "../src/shared/diff.ts";
import type { Feature, RunOverview, RunScript } from "../src/shared/types.ts";

const repo = mkdtempSync(join(tmpdir(), "superconductor-mcp-"));
after(() => rmSync(repo, { recursive: true, force: true }));
const sh = (...a: string[]) => execFileSync("git", a, { cwd: repo, stdio: "pipe" });
sh("init", "-q", "-b", "main");
sh("-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "--allow-empty", "-m", "base");
writeFileSync(join(repo, "a.txt"), "hello\n");

const feature: Feature = {
  id: "w1", name: "finse", folder: repo, createdAt: "", archived: false, port: 41000,
  repos: [{ name: "app", source: repo, path: repo, branch: "main", baseRef: "main", setup: "none" }],
};
const store = new Store(join(repo, ".data", "state.json"));
const comments = new Comments(store);
const h = superconductorHandlers(() => feature, comments);

test("GetWorkspaceDiff lists and shows the workspace's changes", async () => {
  assert.match(await h.getWorkspaceDiff({ stat: true }), /app \(main vs main\):\n\s+untracked\s+\+1 -0\s+a\.txt/);
  assert.match(await h.getWorkspaceDiff({}), /\+hello/);
  assert.match(await h.getWorkspaceDiff({ path: "nope.txt" }), /No changes to nope\.txt/);
  assert.match(await h.getWorkspaceDiff({ repo: "web" }), /No repo "web"/);
});

test("Claude's comments land in the store; Claude reads only the user's", () => {
  h.diffComment({ comments: [{ file: "a.txt", line: 1, body: "Greeting could be friendlier" }] });
  assert.equal(comments.list("w1")[0].author, "claude");
  assert.equal(h.getDiffComments({}), "The user has left no comments.");
  comments.add({ featureId: "w1", repo: "app", file: "a.txt", line: 1, side: "new", lineText: "hello", body: "Say hi", author: "user" });
  assert.match(h.getDiffComments({}), /"body": "Say hi"/);
  assert.equal(comments.unsent("w1").length, 1);
});

test("unsent comments become one message for Claude", () => {
  const msg = commentsMessage(comments.unsent("w1"));
  assert.match(msg, /a review comment/);
  assert.match(msg, /\*\*app\/a\.txt:1\*\*\n```\nhello\n```\nSay hi/);
  comments.markSent(comments.unsent("w1").map((c) => c.id));
  assert.equal(comments.unsent("w1").length, 0);
});

test("SetComponents: the repo chat's repo (or the only one) by default; an empty list means all", () => {
  const calls: [string, string, string[] | null][] = [];
  const withSet = superconductorHandlers(() => feature, comments, undefined, { setComponents: (f, r, c) => (calls.push([f, r, c]), { ok: true, value: undefined }) });
  assert.match(withSet.setComponents({ components: ["orders", " ", "orders"] }), /app: this feature touches orders\./);
  assert.match(withSet.setComponents({ components: [] }), /all its components count again/);
  assert.match(withSet.setComponents({ repo: "nope", components: ["x"] }), /No repo "nope"/);
  assert.deepEqual(calls, [["w1", "app", ["orders"]], ["w1", "app", null]]);
  assert.match(h.setComponents({ components: ["x"] }), /cannot be set from here/);
});

test("LinkJira: links the repo chat's repo (or the only one); a bad key or repo is said, not linked", async () => {
  const calls: [string, string, string | null][] = [];
  const withLink = superconductorHandlers(() => feature, comments, undefined, {
    linkJira: async (f, r, k) => (calls.push([f, r, k]), /^[A-Z]+-\d+$/.test(k ?? "") ? { ok: true, value: { ...noAlignment(), renamed: [{ repo: r, from: "b", to: `b/${k}` }] } } : { ok: false, error: `"${k}" is not a Jira key.` }),
  });
  assert.match(await withLink.linkJira({ key: "SHOP-8303" }), /app is now linked to SHOP-8303.*renamed to b\/SHOP-8303/);
  assert.match(await withLink.linkJira({ key: "soon" }), /is not a Jira key/);
  assert.match(await withLink.linkJira({ key: "SHOP-1", repo: "nope" }), /No repo "nope"/);
  assert.deepEqual(calls, [
    ["w1", "app", "SHOP-8303"],
    ["w1", "app", "soon"],
  ]);
  assert.match(await h.linkJira({ key: "SHOP-1" }), /cannot be set from here/);
});

test("linked features: the agents are told where they are and how to read their chats", async () => {
  const { linkedText } = await import("../src/main/core/mcp.ts");
  assert.equal(linkedText([], "LinkedFeatureChats"), "");
  const text = linkedText(
    [
      { name: "autumn-leaves", title: "Gift receipts v1", folder: "/f/autumn-leaves", archived: false },
      { name: "blue-moon", folder: "/archive/2026-11-01_blue-moon", archived: true },
    ],
    "LinkedFeatureChats",
  );
  assert.match(text, /autumn-leaves \(Gift receipts v1\), still live: \/f\/autumn-leaves\. Read its brief\.md, plan\.md, log\.md, briefs\/ and artifacts\/; LinkedFeatureChats gives its chats\./);
  assert.match(text, /blue-moon, archived: \/archive\/2026-11-01_blue-moon\. .*and its chats in chats\/\*\.md/);
  const withLinks = superconductorHandlers(() => feature, comments, undefined, { linkedChats: (_f, name) => (name === "autumn-leaves" ? "## Chat\nhello" : `${name} is not linked`) });
  assert.equal(withLinks.linkedFeatureChats({ feature: "autumn-leaves" }), "## Chat\nhello");
  assert.match(withLinks.linkedFeatureChats({ feature: "x" }), /not linked/);
  assert.match(h.linkedFeatureChats({ feature: "x" }), /cannot be read from here/);
});

test("a standalone chat's agent is told the user sees artifacts/ in the chat's Artifacts tab", () => {
  const chat: Feature = { id: "c1", name: "dancing-queen", kind: "chat", folder: join(repo, "chat"), createdAt: "", archived: false, port: 41100, repos: [] };
  const text = superconductorInstructions(chat, "claude");
  assert.match(text, /standalone chat/);
  assert.ok(text.includes(`${join(repo, "chat", "artifacts")}/`), "the folder, through path.join");
  assert.match(text, /the chat's Artifacts tab/);
  assert.doesNotMatch(text, /feature's Artifacts tab/);
});

const standalone: Feature = { id: "c1", kind: "chat", name: "blue-moon", folder: repo, createdAt: "", archived: false, port: 41100, repos: [] };
const central = { id: "x", featureId: "w1", agent: "claude" } as never;
const repoChat = { id: "y", featureId: "w1", agent: "claude", repo: "app" } as never;

test("a standalone chat gets its title and adding repos; a feature's chats never get SetChatTitle and keep their tools", () => {
  assert.deepEqual(toolNamesFor(standalone, central), ["ProposeRepos", "AddRepo", "SetChatTitle", "PromoteChat", "StartFeature"]);
  const c = toolNamesFor(feature, central);
  const r = toolNamesFor(feature, repoChat);
  for (const names of [c, r]) assert.ok(!names.includes("SetChatTitle") && !names.includes("PromoteChat"));
  assert.ok(!toolNamesFor({ ...standalone, codaFor: { name: "finse", folder: repo, archived: false, repos: [] } }, central).includes("PromoteChat"), "a Coda run is no chat to promote");
  assert.ok(!r.includes("AddRepo"), "a repo chat does not add repos");
  for (const t of ["SetFeatureTitle", "ProposeRepos", "AddRepo", "StartRepoChat", "GetWorkspaceDiff", "ReportStatus"]) assert.ok(c.includes(t), t);
  for (const t of ["AddTodo", "CompleteTodo", "RemoveTodo"]) assert.ok(c.includes(t) && r.includes(t), t);
  assert.match(superconductorInstructions(feature, "claude", central), /tick it with mcp__superconductor__CompleteTodo or drop it with mcp__superconductor__RemoveTodo/);
  assert.match(superconductorInstructions(feature, "copilot", repoChat), /tick it with superconductor_complete_todo or drop it with superconductor_remove_todo/);
  assert.ok(!r.includes("SetFeatureTitle") && r.includes("GetWorkspaceDiff") && r.includes("ReportStatus"));
  assert.ok(r.includes("GetCentralChat") && !c.includes("GetCentralChat"), "only a repo chat reads the central chat");
  assert.match(superconductorInstructions(feature, "claude", repoChat), /catch up with mcp__superconductor__GetCentralChat before going on/);
  assert.match(superconductorInstructions(feature, "copilot", repoChat), /superconductor_get_central_chat/);
});

test("a standalone chat that turns into code adds the repo and works in its worktree, never the main checkout", () => {
  const s = superconductorInstructions(standalone, "claude", undefined, [{ name: "app", path: "/src/app" }]);
  assert.match(s, /add that repo to this chat first: with mcp__superconductor__AddRepo when you are sure which one it is, else suggest it with mcp__superconductor__ProposeRepos/);
  assert.match(s, /never work around this with a clone elsewhere or a patch/);
  assert.doesNotMatch(s, /suggest promoting the chat to a feature instead/);
  assert.doesNotMatch(s, /Repos added to this chat/, "none yet");
  assert.match(superconductorInstructions(standalone, "copilot"), /superconductor_add_repo/);
  const withRepo: Feature = { ...standalone, repos: [{ name: "app", source: "/src/app", path: join(repo, "app"), branch: "feature/blue-moon", baseRef: "origin/main", setup: "none" }] };
  assert.ok(superconductorInstructions(withRepo, "claude").includes(`Repos added to this chat, each a git worktree in its folder on its own branch (make code changes, builds and commits here):\n- app: ${join(repo, "app")} (branch feature/blue-moon)`));
});

test("the instructions: a standalone chat keeps its title current; a central chat its feature's", () => {
  const s = superconductorInstructions(standalone, "claude");
  assert.match(s, /mcp__superconductor__SetChatTitle/);
  assert.match(s, /again whenever the conversation's subject clearly shifts, not every turn/);
  assert.match(superconductorInstructions(standalone, "copilot"), /superconductor_set_chat_title/);
  const c = superconductorInstructions(feature, "claude", central);
  assert.match(c, /Over the user's first few messages, work out what the feature is actually about and give it a very short title \(2-6 words\) with mcp__superconductor__SetFeatureTitle/);
  assert.match(c, /give it a new one when its focus clearly changes/);
  assert.doesNotMatch(superconductorInstructions({ ...feature, title: "Mine", titleByUser: true }, "claude", central), /SetFeatureTitle: it is the feature's heading/, "the user's own title is left alone");
});

test("SetFeatureTitle: trimmed and capped at the blurb's length", () => {
  let f: Feature = { ...feature };
  const coord = { setTitle: (_id: string, title: string) => ((f = { ...f, title }), { ok: true, value: undefined }) } as unknown as Coordinator;
  const t = superconductorHandlers(() => f, comments, undefined, { coord });
  assert.equal(t.setFeatureTitle({ title: "  Sidebar   rows lead with the blurb " }), "Title set: Sidebar rows lead with the blurb");
  const long = t.setFeatureTitle({ title: "x".repeat(80) });
  assert.equal(f.title!.length, 48);
  assert.ok(f.title!.endsWith("…") && long.includes(f.title!));
  assert.equal(t.setFeatureTitle({ title: "   " }), "Give a title: a few words.");
});

test("the title tools give a picture too, also when the title is the user's", () => {
  let f: Feature = { ...feature };
  const asked: string[] = [];
  const coord = {
    setTitle: (_id: string, title: string) => ((f = { ...f, title }), { ok: true, value: undefined }),
    setPicture: (_id: string, words: string) => (asked.push(words), words === "unicorn" ? { ok: false, error: 'No picture of "unicorn"; name a common, concrete thing.' } : { ok: true, value: words }),
  } as unknown as Coordinator;
  const t = superconductorHandlers(() => f, comments, undefined, { coord });
  assert.equal(t.setFeatureTitle({ title: "Stream Deck support", picture: "keyboard" }), "Title set: Stream Deck support\nPicture: keyboard");
  assert.match(t.setFeatureTitle({ title: "Stream Deck support", picture: "unicorn" }), /^Title set: .*\nPicture not set: No picture of/);
  assert.equal(t.setFeatureTitle({ title: "Stream Deck" }), "Title set: Stream Deck");
  f = { ...f, titleByUser: true };
  assert.match(t.setFeatureTitle({ title: "x", picture: "rocket" }), /user chose the title.*\nPicture: rocket/s);
  assert.deepEqual(asked, ["keyboard", "unicorn", "rocket"]);
  assert.match(superconductorInstructions(f, "claude", central), /The user titled this feature\. .*picture/);
  assert.doesNotMatch(superconductorInstructions({ ...f, picture: { icon: "rocket", hue: "sky", by: "agent" } }, "claude", central), /The user titled this feature/);
});

test("SetChatTitle: trimmed, capped, never empty, and never over the user's own title", () => {
  let chat: Feature = { ...standalone };
  const calls: [string, string][] = [];
  const coord = { setTitle: (id: string, title: string) => (calls.push([id, title]), (chat = { ...chat, title }), { ok: true, value: undefined }) } as unknown as Coordinator;
  const t = superconductorHandlers(() => chat, comments, undefined, { coord });
  assert.equal(t.setChatTitle({ title: "  Postgres   index tuning " }), "Title set: Postgres index tuning");
  assert.match(t.setChatTitle({ title: "   " }), /Give a title/);
  const long = t.setChatTitle({ title: "A very long title that goes on and on well past forty characters" });
  assert.ok(chat.title!.length <= 40 && chat.title!.endsWith("…"), long);
  chat = { ...chat, title: "My notes", titleByUser: true };
  assert.match(t.setChatTitle({ title: "Other" }), /user chose the title "My notes"/);
  assert.match(t.setFeatureTitle({ title: "Other" }), /user chose the title/);
  assert.equal(chat.title, "My notes");
  assert.equal(calls.length, 2);
  assert.match(h.setChatTitle({ title: "x" }), /not available/);
});

test("the instructions: a standalone chat is promoted with PromoteChat only when the user asks", () => {
  const s = superconductorInstructions(standalone, "claude");
  assert.match(s, /When they ask you to promote it, do it with mcp__superconductor__PromoteChat \(the size they named, else piece\); never promote it on your own/);
  assert.match(superconductorInstructions(standalone, "copilot"), /superconductor_promote_chat/);
});

test("PromoteChat: promotes the standalone chat with the size asked for, sets the agent's title but never over the user's", () => {
  let chat: Feature = { ...standalone, title: "Old" };
  const promoted: [string, string | undefined][] = [];
  const titles: string[] = [];
  const coord = { setTitle: (_id: string, title: string) => (titles.push(title), (chat = { ...chat, title }), { ok: true, value: undefined }) } as unknown as Coordinator;
  const promoteChat = (id: string, size?: "sketch" | "piece" | "symphony") => {
    promoted.push([id, size]);
    const { kind: _k, ...rest } = chat;
    chat = { ...rest, ...(size && size !== "piece" ? { size } : {}) };
    return { ok: true as const, value: chat };
  };
  const t = superconductorHandlers(() => chat, comments, undefined, { coord, promoteChat });
  const answer = t.promoteChat({ size: "symphony", title: "  Trace   propagation " });
  assert.deepEqual(promoted, [["c1", "symphony"]]);
  assert.deepEqual(titles, ["Trace propagation"]);
  assert.match(answer, /blue-moon \(Trace propagation\) is a feature now, a symphony/);
  assert.match(answer, /the next message resumes this conversation as the feature's central chat/);
  assert.match(t.promoteChat({}), /not a standalone chat/, "a feature already");
  assert.equal(promoted.length, 1);

  chat = { ...standalone, title: "Mine", titleByUser: true };
  t.promoteChat({ title: "Other" });
  assert.equal(titles.length, 1, "the user's own title stays");
  assert.deepEqual(promoted[1], ["c1", undefined]);
  assert.match(h.promoteChat({}), /cannot be done from here/);
});

test("StartFeature: starts a separate feature with the description, checks the input, offered to a feature's chats and standalone chats", async () => {
  const started: [string, unknown][] = [];
  const made: Feature = { id: "w2", name: "harvest-moon", title: "Retry flaky uploads", folder: "/f/harvest-moon", createdAt: "", archived: false, port: 41200, repos: [{ ...feature.repos[0], name: "app" }] };
  const startFeature = async (from: string, input: unknown) => (started.push([from, input]), { ok: true as const, value: made });
  const t = superconductorHandlers(() => feature, comments, undefined, { chat: () => central, startFeature, configuredRepos: () => ["app", "web"] });

  assert.match(await t.startFeature({ text: "   " }), /Give the new feature a description.*Nothing was started/);
  const bad = await t.startFeature({ text: "Fix it", repos: ["app", "nope"] });
  assert.match(bad, /No configured repo "nope"\. The repos a feature can have: app, web\. Nothing was started/);
  assert.equal(started.length, 0, "bad input starts nothing");

  const answer = await t.startFeature({ text: "  Retry flaky uploads\nThey fail on slow networks. ", repos: ["app"], title: "  Retry   uploads " });
  assert.deepEqual(started, [["w1", { text: "Retry flaky uploads\nThey fail on slow networks.", repos: ["app"], size: "piece", title: "Retry uploads", agent: "claude" }]]);
  assert.match(answer, /Started the feature harvest-moon \(Retry flaky uploads\), a piece, in \/f\/harvest-moon with app\./);
  assert.match(answer, /central chat has started on your description/);
  await t.startFeature({ text: "Other", size: "sketch", agent: "copilot" });
  assert.deepEqual(started[1][1], { text: "Other", size: "sketch", agent: "copilot" });

  const failing = superconductorHandlers(() => feature, comments, undefined, { startFeature: async () => ({ ok: false as const, error: "Jira is required: link a task or create one." }) });
  assert.match(await failing.startFeature({ text: "x" }), /Jira is required.*Nothing was started/);
  assert.match(await h.startFeature({ text: "x" }), /cannot be done from here/);

  assert.ok(toolNamesFor(feature, central).includes("StartFeature") && toolNamesFor(feature, repoChat).includes("StartFeature"));
  assert.ok(toolNamesFor(standalone, central).includes("StartFeature"), "a standalone chat starts features too");
  const coda = { ...standalone, codaFor: { name: "finse", folder: repo, archived: false, repos: [] } };
  assert.ok(!toolNamesFor(coda, central).includes("StartFeature"), "not in a Coda run");
  assert.ok(!toolNamesFor({ ...standalone, auditionFor: { repo: "app", slug: "o/app", number: 1, url: "" } } as Feature, central).includes("StartFeature"), "not in an audition");
  const fromChat = superconductorHandlers(() => standalone, comments, undefined, { chat: () => central, startFeature });
  assert.match(await fromChat.startFeature({ text: "One of many issues" }), /linked to this chat/);
  assert.match(answer, /linked to this feature/);
  const cs = superconductorInstructions(standalone, "claude");
  assert.match(cs, /offer to start each as its own feature with mcp__superconductor__StartFeature, one call per feature.*only when the user asks for it or agrees/);
  assert.match(superconductorInstructions(standalone, "copilot"), /superconductor_start_feature/);
  const s = superconductorInstructions(feature, "claude", central, [{ name: "web", path: "/src/web" }]);
  assert.match(s, /offer to start it as its own feature with mcp__superconductor__StartFeature.*instead of writing a description for the user to pass on; start it only when the user asks for it or agrees/);
  assert.match(superconductorInstructions(feature, "copilot", central), /superconductor_start_feature/);
});

test("hand-overs may be pushed once nothing is unsure, over PR instructions that say not to push unless asked", () => {
  const strict = "Do not push or merge unless I ask.";
  for (const chat of [central, repoChat]) {
    const text = superconductorInstructions(feature, "claude", chat, [], [], strict);
    assert.ok(text.includes(strict) && text.includes(HAND_OVER_TEXT));
  }
  assert.match(HAND_OVER_TEXT, /once nothing is unsure.*push/);
  assert.match(HAND_OVER_TEXT, /If anything is unsure, push nothing: ask/);
  assert.ok(!superconductorInstructions(standalone, "claude").includes(HAND_OVER_TEXT), "a chat without repos has nothing to push");
  const withRepo: Feature = { ...standalone, repos: [{ name: "app", source: "/src/app", path: join(repo, "app"), branch: "b", baseRef: "origin/main", setup: "none", copied: [] }] };
  assert.ok(superconductorInstructions(withRepo, "claude").includes(HAND_OVER_TEXT));
});

test("VerificationVerdict refuses fixes that cite nothing, and says how to resend; cited fixes go through", () => {
  const got: unknown[] = [];
  const vh = superconductorHandlers(() => feature, comments, undefined, { wishVerdict: (_f, _c, v) => (got.push(v), "Recorded.") });
  const base = { approved: false, summary: "Tests fail" };
  const refused = vh.verificationVerdict({ ...base, fixes: ["[Tests pass] the null case is red", "Rename the helper"] });
  assert.match(refused, /^Not recorded: each fix must start with what it cites in brackets[^]*\[Done: <the item, short>\][^]*"Rename the helper"[^]*Send the whole verdict again/);
  assert.doesNotMatch(refused, /null case/, "only the fixes that do not cite are named");
  assert.equal(got.length, 0);
  assert.equal(vh.verificationVerdict({ ...base, fixes: ["[Tests pass] the null case is red", "[Done: helper renamed] still called foo"] }), "Recorded.");
  assert.equal(vh.verificationVerdict({ approved: true, summary: "ok" }), "Recorded.", "no fixes, nothing to cite");
  assert.equal(got.length, 2);
});

// Screenshot and ReadPage: only pages of programs the Run tab knows, on this machine.
const program = (id: string, url: string | null, state: RunScript["state"] = "running"): RunScript => ({ id, label: id, command: id, urls: url ? [{ url }] : [], state });
const twoRepos: Feature = { ...feature, repos: [...feature.repos, { name: "web", source: repo, path: repo, branch: "main", baseRef: "main", setup: "none" }] };
const runs: RunOverview = {
  repos: [
    { repo: "web", path: repo, scripts: [program("run.sh", "http://localhost:41010/")], strays: [] },
    { repo: "app", path: repo, scripts: [program("run_cli.sh", null), program("run_api.sh", "http://0.0.0.0:41000/"), program("run_docs.sh", "http://localhost:41002/", "stopped")], strays: [] },
  ],
};
const fakeRunner = (ov: RunOverview): ProgramRunner => ({ overview: async () => ov, start: async () => { throw new Error("no"); }, stop: async () => {} });
const fakeBrowser = () => {
  const opened: string[] = [];
  const allowedSeen: string[][] = [];
  const browser: PageBrowser = {
    screenshot: async (url, allowed) => (opened.push(url), allowedSeen.push(allowed), "iVBORw0KGgo="),
    read: async (url, allowed) => (opened.push(url), allowedSeen.push(allowed), `Hello — ${url}\n\n## Text\nHello`),
  };
  return { opened, allowedSeen, browser };
};

test("without a url, a running program's declared URL is chosen, the repo chat's own repo first", () => {
  assert.deepEqual(knownPageUrl(runs), { url: "http://localhost:41010/" });
  assert.deepEqual(knownPageUrl(runs, undefined, "app"), { url: "http://localhost:41000/" }, "0.0.0.0 is opened as localhost");
  assert.deepEqual(knownPageUrl(runs, undefined, "nope"), { url: "http://localhost:41010/" }, "else any repo's");
  assert.match((knownPageUrl({ repos: [] }) as { error: string }).error, /No running program declares a URL.*StartProgram/);
});

test("a URL must be http(s) on localhost at a port a running program declares", () => {
  assert.deepEqual(knownPageUrl(runs, "http://127.0.0.1:41000/x?y=1"), { url: "http://127.0.0.1:41000/x?y=1" });
  assert.deepEqual(knownPageUrl(runs, "http://[::1]:41010/"), { url: "http://[::1]:41010/" });
  const refused = (url: string, why: RegExp) => assert.match((knownPageUrl(runs, url) as { error: string }).error ?? "", why, url);
  refused("http://localhost:5173/", /Port 5173 is not declared.*41010, 41000, 41002/);
  assert.deepEqual(knownPageUrl(runs, "https://example.com"), { ask: "https://example.com", url: "https://example.com/" }, "an external site is asked for");
  refused("file:///etc/passwd", /not file: URLs/);
  refused("javascript:alert(1)", /not javascript: URLs/);
  refused("http://localhost:41002/", /run_docs\.sh \(port 41002\) is not running/);
  refused("nonsense", /Not a URL/);
});

test("Screenshot and ReadPage pass only allowed pages to the browser", async () => {
  const { opened, browser } = fakeBrowser();
  const t = superconductorHandlers(() => twoRepos, comments, undefined, { runner: fakeRunner(runs), browser, chat: () => repoChat });
  const shot = await t.screenshot({});
  assert.ok(typeof shot !== "string");
  assert.match(shot.text, /Screenshot of http:\/\/localhost:41000\//, "the repo chat's own program");
  assert.deepEqual(shot.images, [{ data: "iVBORw0KGgo=", mimeType: "image/png" }]);
  assert.match(await t.readPage({ url: "http://localhost:41010/x" }), /Hello/);
  assert.deepEqual(opened, ["http://localhost:41000/", "http://localhost:41010/x"]);
  for (const url of ["http://localhost:4000/", "https://example.com", "file:///tmp/x.html"]) {
    assert.equal(typeof (await t.screenshot({ url })), "string");
    await t.readPage({ url });
  }
  const idle = superconductorHandlers(() => twoRepos, comments, undefined, { runner: fakeRunner({ repos: [{ repo: "app", path: repo, scripts: [program("run.sh", "http://localhost:41000/", "stopped")], strays: [] }] }), browser });
  assert.match(String(await idle.screenshot({ url: "http://localhost:41000/" })), /not running/);
  assert.match(String(await idle.readPage({})), /No running program declares a URL/);
  assert.equal(opened.length, 2, "nothing refused reached the browser");
  assert.match(String(await superconductorHandlers(() => twoRepos, comments, undefined, { runner: fakeRunner(runs) }).screenshot({})), /no page browser/);
  assert.match(String(await superconductorHandlers(() => twoRepos, comments, undefined, { browser }).readPage({})), /cannot be run from here/);
  const failing = superconductorHandlers(() => twoRepos, comments, undefined, { runner: fakeRunner(runs), browser: { screenshot: async () => { throw new Error("timed out"); }, read: async () => "" } });
  assert.match(String(await failing.screenshot({})), /Could not take a screenshot of http:\/\/localhost:41010\/: timed out/);
});

test("a screenshot is an image for Claude (MCP content) and for Copilot (binaryResultsForLlm); plain text stays as it is", async () => {
  const out = { text: "Screenshot of http://localhost:41000/", images: [{ data: "AAAA", mimeType: "image/png" }] };
  assert.deepEqual(mcpContent(out).content, [
    { type: "text", text: out.text },
    { type: "image", data: "AAAA", mimeType: "image/png" },
  ]);
  assert.deepEqual(mcpContent("plain"), { content: [{ type: "text", text: "plain" }] });
  assert.equal(copilotResult("plain"), "plain");
  const { browser } = fakeBrowser();
  const tools = superconductorCopilotTools({ feature: () => twoRepos, comments, runner: fakeRunner(runs), browser, chat: () => repoChat });
  const shot = tools.find((x) => x.name === "superconductor_screenshot")!;
  const result = (await shot.handler!({}, {} as never)) as { textResultForLlm: string; binaryResultsForLlm: { type: string; data: string; mimeType: string }[]; resultType: string };
  assert.equal(result.resultType, "success");
  assert.match(result.textResultForLlm, /localhost:41000/);
  assert.deepEqual(result.binaryResultsForLlm.map((b) => [b.type, b.mimeType, b.data]), [["image", "image/png", "iVBORw0KGgo="]]);
  const read = tools.find((x) => x.name === "superconductor_read_page")!;
  assert.match(String(await read.handler!({ url: "https://example.com" }, {} as never)), /not a site agents may open/);
});

test("Screenshot and ReadPage go to the chats that get FetchLocal, and the instructions name them", () => {
  for (const chat of [central, repoChat]) {
    const names = toolNamesFor(feature, chat);
    for (const t of ["FetchLocal", "Screenshot", "ReadPage"]) assert.ok(names.includes(t), t);
  }
  assert.ok(!toolNamesFor(standalone, central).includes("Screenshot"));
  assert.match(superconductorInstructions(feature, "claude", repoChat), /FetchLocal to call its endpoints; mcp__superconductor__Screenshot and mcp__superconductor__ReadPage/);
  assert.match(superconductorInstructions(feature, "copilot", central), /superconductor_screenshot and superconductor_read_page/);
});

test("the Preview tab shows a running program's first local URL; a webview attaches only to one, without preload or Node", () => {
  assert.equal(previewUrlOf(program("a", "http://0.0.0.0:41000/app")), "http://localhost:41000/app");
  assert.equal(previewUrlOf(program("a", "http://localhost:41000/", "stopped")), undefined);
  assert.equal(previewUrlOf(program("a", "https://staging.example.com/")), undefined);
  const prefs: Record<string, unknown> = { preload: "/evil.js", nodeIntegration: true, contextIsolation: false, sandbox: false, partition: "persist:app" };
  const params: Record<string, unknown> = { src: "http://localhost:41000/", preload: "file:///evil.js", partition: "persist:app" };
  assert.equal(guardWebview(prefs, params, "preview"), true);
  assert.deepEqual(prefs, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, partition: "preview" });
  assert.deepEqual(params, { src: "http://localhost:41000/", partition: "preview" });
  for (const src of ["https://example.com/", "file:///etc/passwd", "about:blank", "", undefined]) assert.equal(guardWebview({}, { src }, "preview"), false, String(src));
});

test("an external site not allowed yet asks the user once in the calling chat and opens nothing; once allowed, it opens", async () => {
  const dir = mkdtempSync(join(tmpdir(), "superconductor-siteask-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const st = new Store(join(dir, "state.json"));
  st.update((s) => ({ ...s, features: [twoRepos], chats: [{ id: "y", featureId: "w1", agent: "claude", repo: "app", title: "app", createdAt: "" } as never] }));
  const chats = new Chats(st, dir, {}, () => {});
  const coord = new Coordinator({ store: st, chats, jiraOf: () => ({ subtasks: {} }) });
  const allowed: string[] = [];
  const { opened, allowedSeen, browser } = fakeBrowser();
  const t = superconductorHandlers(() => twoRepos, comments, undefined, { runner: fakeRunner(runs), browser, chat: () => repoChat, coord, sites: { allowedFor: () => [...allowed] } });
  const asked = await t.screenshot({ url: "https://example.com/docs" });
  assert.equal(typeof asked, "string");
  assert.match(String(asked), /https:\/\/example\.com is an external site.*the user was asked.*answer comes back as a message.*do not retry/);
  await t.readPage({ url: "https://example.com/other" });
  const cards = chats.events("y").filter((e) => e.t === "site_ask");
  assert.equal(cards.length, 1, "one card while it is open");
  assert.deepEqual({ ...cards[0], id: "", at: undefined }, { t: "site_ask", id: "", site: "https://example.com", url: "https://example.com/docs", at: undefined });
  assert.deepEqual(opened, [], "nothing reached the browser");

  allowed.push("https://example.com");
  const shot = await t.screenshot({ url: "https://example.com/docs" });
  assert.ok(typeof shot !== "string");
  assert.deepEqual(opened, ["https://example.com/docs"]);
  assert.deepEqual(allowedSeen, [["https://example.com"]], "the browser gets the feature's sites for its navigation guards");
  assert.equal(chats.events("y").filter((e) => e.t === "site_ask").length, 1, "no new card once allowed");

  const noChat = superconductorHandlers(() => twoRepos, comments, undefined, { runner: fakeRunner(runs), browser, coord, sites: { allowedFor: () => [] } });
  assert.match(String(await noChat.screenshot({ url: "https://other.org/" })), /not a site agents may open in this feature, and nobody can be asked/);
});

test("AutomationReport is offered only in an automation run's central chat, to Claude and Copilot alike, and records the run's outcome", async () => {
  const run: Feature = { ...feature, automation: { id: "a1", name: "Changelog", startedAt: "" } };
  assert.ok(toolNamesFor(run, central).includes("AutomationReport"));
  assert.ok(!toolNamesFor(run, repoChat).includes("AutomationReport"), "not in its repo chats");
  assert.ok(!toolNamesFor(run, { id: "z", featureId: "w1", agent: "claude", repo: "app", lessons: true } as never).includes("AutomationReport"), "not in a lessons chat");
  assert.ok(!toolNamesFor(feature, central).includes("AutomationReport"), "not in other features");
  assert.ok(!toolNamesFor(standalone, central).includes("AutomationReport"), "not in standalone chats");
  assert.deepEqual(toolNamesFor(run, central).filter((t) => t !== "AutomationReport"), toolNamesFor(feature, central), "the rest is the same");

  const calls: unknown[] = [];
  const ctx = {
    feature: () => run,
    chat: () => central,
    comments,
    automationReport: (id: string, outcome: string, summary: string) => (calls.push([id, outcome, summary]), "Noted."),
  };
  const copilot = superconductorCopilotTools(ctx);
  const tool = copilot.find((t) => t.name === "superconductor_automation_report");
  assert.ok(tool, "Copilot has it too");
  assert.deepEqual((tool.parameters as { required: string[] }).required, ["outcome", "summary"]);
  assert.equal(superconductorHandlers(() => run, comments, undefined, ctx).automationReport({ outcome: "nothing", summary: "All in order" }), "Noted.");
  assert.deepEqual(calls, [["w1", "nothing", "All in order"]]);
  assert.match(h.automationReport({ outcome: "found", summary: "x" }), /not a run/);

  assert.match(superconductorInstructions(run, "claude", central), /run of the user's automation “Changelog”.*mcp__superconductor__AutomationReport/);
  assert.match(superconductorInstructions(run, "copilot", central), /superconductor_automation_report/);
  assert.doesNotMatch(superconductorInstructions(feature, "claude", central), /AutomationReport/);
});
