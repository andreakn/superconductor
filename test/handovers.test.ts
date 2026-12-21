// Work Superconductor hands a repo's chat on its own: the central chat is told what came of it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { type Handover, Handovers, handoverNotice, outcomeOf } from "../src/main/core/handovers.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-handovers-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const tools = { getRepoChat: "mcp__superconductor__GetRepoChat", messageRepoChat: "mcp__superconductor__MessageRepoChat" };

/** A clone of a bare origin, on branch "feature/eh-eh", one commit pushed. */
function clone(): string {
  const origin = join(tmp, `origin-${Math.random()}.git`);
  const work = join(tmp, `work-${Math.random()}`);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", "-q", origin, work], { stdio: "pipe" });
  sh(work, "config", "user.email", "t@example.com");
  sh(work, "config", "user.name", "T");
  writeFileSync(join(work, "a.txt"), "one\n");
  sh(work, "add", ".");
  sh(work, "commit", "-q", "-m", "root");
  sh(work, "switch", "-q", "-c", "feature/eh-eh");
  sh(work, "push", "-q", "-u", "origin", "feature/eh-eh");
  return work;
}
const commit = (work: string, file: string, message: string) => {
  writeFileSync(join(work, file), `${message}\n`);
  sh(work, "add", ".");
  sh(work, "commit", "-q", "-m", message);
};
const handover = (work: string, more: Partial<Handover> = {}): Omit<Handover, "head"> => ({
  chatId: "c1", featureId: "f1", repo: "ecom-app-b2c-backend", path: work, branch: "feature/eh-eh", what: "answer Copilot's comments on PR #741", ...more,
});

test("a repo chat that commits and pushes: the notice names the commit, the branch and that it is pushed", async () => {
  const work = clone();
  const hs = new Handovers();
  await hs.track(handover(work));
  assert.ok(hs.has("c1"));
  commit(work, "b.txt", "Truncate the logged response");
  sh(work, "push", "-q");
  const h = hs.finish("c1")!;
  assert.equal(h.head, sh(work, "rev-parse", "HEAD~1"));
  assert.ok(!hs.has("c1"), "one notice per hand-over");
  assert.equal(hs.finish("c1"), undefined);
  const o = await outcomeOf(h, "Fixed the comment and replied on the thread.\nMore detail.");
  assert.deepEqual(o.commits, [{ sha: sh(work, "rev-parse", "--short", "HEAD"), subject: "Truncate the logged response" }]);
  assert.equal(o.unpushed, 0);
  const text = handoverNotice(h, o, tools);
  assert.match(text, /the ecom-app-b2c-backend chat has finished a task Superconductor gave it on its own, not you or the user: answer Copilot's comments on PR #741/);
  assert.match(text, new RegExp(`1 new commit on feature/eh-eh \\(pushed\\): ${o.commits[0].sha} Truncate the logged response`));
  assert.match(text, /Its last reply: "Fixed the comment and replied on the thread\."/);
  assert.doesNotMatch(text, /More detail/, "only the first line of its reply");
  assert.match(text, /mcp__superconductor__GetRepoChat \(repo "ecom-app-b2c-backend"\)/);
  assert.match(text, /mcp__superconductor__MessageRepoChat/);
});

test("a commit that was not pushed is said to be unpushed", async () => {
  const work = clone();
  const hs = new Handovers();
  await hs.track(handover(work));
  commit(work, "b.txt", "One");
  sh(work, "push", "-q");
  commit(work, "c.txt", "Two");
  const o = await outcomeOf(hs.finish("c1")!);
  assert.equal(o.commits.length, 2);
  assert.equal(o.unpushed, 1);
  assert.match(handoverNotice({ ...handover(work), head: "x" }, o, tools), /2 new commits on feature\/eh-eh \(1 not pushed yet\)/);
});

test("a chat that only replied on threads: no new commits, still reported", async () => {
  const work = clone();
  const hs = new Handovers();
  await hs.track(handover(work));
  const h = hs.finish("c1")!;
  const o = await outcomeOf(h);
  assert.deepEqual(o, { commits: [], unpushed: 0 });
  const text = handoverNotice(h, o, tools);
  assert.match(text, /Result: no new commits\./);
  assert.doesNotMatch(text, /Its last reply/);
});

test("hand-overs are kept per chat, and a worktree whose head cannot be read gives no commits", async () => {
  const work = clone();
  const hs = new Handovers();
  await hs.track(handover(work, { chatId: "a" }));
  await hs.track(handover(work, { chatId: "b" }));
  assert.ok(hs.finish("a") && hs.has("b"));
  await hs.track(handover(join(tmp, "nowhere"), { chatId: "c" }));
  const h = hs.finish("c")!;
  assert.equal(h.head, "");
  assert.deepEqual(await outcomeOf(h), { commits: [], unpushed: 0 });
});

test("open hand-overs are saved as they change and load back; a notice for a turn a quit cut short says so", async () => {
  const work = clone();
  const saved: Handover[][] = [];
  const a = new Handovers((open) => saved.push(open));
  await a.track(handover(work));
  await a.track(handover(work, { chatId: "c2", repo: "web" }));
  a.finish("c1");
  assert.deepEqual(saved.map((s) => s.map((h) => h.chatId)), [["c1"], ["c1", "c2"], ["c2"]]);
  assert.equal(a.finish("c1"), undefined);
  assert.equal(saved.length, 3, "finishing nothing saves nothing");

  const b = new Handovers();
  b.load(JSON.parse(JSON.stringify(a.toJSON())));
  assert.ok(b.has("c2") && !b.has("c1"));
  const h = b.finish("c2")!;
  assert.equal(h.head, sh(work, "rev-parse", "HEAD"));

  commit(work, "b.txt", "Fix the thing");
  const notice = handoverNotice(h, await outcomeOf(h), tools, { cutShort: true });
  assert.match(notice, /its turn was cut short when Superconductor quit/);
  assert.match(notice, /1 new commit on feature\/eh-eh \(1 not pushed yet\): [0-9a-f]+ Fix the thing/);
  assert.doesNotMatch(handoverNotice(h, await outcomeOf(h), tools), /cut short/);
});
