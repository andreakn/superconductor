// The revisions' runner (core/revise-run.ts): a round of revisions carried out on fakes, as index.ts wires it to
// chats, gh, the features store, the log and the window.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chat } from "../src/shared/chat.ts";
import { fixCiMessage, type PrDetails, type PrThread } from "../src/shared/github.ts";
import type { Feature, FeatureOverview, RepoOverview, RevisionState } from "../src/shared/types.ts";
import { Reviser, type ReviserDeps } from "../src/main/core/revise-run.ts";
import { copilotCommentsMessage } from "../src/main/core/revise.ts";

const feature = (id: string, over: Partial<Feature> = {}) =>
  ({ id, name: `song-${id}`, folder: `/f/${id}`, createdAt: "", archived: false, port: 45000, repos: [{ name: "web", source: "/w", path: `/f/${id}/web`, branch: "b", baseRef: "origin/main", setup: "none" }], ...over }) as Feature;
const thread = (over: Partial<PrThread> = {}): PrThread => ({ path: "a.ts", line: 3, outdated: false, author: "copilot-pull-request-reviewer", body: "Off by one", url: "u1", replies: 0, ...over });
const pr = (over: Partial<PrDetails> = {}) =>
  ({
    number: 7,
    state: "OPEN",
    threads: [],
    requested: [],
    checks: { state: "passing", total: 1, passed: 1, failed: [], pending: 0 },
    headOid: "c1",
    ...over,
  }) as PrDetails;
const failingCi = () => pr({ checks: { state: "failing", total: 2, passed: 1, failed: [{ name: "build", url: "https://ci/1" }], pending: 0 } });
const clean = { uncommitted: 0, ahead: 0, aheadBase: 0, behindBase: 0, pushed: true };
const ov = (id: string, p: PrDetails | null) => ({ id, progress: { done: 0, total: 0 }, todosOpen: 0, errors: [], repos: [{ name: "web", branch: "b", local: clean, pr: p } as RepoOverview] }) as FeatureOverview;

/** A world of fakes: features in a store, chats that stay idle, gh that only records, the log and the window as lists. */
function world(list: Feature[], overview: (id: string) => Promise<FeatureOverview>, more: Partial<ReviserDeps> = {}) {
  let features = list;
  const chats: Chat[] = [];
  const created: { featureId: string; agent?: string; repo?: string }[] = [];
  const handed: { featureId: string; repo: string; chatId: string; what: string; message: string }[] = [];
  const logs: string[] = [];
  const notes: { channel: string; payload: unknown }[] = [];
  const revisions: { featureId: string; state: Record<string, RevisionState> }[] = [];
  const asked: { path: string; pr: number }[] = [];
  const overviews: string[] = [];
  const piloted: string[] = [];
  let forgot = 0;
  const d: ReviserDeps = {
    features: () => features,
    overviewOf: (id) => {
      overviews.push(id);
      return overview(id);
    },
    revisionAllowed: () => ({ copilot: true, ci: true }),
    setRevisionState: (featureId, state) => {
      revisions.push({ featureId, state });
      features = features.map((f) => (f.id === featureId ? { ...f, revision: state } : f));
    },
    chats: {
      latest: (featureId, repo) => chats.filter((c) => c.featureId === featureId && c.repo === repo).at(-1),
      create: (featureId, agent, repo) => {
        created.push({ featureId, ...(agent ? { agent } : {}), ...(repo ? { repo } : {}) });
        const c = { id: `c${chats.length + 1}`, featureId, title: repo ?? "New chat", agent: agent ?? "claude", ...(repo ? { repo } : {}) } as Chat;
        chats.push(c);
        return { ok: true, value: c };
      },
      state: () => ({ running: false, waiting: false }),
    },
    github: { requestCopilotReview: async (path, n) => void asked.push({ path, pr: n }) },
    forgetPrs: () => void forgot++,
    handOver: async (f, r, chatId, what, message) => {
      handed.push({ featureId: f.id, repo: r.name, chatId, what, message });
      return { ok: true, value: undefined };
    },
    log: (folder, text) => void logs.push(`${folder}: ${text}`),
    notify: (channel, payload) => void notes.push({ channel, payload }),
    autopilot: async (id) => void piloted.push(id),
    ...more,
  };
  return { reviser: new Reviser(d), created, handed, logs, notes, revisions, asked, overviews, piloted, feature: (id: string) => features.find((f) => f.id === id)!, forgot: () => forgot };
}

