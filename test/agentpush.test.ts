import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { AgentPush, type PushAsk, PUSHES_OFF, withoutLogin } from "../src/main/core/agentpush.ts";
import type { PermissionAnswer } from "../src/main/core/agents/types.ts";
import { Comments } from "../src/main/core/comments.ts";
import { applyConfigInput, loadLocalConfig, plainCodec, saveLocalConfig } from "../src/main/core/config.ts";
import type { NewPr } from "../src/main/core/github.ts";
import { superconductorCopilotTools, superconductorHandlers, superconductorInstructions, toolNamesFor } from "../src/main/core/mcp.ts";
import { Store } from "../src/main/core/store.ts";
import { describeAsk } from "../src/shared/asks.ts";
import type { Chat } from "../src/shared/chat.ts";
import type { Feature } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-agentpush-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", ...a], { cwd, stdio: "pipe" }).toString().trim();
const chat = { id: "c1", featureId: "f1", agent: "claude" } as Chat;
let made = 0;

/** A bare origin with main, a main checkout, and the feature's worktree on feature/x with one commit. */
function setup(answer: PermissionAnswer | ((ask: PushAsk) => PermissionAnswer) = "allow") {
  const dir = join(tmp, String(made++));
  const [origin, source, folder] = ["origin.git", "source", "feature"].map((n) => join(dir, n));
  mkdirSync(folder, { recursive: true });
  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  git(dir, "clone", "-q", origin, source);
  git(source, "checkout", "-q", "-B", "main");
  git(source, "commit", "-q", "--allow-empty", "-m", "base");
  git(source, "push", "-q", "-u", "origin", "main");
  const path = join(folder, "app");
  git(source, "worktree", "add", "-q", "--no-track", "-b", "feature/x", path, "origin/main");
  const commit = (name: string) => {
    writeFileSync(join(path, name), name);
    git(path, "add", name);
    git(path, "commit", "-q", "-m", `add ${name}`);
  };
  commit("one.txt");
  const f = { id: "f1", name: "finse", folder, createdAt: "", archived: false, port: 41000, repos: [{ name: "app", source, path, branch: "feature/x", baseRef: "origin/main", setup: "none" }] } as Feature;
  const asks: PushAsk[] = [];
  const prs: NewPr[] = [];
  const state = { on: true, open: null as { state: string; url: string } | null };
  const pushes = new AgentPush({
    enabled: () => state.on,
    github: { pr: async () => state.open as never, createPr: async (_p, pr) => (prs.push(pr), { number: 7, url: "https://github.com/o/app/pull/7" }) },
    ask: async (_id, ask) => (asks.push(ask), typeof answer === "function" ? answer(ask) : answer),
  });
  const at = (ref: string) => {
    try {
      return git(origin, "rev-parse", "--verify", "--quiet", `refs/heads/${ref}`);
    } catch {
      return "";
    }
  };
  return { f, r: f.repos[0], path, source, origin, commit, asks, prs, state, pushes, at, head: () => git(path, "rev-parse", "HEAD") };
}

