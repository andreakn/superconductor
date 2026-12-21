// Autopilot's runner (core/autopilot-run.ts): what core/autopilot.ts decides, carried out on fakes, as index.ts wires
// it to chats, gh, the features store, the log and the window.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chat } from "../src/shared/chat.ts";
import type { MergeMethod, PrDetails } from "../src/shared/github.ts";
import type { AutopilotState, AutoStep, Feature, FeatureOverview, RepoOverview, WishVerdict } from "../src/shared/types.ts";
import { AutopilotRun, type AutopilotRunDeps } from "../src/main/core/autopilot-run.ts";

const NOW = Date.parse("2026-11-15T12:00:00Z");
const long = new Date(NOW - 10 * 60_000).toISOString();
const pr = (over: Partial<PrDetails> = {}) =>
  ({
    number: 7,
    state: "OPEN",
    base: "main",
    mergeable: "MERGEABLE",
    mergeState: "CLEAN",
    threads: [],
    requested: [],
    changesRequested: [],
    checks: { state: "passing", total: 1, passed: 1, failed: [], pending: 0 },
    headOid: "c1",
    mergeMethods: ["squash"],
    copilot: { verdict: "approve", summary: "", at: long, current: true },
    ...over,
  }) as PrDetails;
const clean = { uncommitted: 0, ahead: 0, aheadBase: 1, behindBase: 0, pushed: true };
const ov = (p: PrDetails | null) => ({ id: "f", progress: { done: 0, total: 0 }, todosOpen: 0, errors: [], repos: [{ name: "web", branch: "b", local: clean, pr: p } as RepoOverview] }) as FeatureOverview;
/** On autopilot, its PRs asked for and seen long ago, its head verified (approved, low risk). */
const verified = (over: Partial<AutopilotState> = {}): AutopilotState => ({
  since: long,
  prsTurns: 0,
  seen: { web: long },
  verify: { web: { head: "c1", chatId: "v1", turns: 0, rounds: 0, done: { approved: true, risk: "low", summary: "fine", at: long } } },
  ...over,
});
const feature = (autopilot: AutopilotState | undefined) =>
  ({ id: "f", name: "song", folder: "/f", createdAt: "", archived: false, port: 45000, repos: [{ name: "web", source: "/w", path: "/f/web", branch: "b", baseRef: "origin/main", setup: "none" }], ...(autopilot ? { autopilot } : {}) }) as Feature;

function world(a: AutopilotState | undefined, current: () => PrDetails | null, more: Partial<AutopilotRunDeps> = {}) {
  let f = feature(a);
  const chats: Chat[] = [];
  const logs: string[] = [];
  const news: unknown[] = [];
  const merged: { path: string; pr: number; method: MergeMethod }[] = [];
  const taken: AutoStep[][] = [];
  const set: (AutopilotState | undefined)[] = [];
  const looks: boolean[] = [];
  let forgot = 0;
  const d: AutopilotRunDeps = {
    now: () => NOW,
    featureById: (id) => (id === f.id ? f : undefined),
    allChats: () => chats,
    overviewOf: async (_id, fresh) => {
      looks.push(Boolean(fresh));
      return ov(current());
    },
    chats: {
      latest: (featureId, repo) => chats.filter((c) => c.featureId === featureId && c.repo === repo).at(-1),
      create: (featureId, agent, repo) => {
        const c = { id: `c${chats.length + 1}`, featureId, title: "New chat", agent: agent ?? "claude", ...(repo ? { repo } : {}) } as Chat;
        chats.push(c);
        return { ok: true, value: c };
      },
      send: () => ({ ok: true, value: undefined }),
      state: () => ({ running: false, waiting: false, turns: 1 }),
      rename: () => {},
      configure: async () => {},
      waitingOn: () => undefined,
    },
    github: {
      markReady: async () => {},
      resolveThread: async () => {},
      requestCopilotReview: async () => {},
      merge: async (path, n, method) => void merged.push({ path, pr: n, method }),
    },
    forgetPrs: () => void forgot++,
    features: {
      setAutopilot: (_id, x) => {
        set.push(x);
        f = { ...f, autopilot: x };
      },
      markAutoTaken: (_id, steps) => void taken.push(steps),
      jiraOf: () => ({ subtasks: {} }),
    },
    subtasksBeforePrs: async () => {},
    handOver: async () => ({ ok: true, value: undefined }),
    centralChat: () => undefined,
    overlapsOf: () => [],
    maxMergeRisk: () => "low",
    prInstructions: () => undefined,
    verifierPick: () => undefined,
    qaSkill: () => undefined,
    log: (folder, text) => void logs.push(`${folder}: ${text}`),
    notify: (channel, payload) => void news.push({ channel, payload }),
    ...more,
  };
  return { run: new AutopilotRun(d), logs, news, merged, taken, set, looks, feature: () => f, forgot: () => forgot };
}