test("a revision round: failing CI is handed to the repo's chat, the round recorded, logged and told to the window", async () => {
  const w = world([feature("a")], async (id) => ov(id, failingCi()));
  await w.reviser.tick();
  assert.deepEqual(w.created, [{ featureId: "a", repo: "web" }], "no repo chat yet: one is started");
  assert.deepEqual(w.handed, [{ featureId: "a", repo: "web", chatId: "c1", what: "fix the failing CI on PR #7", message: fixCiMessage([{ repo: "web", pr: 7, checks: [{ name: "build", url: "https://ci/1" }] }]) }]);
  assert.equal(w.revisions.length, 1);
  assert.equal(w.revisions[0].state.web.ci, 1);
  assert.equal(w.revisions[0].state.web.ciHead, "c1");
  const text = "web: CI fails on PR #7; asked its chat to fix it (revision 1 of 3).";
  assert.deepEqual(w.logs, [`/f/a: Revision: ${text}`]);
  assert.deepEqual(w.notes, [{ channel: "feature:revision", payload: { featureId: "a", station: "song-a", repo: "web", kind: "ci", text } }]);
  // The same commit next round: not handed over again.
  await w.reviser.tick();
  assert.equal(w.handed.length, 1);
});

test("a Copilot comment answered: its chat is handed it once per review, and Copilot is asked again after the push", async () => {
  let current = pr({ threads: [thread()], copilot: { verdict: "comments", summary: "", at: "t1", current: true } });
  const w = world([feature("a")], async (id) => ov(id, current));
  await w.reviser.tick();
  assert.deepEqual(w.created, [{ featureId: "a", repo: "web" }], "chats.create(f.id, undefined, repo)");
  assert.equal(w.handed.length, 1);
  assert.equal(w.handed[0].what, "answer Copilot's comments on PR #7");
  assert.equal(w.handed[0].message, copilotCommentsMessage(7, [thread()]));
  assert.match(w.logs[0], /Revision: web: Copilot left 1 unanswered comment on PR #7; asked its chat to answer them \(revision 1 of 3\)\./);

  // The same review again: nothing more is handed over (the chat is on it), and no chat is started again.
  await w.reviser.tick();
  assert.equal(w.handed.length, 1);
  assert.equal(w.created.length, 1);

  // The chat answered and pushed: Copilot is asked to look again, the cached PRs forgotten.
  current = pr({ headOid: "c2", threads: [thread({ replies: 1 })], copilot: { verdict: "comments", summary: "", at: "t1", current: false } });
  await w.reviser.tick();
  assert.deepEqual(w.asked, [{ path: "/f/a/web", pr: 7 }]);
  assert.equal(w.forgot(), 1);
  assert.equal(w.logs.at(-1), "/f/a: Revision: web: asked Copilot to review PR #7 again.");
  assert.equal(w.handed.length, 1);
});

test("a hung feature is skipped: the round ends within the timeout, the others go on, and it is not started again until it settles", async () => {
  let release!: (o: FeatureOverview) => void;
  const hung = new Promise<FeatureOverview>((r) => (release = r));
  const w = world([feature("a"), feature("b")], (id) => (id === "a" ? hung : Promise.resolve(ov(id, failingCi()))), { timeoutMs: 50 });
  const t0 = Date.now();
  await w.reviser.tick();
  assert.ok(Date.now() - t0 < 1_000, "the round did not wait for the hung feature");
  assert.deepEqual(w.handed.map((h) => h.featureId), ["b"], "the other feature's revision still ran");
  assert.ok(w.logs.some((l) => l.startsWith("/f/a: ") && /Revisions/.test(l) && /skipped until the next round/.test(l)), "the hung one is logged");

  await w.reviser.tick();
  assert.deepEqual(w.overviews.filter((id) => id === "a"), ["a"], "not started again while it hangs");

  release(ov("a", null));
  await hung;
  await new Promise((r) => setTimeout(r, 0));
  await w.reviser.tick();
  assert.deepEqual(w.overviews.filter((id) => id === "a"), ["a", "a"], "settled: taken on again");
});

test("autopilot's pass runs after the revisions, and its error is logged without stopping the round", async () => {
  const w = world([feature("a", { autopilot: { since: "t" } }), feature("b", { autopilot: { since: "t", goal: "review" } })], async (id) => ov(id, pr()), {
    autopilot: async (id) => {
      throw new Error(`gh broke for ${id}\nstack`);
    },
  });
  await w.reviser.tick();
  assert.deepEqual(w.logs, ["/f/a: Autopilot: gh broke for a (trying again)", "/f/b: Fight: gh broke for b (trying again)"]);
});

test("a feature with nothing to revise and no autopilot is not looked at; an archived one is skipped", async () => {
  const w = world([feature("a"), feature("b", { archived: true })], async (id) => ov(id, pr()), { revisionAllowed: () => ({ copilot: false, ci: false }) });
  await w.reviser.tick();
  assert.deepEqual(w.overviews, []);
});