test("Push: asks with what goes where, pushes the branch, tracks it and logs it", async () => {
  const s = setup();
  writeFileSync(join(s.path, "draft.txt"), "x");
  assert.match(await s.pushes.push(s.f, s.r, chat), /^Pushed feature\/x to origin\/feature\/x .*1 uncommitted file/);
  assert.equal(s.at("feature/x"), s.head());
  assert.equal(git(s.path, "rev-parse", "--abbrev-ref", "@{u}"), "origin/feature/x");
  assert.equal(s.asks.length, 1);
  assert.equal(s.asks[0].once, false);
  assert.match(s.asks[0].input.description, /Push 1 commit of app to a new branch, origin\/feature\/x/);
  assert.match(s.asks[0].input.details, /add one\.txt \(T\)/);
  assert.match(readFileSync(join(s.f.folder, "log.md"), "utf8"), /Pushed app's feature\/x to origin\/feature\/x/);
  assert.match(await s.pushes.push(s.f, s.r, chat), /Nothing to push/);
  assert.equal(s.asks.length, 1, "nothing to push asks nobody");
});

test("Push: a no, the setting off, or no chat to ask in pushes nothing", async () => {
  const s = setup("deny");
  assert.match(await s.pushes.push(s.f, s.r, chat), /The user said no/);
  assert.equal(await s.pushes.push(s.f, s.r, undefined).then((t) => /Nobody can be asked/.test(t)), true);
  s.state.on = false;
  assert.equal(await s.pushes.push(s.f, s.r, chat), PUSHES_OFF);
  assert.equal(await s.pushes.createPr(s.f, s.r, chat, { title: "T", body: "" }), PUSHES_OFF);
  assert.equal(s.at("feature/x"), "");
  assert.equal(s.asks.length, 1);
});

test("Push: “Always allow” covers later pushes of the branch to the same place, not another branch or remote", async () => {
  const s = setup("always");
  await s.pushes.push(s.f, s.r, chat);
  s.commit("two.txt");
  assert.match(await s.pushes.push(s.f, s.r, chat), /^Pushed/);
  assert.equal(s.asks.length, 1);
  assert.equal(s.at("feature/x"), s.head());
  git(s.path, "checkout", "-q", "-b", "feature/y");
  s.commit("three.txt");
  await s.pushes.push(s.f, s.r, chat);
  assert.equal(s.asks.length, 2, "another branch asks");
  const other = `${s.origin}-2`;
  git(tmp, "clone", "-q", "--bare", s.origin, other);
  git(s.path, "remote", "set-url", "--push", "origin", other);
  s.commit("four.txt");
  await s.pushes.push(s.f, s.r, chat);
  assert.equal(s.asks.length, 3, "another place asks");
});

test("Push: with a pre-push hook it asks every time and says the hook runs", async () => {
  const s = setup("always");
  const hook = join(s.source, ".git", "hooks", "pre-push");
  mkdirSync(join(s.source, ".git", "hooks"), { recursive: true });
  writeFileSync(hook, "#!/bin/sh\nexit 0\n");
  chmodSync(hook, 0o755);
  await s.pushes.push(s.f, s.r, chat);
  s.commit("two.txt");
  await s.pushes.push(s.f, s.r, chat);
  assert.deepEqual(s.asks.map((a) => a.once), [true, true]);
  assert.match(s.asks[0].reason, /pre-push hook .* runs too, also outside the sandbox/);
});

test("Push: never the branch PRs go into, also when the branch tracks it", async () => {
  const s = setup();
  const main = s.at("main");
  git(s.path, "branch", "-q", "--set-upstream-to=origin/main");
  assert.match(await s.pushes.push(s.f, s.r, chat), /to origin\/feature\/x/);
  assert.equal(s.at("main"), main, "main is as it was");
  git(s.source, "checkout", "-q", "--detach");
  git(s.path, "checkout", "-q", "main");
  s.commit("oops.txt");
  assert.match(await s.pushes.push(s.f, s.r, chat), /main is a branch that pull requests go into/);
  assert.match(await s.pushes.createPr(s.f, s.r, chat, { title: "T", body: "" }), /main is a branch that pull requests go into/);
  assert.equal(s.at("main"), main);
  git(s.path, "checkout", "-q", "--detach");
  assert.match(await s.pushes.push(s.f, s.r, chat), /no branch checked out/);
  assert.equal(s.asks.length, 1);
});

test("Push: a rewritten branch needs force, which shows what it drops, asks every time and holds the lease the user saw", async () => {
  const s = setup("always");
  await s.pushes.push(s.f, s.r, chat);
  git(s.path, "commit", "-q", "--amend", "-m", "one, reworded");
  assert.match(await s.pushes.push(s.f, s.r, chat), /has 1 commit that feature\/x lacks:\n {2}\w+ add one\.txt/);
  assert.equal(s.asks.length, 1, "refused without asking");
  assert.match(await s.pushes.push(s.f, s.r, chat, { force: true }), /^Force-pushed/);
  assert.equal(s.at("feature/x"), s.head());
  assert.equal(s.asks[1].once, true);
  assert.match(s.asks[1].input.details, /Dropped from origin \(1 commit\):\n {2}\w+ add one\.txt/);

  // Someone pushes to the branch while the user reads the card, and a fetch brings it in: the lease does not hold.
  const colleague = join(tmp, `colleague-${made++}`);
  const racing = new AgentPush({
    enabled: () => true,
    github: { pr: async () => null, createPr: async () => assert.fail("no PR") },
    ask: async () => {
      git(tmp, "clone", "-q", "-b", "feature/x", s.origin, colleague);
      git(colleague, "commit", "-q", "--allow-empty", "-m", "theirs");
      git(colleague, "push", "-q", "origin", "feature/x");
      git(s.path, "fetch", "-q", "origin");
      return "allow";
    },
  });
  git(s.path, "commit", "-q", "--amend", "-m", "one, reworded again");
  await assert.rejects(racing.push(s.f, s.r, chat, { force: true }), /stale info|rejected/);
  assert.equal(s.at("feature/x"), git(colleague, "rev-parse", "HEAD"), "their commit is still there");
});

test("Push: a branch that moved while the user was asked is not pushed", async () => {
  let s: ReturnType<typeof setup>;
  s = setup(() => (s.commit("sneaked.txt"), "allow"));
  assert.match(await s.pushes.push(s.f, s.r, chat), /changed while the user was asked/);
  assert.equal(s.at("feature/x"), "");
});

test("CreatePr: one approval pushes and opens it, into the repo's base unless told otherwise", async () => {
  const s = setup("always");
  assert.match(await s.pushes.createPr(s.f, s.r, chat, { title: "Add one", body: "Why: because.", draft: true }), /Opened pull request #7: https/);
  assert.deepEqual(s.prs, [{ head: "feature/x", base: "main", title: "Add one", body: "Why: because.", draft: true }]);
  assert.equal(s.at("feature/x"), s.head());
  assert.equal(s.asks.length, 1);
  assert.ok(s.asks[0].once);
  assert.match(s.asks[0].input.details, /Push feature\/x at[^]*Pull request: feature\/x into main \(draft\)\nTitle: Add one\n\nWhy: because\./);
  s.state.open = { state: "OPEN", url: "https://github.com/o/app/pull/7" };
  assert.match(await s.pushes.createPr(s.f, s.r, chat, { title: "Again", body: "" }), /already has an open pull request.*pull\/7/);
  s.state.open = null;
  assert.match(await s.pushes.createPr(s.f, s.r, chat, { title: "T", body: "", base: "nope" }), /no branch "nope" on origin/);
  assert.match(await s.pushes.createPr(s.f, s.r, chat, { title: " ", body: "" }), /Give the pull request a title/);
  assert.equal(s.asks.length, 1);
});

test("CreatePr: nothing to open without commits; a no opens nothing", async () => {
  const none = setup();
  git(none.path, "reset", "-q", "--hard", "origin/main");
  assert.match(await none.pushes.createPr(none.f, none.r, chat, { title: "T", body: "" }), /no commits that main lacks/);
  const no = setup("deny");
  assert.match(await no.pushes.createPr(no.f, no.r, chat, { title: "T", body: "" }), /said no, so nothing was pushed or opened/);
  assert.deepEqual([no.prs, no.at("feature/x"), none.asks], [[], "", []]);
});

test("the tools and what is said about them are there only where the user turned them on", async () => {
  const s = setup();
  const has = (names: string[]) => names.filter((n) => n === "Push" || n === "CreatePr");
  const standalone = { ...s.f, kind: "chat" } as Feature;
  assert.deepEqual(has(toolNamesFor(s.f, chat)), []);
  for (const f of [s.f, standalone]) assert.deepEqual(has(toolNamesFor(f, chat, true)), ["Push", "CreatePr"]);
  for (const f of [{ ...standalone, auditionFor: {} }, { ...standalone, codaFor: { repos: [] } }] as Feature[]) assert.deepEqual(has(toolNamesFor(f, chat, true)), [], "not in an audition or a Coda run");
  const told = (f: Feature, on: boolean) => superconductorInstructions(f, "copilot", chat, [], [], undefined, () => [], [], on);
  for (const f of [s.f, standalone]) {
    assert.match(told(f, true), /superconductor_push pushes the branch and superconductor_create_pr opens/);
    assert.doesNotMatch(told(f, false), /superconductor_push/);
  }
  const comments = new Comments(new Store(join(tmp, "state.json")));
  const ctx = { feature: () => s.f, chat: () => chat, comments, pushes: s.pushes };
  assert.ok(superconductorCopilotTools(ctx).some((t) => t.name === "superconductor_push"));
  const h = superconductorHandlers(ctx.feature, comments, undefined, ctx);
  assert.match(await h.push({ repo: "web" }), /No repo "web"/);
  assert.match(await h.push({}), /^Pushed/, "the only repo by default");
  assert.match(await superconductorHandlers(ctx.feature, comments).push({}), /cannot push from here/);
});

test("agentPushes: off by default, only true is saved; the card's words; a login is never shown", () => {
  const dir = mkdtempSync(join(tmp, "config-"));
  assert.equal(loadLocalConfig(dir).agentPushes, undefined);
  saveLocalConfig(dir, applyConfigInput({}, { agentPushes: true }, plainCodec));
  assert.equal(loadLocalConfig(dir).agentPushes, true);
  assert.ok(!("agentPushes" in applyConfigInput({ agentPushes: true }, { agentPushes: false }, plainCodec)));
  assert.match(describeAsk({ kind: "permission", id: "p", tool: "Push", input: { description: "d", details: "Push x\nto y" } }).detail, /use Push:\n\n```\nPush x\nto y/);
  assert.match(describeAsk({ kind: "permission", id: "p", tool: "mcp__x__do", input: { details: "d", other: "seen" } }).detail, /seen/, "another tool's input is shown whole");
  assert.equal(withoutLogin("https://me:secret@github.com/o/app.git"), "https://github.com/o/app.git");
  assert.equal(withoutLogin("git@github.com:o/app.git"), "git@github.com:o/app.git");
});