test("an autopilot merge: a cleared, verified PR is merged after a fresh look, recorded, and autopilot turns itself off", async () => {
  const w = world(verified(), () => pr());
  await w.run.run("f", ov(pr()));
  assert.deepEqual(w.looks, [true], "merging is never done on cached PRs: needsFreshLook fetched afresh");
  assert.deepEqual(w.merged, [{ path: "/f/web", pr: 7, method: "squash" }]);
  assert.deepEqual(w.taken.at(-1), ["merge"]);
  assert.deepEqual(w.set, [undefined], "autopilot off");
  assert.equal(w.feature().autopilot, undefined);
  assert.ok(w.forgot() >= 1);
  assert.deepEqual(w.logs, ["/f: Autopilot: merged web's PR #7 (squash).", "/f: Autopilot: landed: merged web #7."]);
  assert.deepEqual(w.news, [{ channel: "autopilot:news", payload: { featureId: "f", text: "landed: merged web #7.", landed: true } }]);
});

test("with fresh=true it merges at once, without another look", async () => {
  const w = world(verified(), () => pr());
  await w.run.run("f", ov(pr()), true);
  assert.deepEqual(w.looks, []);
  assert.equal(w.merged.length, 1);
});

test("a merge that fails hands control back to you and leaves autopilot off", async () => {
  const w = world(verified(), () => pr(), {
    github: {
      markReady: async () => {},
      resolveThread: async () => {},
      requestCopilotReview: async () => {},
      merge: async () => {
        throw new Error("Pull request is not mergeable\ngh: exit 1");
      },
    },
  });
  await w.run.run("f", ov(pr()), true);
  assert.deepEqual(w.set, [undefined]);
  assert.equal(w.feature().autopilot, undefined);
  assert.ok(!w.taken.some((t) => t.includes("merge")), "the merge is not recorded as taken");
  const text = "handed control back to you: merging web's PR #7 failed: Pull request is not mergeable";
  assert.deepEqual(w.logs, [`/f: Autopilot: ${text}`]);
  assert.deepEqual(w.news, [{ channel: "autopilot:news", payload: { featureId: "f", text, landed: false } }]);
});

test("a feature not on autopilot (or archived) is left alone", async () => {
  const w = world(undefined, () => pr());
  await w.run.run("f", ov(pr()), true);
  assert.deepEqual([w.merged, w.set, w.logs], [[], [], []]);
});

test("a verifier's verdict is kept in the autopilot state and logged; another chat's is not autopilot's", () => {
  const w = world(verified({ verify: { web: { head: "c1", chatId: "v1", turns: 0, rounds: 0 } } }), () => pr());
  const PASS = { grade: "pass" as const, note: "ok" };
  const v: WishVerdict = { kind: "verification", approved: true, summary: "fine", risk: "low", riskReason: "small", rubric: { requirements: PASS, builds: PASS, tests: PASS, coverage: PASS, testQuality: PASS, codeQuality: PASS, scope: PASS, recorded: PASS } };
  assert.equal(w.run.verdict("f", "other", v), undefined);
  assert.equal(w.run.verdict("f", undefined, v), undefined);
  assert.match(w.run.verdict("f", "v1", v) ?? "", /^Recorded\./);
  assert.equal(w.feature().autopilot?.verify?.web.done?.approved, true);
  assert.deepEqual(w.logs, ["/f: Autopilot: the verifier of web says approved, low merge risk (small): fine"]);
});
