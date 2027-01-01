// Unsupervised work on a wishlist: which wishes start, and a wish's way from triage to merged (or to the
// user), with every outside thing (gh, chats, features, GitHub's PR) faked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Ask, describeAsk } from "../src/shared/asks.ts";
import type { Chat } from "../src/shared/chat.ts";
import type { PrDetails } from "../src/shared/github.ts";
import type { Feature, MergeShadow, UnsupervisedSettings, VerdictRecord, Wish, WishAgents, WishRun, WishStage } from "../src/shared/types.ts";
import { agentsFor, answerComment, answersSince, backoffMs, chatAnswerComment, FROM_CHAT, MAX_ATTEMPTS, mayTake, mergeReadiness, needsBaseMerge, nextConflictCount, pickWishes, retryPrompt, STALL_MS, Supervisor, type SupervisorDeps, waitsForUser, type WishIssue, workedMs } from "../src/main/core/supervisor.ts";
import { stageOf } from "../src/main/core/wishes.ts";
import { WISH_STAGE_LABELS } from "../src/shared/types.ts";
import { WISH_CHAT_TITLE } from "../src/shared/wishchat.ts";
import { verifierPageLines } from "../src/shared/verdict.ts";
import { parseCard, parseClaimMetadata, tsToNumber } from "../src/shared/commissions.ts";
import { Commissions } from "../src/main/core/commissions.ts";
import { fakeSlack } from "./fakeslack.ts";
import type { TakeoverEvidence } from "../src/main/core/wishes.ts";
import { type Claim, holderOf, type InstanceIdentity } from "../src/shared/claims.ts";

const wish = (number: number, repo = "web", stage: WishStage = "new", createdAt = `2026-11-0${number}T00:00:00Z`) => ({ repo, number, title: `Wish ${number}`, body: "Do it", url: `u${number}`, labels: [], createdAt, author: "me", stage, trusted: true });

test("new wishes start oldest first, within the orchestra's and each repo's limits", () => {
  const o = { line: "chn", settings: { enabled: true, parallel: 2 }, repos: [{ name: "web", path: "/w", parallel: 1 }, { name: "api", path: "/a" }] };
  assert.deepEqual(pickWishes(o, [wish(3, "api"), wish(1), wish(2)], []).map((w) => w.number), [1, 3], "web only one at a time");
  const running = [{ key: "api#9", repo: "api", line: "chn", stage: "implementing" } as WishRun];
  assert.deepEqual(pickWishes(o, [wish(1), wish(2, "api")], running).map((w) => w.number), [1], "one slot left");
  assert.deepEqual(pickWishes(o, [wish(1, "web", "needs-human"), wish(2, "web", "planned")], []), [], "only new ones");
  assert.deepEqual(pickWishes(o, [wish(1)], [{ key: "web#1", line: "chn", stage: "needs-human" } as WishRun]), [], "one it already knows (paused) is not started again");
});

test("a merged run of an older issue with the same number does not keep the new issue from starting", () => {
  const o = { line: "chn", settings: { enabled: true, parallel: 2 }, repos: [{ name: "web", path: "/w" }] };
  const w = wish(1, "web", "new", "2026-12-20T09:19:03Z");
  const stale = { key: "web#1", line: "chn", stage: "merged", startedAt: "2026-11-19T12:43:42Z" } as WishRun;
  assert.deepEqual(pickWishes(o, [w], [stale]).map((x) => x.number), [1], "the run began before the issue did");
  const own = { ...stale, startedAt: "2026-12-20T10:00:00Z" } as WishRun;
  assert.deepEqual(pickWishes(o, [w], [own]), [], "its own run still keeps it from starting again");
});

/** What an approving verifier gives besides its words: every criterion passed, low risk. */
const PASS = { grade: "pass" as const, note: "checked" };
/** What done means for the wishes triaged here (a ready triage gives it), and its grade in an approval. */
const DONE = ["It works: npm test passes"];
const GOOD = {
  rubric: { requirements: PASS, builds: PASS, tests: PASS, coverage: PASS, testQuality: PASS, codeQuality: PASS, scope: PASS, recorded: PASS },
  risk: "low" as const,
  riskReason: "small and tested",
  done: [{ item: DONE[0], grade: "pass" as const, note: "ran npm test" }],
};

const pr = (over: Partial<PrDetails> = {}): PrDetails =>
  ({ number: 12, headOid: "abc123", state: "OPEN", base: "main", mergeable: "MERGEABLE", mergeState: "CLEAN", checks: { state: "passing", total: 2, passed: 2, failed: [], pending: 0 }, requested: [], threads: [], mergeMethods: ["squash", "merge"], ...over }) as PrDetails;

test("needsBaseMerge and nextConflictCount: only consecutive failures count", () => {
  assert.equal(needsBaseMerge(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" })), true);
  assert.equal(needsBaseMerge(pr({ mergeState: "BEHIND" })), true);
  assert.equal(needsBaseMerge(pr()), false);
  assert.equal(nextConflictCount(1, pr({ mergeState: "DIRTY" })), 2, "still needs the base: one more failed try");
  assert.equal(nextConflictCount(0, pr({ mergeState: "BEHIND" })), 1);
  assert.equal(nextConflictCount(2, pr()), 0, "seen clean: starts afresh");
  assert.equal(nextConflictCount(2, pr({ mergeable: "UNKNOWN", mergeState: "UNKNOWN" })), 2, "not known yet: unchanged");
  assert.equal(nextConflictCount(2, pr({ state: "CLOSED" })), 2);
});

test("a PR is merged only when GitHub says CLEAN, CI ran and passed, Copilot is done, 15 s have passed, and it is the commit the verifier approved", () => {
  const t = 1_000_000;
  assert.deepEqual(mergeReadiness(pr(), t, t + 16_000, "abc123"), { merge: true, how: "CI passed" });
  assert.equal(mergeReadiness(pr(), t, t + 5_000, "abc123").merge, false, "too soon");
  const noCi = { checks: { state: "none" as const, total: 0, passed: 0, failed: [], pending: 0 }, headOid: "abc123" };
  assert.equal((mergeReadiness(pr(noCi), t, t + 60_000, "abc123") as { wait?: string }).wait, "giving CI time to start");
  const merged = mergeReadiness(pr(noCi), t, t + 3 * 60_000, "abc123");
  assert.ok(merged.merge && /verifier's build/.test(merged.how ?? ""), "no CI on PRs: merged on the verified commit");
  assert.equal((mergeReadiness(pr({ checks: { state: "pending", total: 2, passed: 1, failed: [], pending: 1 } }), t, t + 60_000, "abc123") as { wait?: string }).wait, "checks running");
  assert.equal(mergeReadiness(pr({ requested: ["Copilot"] }), t, t + 60_000, "abc123").merge, false);
  assert.equal(mergeReadiness(pr({ threads: [{ path: "a", line: 1, outdated: false, author: "copilot-pull-request-reviewer", body: "x", url: "", replies: 0 }] }), t, t + 60_000, "abc123").merge, false);
  assert.equal(mergeReadiness(pr({ mergeState: "BLOCKED" }), t, t + 60_000, "abc123").merge, false);
  assert.match(String((mergeReadiness(pr({ mergeState: "BEHIND" }), t, t + 60_000, "abc123") as { wait?: string }).wait), /behind/, "behind its base: says so");
  assert.match(String((mergeReadiness(pr({ headOid: undefined }), t, t + 60_000, "abc123") as { wait?: string }).wait), /which commit/, "no head to compare: waits");
});

test("a PR whose head moved after the verifier approved it is verified again on the delta, with or without CI", () => {
  const t = 1_000_000;
  const noCi = { checks: { state: "none" as const, total: 0, passed: 0, failed: [], pending: 0 } };
  assert.deepEqual(mergeReadiness(pr({ headOid: "def456" }), t, t + 60_000, "abc123"), { merge: false, reverify: { from: "abc123" } }, "CI green is not enough: a revision pushed after the approval");
  assert.deepEqual(mergeReadiness(pr({ ...noCi, headOid: "def456" }), t, t + 3 * 60_000, "abc123"), { merge: false, reverify: { from: "abc123" } }, "no CI: the same");
  assert.deepEqual(mergeReadiness(pr(), t, t + 60_000), { merge: false, reverify: {} }, "never approved: all of it");
  // Nothing is re-verified while something else is still being settled: one round per batch of pushes.
  assert.equal((mergeReadiness(pr({ headOid: "def456", checks: { state: "pending", total: 2, passed: 1, failed: [], pending: 1 } }), t, t + 60_000, "abc123") as { wait?: string }).wait, "checks running");
  assert.equal((mergeReadiness(pr({ headOid: "def456", requested: ["Copilot"] }), t, t + 60_000, "abc123") as { wait?: string }).wait, "Copilot is reviewing");
});

test("only risk up to the orchestra's highest is merged by itself; above it, a person is told why", () => {
  const t = 1_000_000;
  const at = (risk: "low" | "medium" | "high" | undefined, max: "low" | "medium" | "high" | undefined, reason?: string) => mergeReadiness(pr(), t, t + 60_000, "abc123", {}, { risk, max, reason });
  assert.equal(at("low", "low").merge, true);
  assert.equal(at("low", undefined).merge, true, "default: low");
  assert.equal(at("medium", "medium").merge, true);
  assert.equal(at("high", "medium").merge, false);
  const held = at("medium", "low", "touches the claims") as { hold?: string };
  assert.match(held.hold ?? "", /Medium merge risk \(touches the claims\)/);
  assert.match(held.hold ?? "", /only .*Low.* or below is merged without you/);
  assert.match(String((at(undefined, "high") as { hold?: string }).hold), /no merge risk was given/, "never graded: fail closed, even where high is allowed");
});

/** Issue #1 as GitHub has it: shared by the instances of a test (its labels and its claim comments). */
export type FakeIssue = { labels: string[]; claims: Claim[]; nextId: number };
export const fakeIssue = (): FakeIssue => ({ labels: ["wish"], claims: [], nextId: 100 });
const clock = { now: Date.parse("2026-11-14T10:00:00Z") };

/** A world of fakes: one orchestra, one repo, chats that do nothing until told; `as`: this instance, on a shared issue and clock. */
function world(
  settings: UnsupervisedSettings = { enabled: true, maxRounds: 2 },
  agents: { repo?: WishAgents; wish?: WishAgents } = {},
  as: { me?: Partial<InstanceIdentity>; issue?: FakeIssue; repoNeeds?: string[]; shared?: boolean; list?: () => Wish[]; untrustedIssue?: boolean; evidence?: Partial<TakeoverEvidence>; shadows?: Record<string, MergeShadow | undefined> } = {},
) {
  if (!as.shared) clock.now = Date.parse("2026-11-14T10:00:00Z");
  const issue = as.issue ?? fakeIssue();
  const me: InstanceIdentity = { name: "pc", tags: ["windows"], staleAfterMs: 2 * 3_600_000, ...as.me };
  let runs: WishRun[] = [];
  const comments: string[] = [];
  const stages: WishStage[] = [];
  const sent: { chat: string; text: string }[] = [];
  const chats: (Chat & { turns: number; running: boolean; waiting?: string | Ask; lastText?: string; quota?: boolean; lastEventAt?: number })[] = [];
  let baseMerged = true;
  let feature: Feature | undefined;
  let thePr: PrDetails | null = null;
  /** What GitHub says of the PR by its number (prState): a wish whose feature is gone asks it. */
  let prStateNow: string | Error = "OPEN";
  const merged: number[] = [];
  const configured: { chat: string; model?: string; effort?: string }[] = [];
  const paused: string[] = [];
  const logs: string[] = [];
  const resumed: string[] = [];
  const followed: string[] = [];
  const shadows: Record<string, MergeShadow | undefined> = as.shadows ?? {};
  const verdicts: VerdictRecord[] = [];
  const notes: string[] = [];
  let issueOpen = true;
  const d: SupervisorDeps = {
    now: () => clock.now,
    me: () => me,
    repoNeeds: () => as.repoNeeds ?? [],
    runs: () => runs,
    saveRuns: (fn) => void (runs = fn(runs)),
    orchestras: () => [{ line: "chn", settings, repos: [{ name: "web", path: "/w" }] }],
    settingsOf: () => settings,
    repoPath: () => "/w",
    repoAgents: () => agents.repo,
    listWishes: async () => {
      if (as.list) return as.list();
      const claim = holderOf(issue.claims);
      return [{ ...wish(1), labels: [...issue.labels], stage: stageOf(issue.labels), ...(claim ? { claim } : {}) }];
    },
    issue: {
      comment: async (_p, _n, body) => void comments.push(body),
      setStage: async (_p, _n, s) => {
        stages.push(s);
        issue.labels = [...issue.labels.filter((l) => !l.startsWith("sc:") || l.startsWith("sc:by:") || l.startsWith("sc:on:")), ...(s === "new" ? [] : [WISH_STAGE_LABELS[s].label])];
      },
      labels: async () => issue.labels,
      claims: async () => [...issue.claims],
      audit: async () => ({ stage: stageOf(issue.labels), hasPlanComment: false, hasBranch: false, prState: "none" as const, ...as.evidence }),
      claim: async (_p, _n, c) => {
        const id = issue.nextId++;
        issue.claims.push({ id, ...c });
        return id;
      },
      beat: async (_p, id, c) => {
        const i = issue.claims.findIndex((x) => x.id === id);
        if (i < 0) throw new Error("HTTP 404");
        issue.claims[i] = { id, ...c };
      },
      unclaim: async (_p, id) => void (issue.claims = issue.claims.filter((x) => x.id !== id)),
      setHolder: async (_p, _n, by) => void (issue.labels = [...issue.labels.filter((l) => !l.startsWith("sc:by:")), ...(by ? [`sc:by:${by}`] : [])]),
      addNeeds: async (_p, _n, tags) => void (issue.labels = [...new Set([...issue.labels, ...tags.map((t) => `sc:on:${t}`)])]),
      open: async () => issueOpen,
      view: async () => ({ title: "Wish 1", body: "Do it", comments: comments.map((body) => ({ author: "sc", body })), trusted: !as.untrustedIssue, ...(as.untrustedIssue ? { untrustedWhy: "edited by mallory" } : {}), ...(agents.wish ? { agents: agents.wish } : {}) }),
    },
    createFeature: async (input) => {
      feature = { id: "f1", name: "song", folder: "/tmp/f", createdAt: "", archived: false, port: 1, repos: [{ name: "web", source: "/w", path: "/tmp/f/web", branch: "b", baseRef: "origin/main", setup: "none" }], wish: input.wish } as Feature;
      return { ok: true, value: feature };
    },
    feature: () => feature,
    chat: {
      create: (featureId, agent) => {
        const c = { id: `c${chats.length + 1}`, featureId, title: "New chat", agent: agent ?? "claude", turns: 0, running: false } as Chat & { turns: number; running: boolean };
        chats.push(c);
        return { ok: true, value: c };
      },
      configure: async (chat, patch) => void configured.push({ chat, ...patch }),
      send: (chat, text) => {
        sent.push({ chat, text });
        const c = chats.find((x) => x.id === chat)!;
        c.running = true;
        return { ok: true, value: undefined };
      },
      rename: (id, title) => void (chats.find((x) => x.id === id)!.title = title),
      state: (id) => {
        const c = chats.find((x) => x.id === id)!;
        return { running: c.running, waiting: Boolean(c.waiting), turns: c.turns, ...(c.lastText ? { lastText: c.lastText } : {}), ...(c.quota ? { quota: true } : {}), ...(c.lastEventAt !== undefined ? { lastEventAt: c.lastEventAt } : {}) };
      },
      waitingOn: (id) => {
        const c = chats.find((x) => x.id === id);
        const w = c?.waiting;
        if (!c || !w) return undefined;
        return { ...(typeof w === "string" ? { short: w, detail: `asks: ${w}` } : w), title: `web · ${c.title}` };
      },
      main: () => chats.filter((c) => !WISH_CHAT_TITLE.test(c.title)).at(-1),
      interrupt: async () => {},
    },
    pr: async () => thePr,
    prState: async () => {
      if (prStateNow instanceof Error) throw prStateNow;
      return prStateNow;
    },
    head: async () => "abc123",
    isAncestor: async () => baseMerged,
    merge: async (_p, n) => void merged.push(n),
    prMessage: () => "Open the PR. Closes #1",
    pause: (id) => void paused.push(id),
    stageChanged: (id, stage) => void followed.push(`${id}:${stage}`),
    resume: (id) => void resumed.push(id),
    log: (_f, text) => void logs.push(text),
    notify: (text) => void notes.push(text),
    shadow: (line) => shadows[line],
    setShadow: (line, s) => void (shadows[line] = s),
    logVerdict: (rec) => void verdicts.push(rec),
  };
  /** A chat finishes its turn. */
  const finish = (title: string | RegExp) => {
    const c = chats.filter((x) => (typeof title === "string" ? x.title === title : title.test(x.title))).at(-1)!;
    c.running = false;
    c.turns++;
    return c;
  };
  return {
    s: new Supervisor(d),
    runs: () => runs,
    comments,
    stages,
    sent,
    chats,
    configured,
    finish,
    merged,
    tick: (ms = 1000) => ((clock.now += ms), undefined),
    setPr: (p: PrDetails | null) => void (thePr = p),
    setPrState: (v: string | Error) => void (prStateNow = v),
    /** Its feature is gone (archived by itself, and forgotten). */
    dropFeature: () => void (feature = undefined),
    /** Whether the implementer's worktree has origin/<base> in its history (false: it aborted the merge). */
    setBaseMerged: (v: boolean) => void (baseMerged = v),
    setLabels: (l: string[]) => void (issue.labels = l),
    issue,
    paused,
    logs,
    resumed,
    followed,
    shadows,
    verdicts,
    notes,
    setIssueOpen: (v: boolean) => void (issueOpen = v),
    d,
  };
}

/** The reproducer answers for each fix it was given (reproduced, or as `found` says, in order) and ends its turn; the next tick acts on it. */
async function reproduce(w: ReturnType<typeof world>, found: boolean | boolean[] = true): Promise<void> {
  const r = w.runs()[0];
  assert.ok(r.reproducing, "a reproduction is under way");
  const fixes = r.reproducing.verdict.fixes ?? [];
  const chat = w.chats.find((c) => c.id === r.reproducing!.chatId)!;
  const findings = fixes.map((fix, i) => ({ fix, reproduced: Array.isArray(found) ? found[i] : found, note: `checked ${i + 1}` }));
  assert.match(w.s.verdict("f1", chat.id, { kind: "reproduction", findings }), /Recorded/);
  w.finish(chat.title);
  await w.s.tick();
}

test("a wish goes triage → implement → verify (a round of fixes) → PR → merged, every step on its issue", async () => {
  const w = world();
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging");
  assert.match(w.sent[0].text, /TriageVerdict/);
  const triage = w.chats.find((c) => c.title === "Triage")!;
  assert.match(w.s.verdict("f1", "nope", { kind: "triage", ready: true, plan: "x", done: DONE }), /Only the triage chat/, "only its own chat");
  assert.match(w.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "1. Add it. 2. npm test", done: DONE }), /Recorded/);
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.match(w.comments.at(-1)!, /plan/);
  const main = w.chats.find((c) => c.title === "New chat")!;
  assert.match(w.sent.at(-1)!.text, /1\. Add it/);

  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing", "still working");
  w.finish("New chat");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "verifying");
  const verify1 = w.chats.find((c) => c.title === "Verify 1")!;
  assert.match(w.sent.at(-1)!.text, /GetWorkspaceDiff[\s\S]*VerificationVerdict/);

  w.s.verdict("f1", verify1.id, { kind: "verification", approved: false, summary: "Tests fail", fixes: ["[Tests pass] Fix the null case"], ...GOOD });
  w.finish("Verify 1");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "verifying", "the fixes are reproduced first");
  assert.ok(w.chats.find((c) => c.title === "Reproduce 1"));
  await reproduce(w);
  assert.equal(w.runs()[0].stage, "implementing");
  assert.equal(w.runs()[0].rounds, 1);
  assert.match(w.sent.at(-1)!.text, /Fix the null case/);
  assert.equal(w.sent.at(-1)!.chat, main.id, "the same implementer fixes it");

  w.finish("New chat");
  await w.s.tick();
  const verify2 = w.chats.find((c) => c.title === "Verify 2")!;
  assert.ok(verify2, "a fresh verifier each round");
  w.s.verdict("f1", verify2.id, { kind: "verification", approved: true, ...GOOD, summary: "Builds, tests pass, does it" });
  w.finish("Verify 2");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr");
  assert.match(w.sent.at(-1)!.text, /Closes #1/);

  w.finish("New chat"); // it opened the PR
  w.setPr(pr());
  await w.s.tick();
  assert.deepEqual(w.merged, [], "not within 15 s of the PR");
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
  assert.equal(w.runs()[0].stage, "merged");
  assert.deepEqual(w.stages, ["triaging", "implementing", "verifying", "implementing", "verifying", "pr", "merged"]);
  // Its feature's status follows each stage change (the first, triaging, is where a new feature starts: planning).
  assert.deepEqual(w.followed, ["f1:implementing", "f1:verifying", "f1:implementing", "f1:verifying", "f1:pr", "f1:merged"]);
});

test("who triages and who verifies: the wish's pick, else the repo's, else the orchestra's, each role on its own", () => {
  const o: WishAgents = { triage: { agent: "copilot" }, verifier: { agent: "claude", model: "opus" } };
  assert.deepEqual(agentsFor(undefined, undefined, undefined), {}, "none: the built-in default (Claude)");
  assert.deepEqual(agentsFor(o, undefined, undefined), o, "the orchestra's");
  assert.deepEqual(agentsFor(o, { verifier: { agent: "local:titan", model: "qwen" } }, undefined), { triage: { agent: "copilot" }, verifier: { agent: "local:titan", model: "qwen" } }, "the repo's verifier, the orchestra's triage");
  assert.deepEqual(
    agentsFor(o, { verifier: { agent: "local:titan" }, triage: { agent: "claude", model: "haiku" } }, { triage: { agent: "copilot", model: "gpt-5" } }),
    { triage: { agent: "copilot", model: "gpt-5" }, verifier: { agent: "local:titan" } },
    "the wish's triage over the repo's; the repo's verifier",
  );
  assert.deepEqual(agentsFor({}, {}, { verifier: { agent: "copilot" } }), { verifier: { agent: "copilot" } }, "only the wish names one");
});

test("the triage and verify chats get the resolved agent and model", async () => {
  const w = world(
    { enabled: true, maxRounds: 2, triage: { agent: "claude", model: "sonnet" }, verifier: { agent: "claude", model: "opus", effort: "high" } },
    { repo: { verifier: { agent: "copilot", model: "gpt-5" } }, wish: { triage: { agent: "local:titan", model: "qwen" } } },
  );
  await w.s.tick();
  const triage = w.chats.find((c) => c.title === "Triage")!;
  assert.equal(triage.agent, "local:titan", "the wish's triage");
  assert.deepEqual(w.configured.find((c) => c.chat === triage.id), { chat: triage.id, model: "qwen" });
  w.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "Do it", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  const verify = w.chats.find((c) => c.title === "Verify 1")!;
  assert.equal(verify.agent, "copilot", "the repo's verifier over the orchestra's");
  assert.deepEqual(w.configured.find((c) => c.chat === verify.id), { chat: verify.id, model: "gpt-5" });

  const plain = world({ enabled: true, verifier: { agent: "copilot" } });
  await plain.s.tick();
  assert.equal(plain.chats.find((c) => c.title === "Triage")!.agent, "claude", "nothing set: Claude");
  assert.deepEqual(plain.configured, [], "nor a model");
});

test("a wish not specified well enough goes back with questions, and carries on once the user removes sc:needs-human", async () => {
  const w = world();
  await w.s.tick();
  const triage = w.chats.find((c) => c.title === "Triage")!;
  w.s.verdict("f1", triage.id, { kind: "triage", ready: false, questions: ["Which page?"] });
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.match(w.comments.at(-1)!, /Which page\?/);
  w.setLabels(["wish", "sc:needs-human"]);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human", "still waiting for the user");
  w.setLabels(["wish"]);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging");
  assert.match(w.sent.at(-1)!.text, /The user has answered/);
  assert.equal(w.sent.at(-1)!.chat, triage.id, "in the same feature and triage chat");
});

test("it asks the user when verification fails the last round, the implementer asks something, or a step ends without a verdict twice", async () => {
  const w = world({ enabled: true, maxRounds: 1 });
  await w.s.tick();
  const triage = w.chats.find((c) => c.title === "Triage")!;
  w.finish("Triage");
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /Give your verdict/, "asked once more");
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.match(w.comments.at(-1)!, /without a verdict/);
  void triage;

  const w2 = world({ enabled: true, maxRounds: 1 });
  await w2.s.tick();
  w2.s.verdict("f1", w2.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w2.finish("Triage");
  await w2.s.tick();
  w2.chats.find((c) => c.title === "New chat")!.waiting = "Which colour?";
  await w2.s.tick();
  assert.equal(w2.runs()[0].stage, "needs-human");
  assert.match(w2.comments.at(-1)!, /Which colour\?/);

  const w3 = world({ enabled: true, maxRounds: 1 });
  await w3.s.tick();
  w3.s.verdict("f1", w3.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w3.finish("Triage");
  await w3.s.tick();
  w3.finish("New chat");
  await w3.s.tick();
  w3.s.verdict("f1", w3.chats.find((c) => c.title === "Verify 1")!.id, { kind: "verification", approved: false, summary: "Wrong" });
  w3.finish("Verify 1");
  await w3.s.tick();
  await reproduce(w3); // its done item, ungraded, counts as failed: a fix to reproduce
  assert.equal(w3.runs()[0].stage, "needs-human");
  assert.match(w3.comments.at(-1)!, /Not verified after 1 round/);
});

test("what a wish waits for is kept in words, for 🔁 and the Wishlist", async () => {
  const w = world();
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  await w.s.tick();
  assert.equal(w.runs()[0].waitingFor, "the implementer", "what it waits for, in words");
});

test("a wish feature without a run (lost on a restart) gets its run back, paused for the user, never a second feature", async () => {
  const w = world();
  const lostFeature = { id: "f9", name: "x", title: "#4 Better clicks", folder: "/f", createdAt: "", archived: false, port: 1, repos: [], line: "chn", wish: { repo: "web", number: 4, url: "u4" } } as unknown as Feature;
  assert.equal(w.s.restore([lostFeature], () => "t1"), 1);
  const r = w.runs().find((x) => x.key === "web#4")!;
  assert.equal(r.stage, "needs-human");
  assert.equal(r.featureId, "f9");
  assert.equal(r.title, "Better clicks");
  assert.equal(w.s.restore([lostFeature], () => "t1"), 0, "once");
});

test("state survives a restart, wish runs included", async () => {
  const { Store } = await import("../src/main/core/store.ts");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const file = join(mkdtempSync(join(tmpdir(), "superconductor-store-")), "state.json");
  new Store(file).update((s) => ({ ...s, wishRuns: [{ key: "web#1" } as WishRun], releaseNews: ["f:prod"] }));
  const again = new Store(file).get();
  assert.equal(again.wishRuns?.[0].key, "web#1");
  assert.deepEqual(again.releaseNews, ["f:prod"]);
});

test("a PR that conflicts with its base is resolved by the implementer, verified again, pushed to the same PR, then merged", async () => {
  const w = world();
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify 1")!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish("Verify 1");
  await w.s.tick();
  w.finish("New chat"); // opened the PR
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.equal(w.runs()[0].conflicts, 1);
  assert.match(w.sent.at(-1)!.text, /git merge origin\/main/);
  assert.match(w.comments.at(-1)!, /conflicts with `main`/);

  w.finish("New chat");
  await w.s.tick();
  const verify2 = w.chats.find((c) => c.title === "Verify merge 1")!;
  assert.match(w.sent.at(-1)!.text, /show --cc/, "the verifier looks at the resolution");
  w.s.verdict("f1", verify2.id, { kind: "verification", approved: true, ...GOOD, summary: "resolution keeps both" });
  w.finish("Verify merge 1");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr");
  assert.match(w.sent.at(-1)!.text, /Push your commits to PR #12/, "pushed to the PR that is open, not a new one");

  w.setPr(pr());
  await w.s.tick();
  assert.deepEqual(w.merged, [], "still pushing");
  w.finish("New chat");
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
});

test("conflicts that keep coming back go to the user after 3 attempts", async () => {
  const w = world();
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify 1")!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish("Verify 1");
  await w.s.tick();
  w.finish("New chat");
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  for (let round = 2; round <= 4; round++) {
    await w.s.tick(); // asks to resolve
    w.finish("New chat");
    await w.s.tick(); // verifies
    w.s.verdict("f1", w.chats.find((c) => c.title === `Verify merge ${round - 1}`)!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
    w.finish(`Verify merge ${round - 1}`);
    await w.s.tick(); // asks to push
    w.finish("New chat");
  }
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.match(w.comments.at(-1)!, /still conflicts with main after 3 consecutive attempts/);
});

// Drives a world to a PR that is open (implemented, verified, PR opened), ready for a conflict to appear.
const toOpenPr = async (w: ReturnType<typeof world>) => {
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify 1")!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish("Verify 1");
  await w.s.tick();
  w.finish("New chat"); // opened the PR
};
// One successful resolution: the implementer merges, it is verified (the merge's own short round), pushed.
const resolve = async (w: ReturnType<typeof world>, attempt = 1) => {
  await w.s.tick(); // asks to resolve
  w.finish("New chat");
  await w.s.tick(); // verifies
  w.s.verdict("f1", w.chats.filter((c) => c.title === `Verify merge ${attempt}`).at(-1)!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish(`Verify merge ${attempt}`);
  await w.s.tick(); // asks to push
  w.finish("New chat");
};

test("a resolution that cleared the conflict resets the count: later conflicts get 3 fresh tries and never stop the wish", async () => {
  const w = world();
  await toOpenPr(w);
  for (let i = 1; i <= 5; i++) {
    w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
    await w.s.tick();
    assert.equal(w.runs()[0].stage, "implementing", `conflict ${i} is resolved, not escalated`);
    assert.equal(w.runs()[0].conflicts, 1, "attempt 1 of 3 each time");
    assert.match(w.comments.at(-1)!, /attempt 1 of 3/);
    await resolve(w);
    w.setPr(pr()); // the push cleared it
    await w.s.tick();
    assert.equal(w.runs()[0].conflicts, 0, "seen clean after the push");
  }
  assert.equal(w.runs()[0].stage, "pr");
  assert.deepEqual(w.merged, []);
});

test("a PR that is behind its base is brought up to date like a conflict, then merged", async () => {
  const w = world();
  await toOpenPr(w);
  w.setPr(pr({ mergeState: "BEHIND" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.equal(w.runs()[0].conflicts, 1);
  assert.match(w.sent.at(-1)!.text, /git merge origin\/main/);
  assert.match(w.sent.at(-1)!.text, /behind/);
  assert.match(w.sent.at(-1)!.text, /git merge --abort/);
  assert.match(w.comments.at(-1)!, /is behind `main`/);

  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify merge 1")!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish("Verify merge 1");
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /Push your commits to PR #12/);
  w.setPr(pr());
  await w.s.tick();
  w.finish("New chat");
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
});

test("after a conflict, the verifier checks only the merge: show --cc against the PR's earlier head, the build and the tests", async () => {
  const w = world();
  await toOpenPr(w);
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY", headOid: "old111" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.match(w.sent.at(-1)!.text, /ask the user only for a product decision[^;]*; otherwise resolve, build, test and commit the merge/);
  assert.equal(w.runs()[0].conflictFrom, "old111", "the head before the merge is kept");
  assert.equal(w.runs()[0].conflictBase, "main");

  w.finish("New chat");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "verifying");
  const v = w.chats.find((c) => c.title === "Verify merge 1")!;
  const msg = w.sent.at(-1)!;
  assert.equal(msg.chat, v.id);
  assert.match(msg.text, /show --cc/);
  assert.match(msg.text, /diff old111\.\.HEAD/, "the merge is diffed against the earlier head");
  assert.match(msg.text, /PR #12 is open/);
  assert.match(msg.text, /build and the tests/);
  assert.match(msg.text, /VerificationVerdict/);
  assert.doesNotMatch(msg.text, /not pushed/);
  assert.doesNotMatch(msg.text, /GetWorkspaceDiff/, "not the whole wish again");

  w.s.verdict("f1", v.id, { kind: "verification", approved: true, ...GOOD, summary: "both sides kept" });
  w.finish("Verify merge 1");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr");
  assert.match(w.comments.at(-1)!, /Verified\*\* \(the merge of `main`/);
  assert.equal(w.runs()[0].afterConflicts, false);
  assert.equal(w.runs()[0].conflictFrom, undefined, "cleared once the merge is approved");
});

test("rounds on a conflict resolution never use up maxRounds; 3 failed ones go to the user", async () => {
  const w = world({ enabled: true, maxRounds: 2 });
  await toOpenPr(w);
  assert.equal(w.runs()[0].rounds, 1, "one round left of the wish's own");
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify merge 1")!.id, { kind: "verification", approved: false, summary: "The merge dropped the new flag", fixes: ["Bring back the flag from main"] });
  w.finish("Verify merge 1");
  await w.s.tick();
  await reproduce(w);
  assert.equal(w.runs()[0].stage, "implementing", "back to the implementer, not escalated");
  assert.equal(w.runs()[0].rounds, 1, "rounds unchanged");
  assert.equal(w.runs()[0].afterConflicts, true, "still a conflict round");
  assert.equal(w.runs()[0].conflicts, 2, "one more of the 3 attempts");
  assert.match(w.sent.at(-1)!.text, /Bring back the flag from main/);
  assert.match(w.comments.at(-1)!, /Not yet\*\* \(the merge of `main`, attempt 1 of 3/);

  w.finish("New chat");
  await w.s.tick();
  const v2 = w.chats.find((c) => c.title === "Verify merge 2")!;
  assert.match(w.sent.at(-1)!.text, /show --cc/, "the fix is checked as a merge again");
  w.s.verdict("f1", v2.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish("Verify merge 2");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr");
  assert.equal(w.runs()[0].rounds, 1, "approval of the merge does not count either");
  assert.match(w.sent.at(-1)!.text, /Push your commits to PR #12/);

  // A resolution that keeps failing verification: the conflict's 3 attempts bound it.
  const w2 = world({ enabled: true, maxRounds: 2 });
  await toOpenPr(w2);
  w2.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  await w2.s.tick();
  for (let n = 1; n <= 3; n++) {
    w2.finish("New chat");
    await w2.s.tick();
    w2.s.verdict("f1", w2.chats.find((c) => c.title === `Verify merge ${n}`)!.id, { kind: "verification", approved: false, summary: "still wrong" });
    w2.finish(`Verify merge ${n}`);
    await w2.s.tick();
    await reproduce(w2);
    assert.equal(w2.runs()[0].stage, n < 3 ? "implementing" : "needs-human");
  }
  assert.match(w2.comments.at(-1)!, /merge of `main` into PR #12 still did not pass verification after 3 consecutive attempts/);
  assert.doesNotMatch(w2.comments.join("\n"), /Not verified after/);
});

test("a verifier chat that ends twice without a verdict is started afresh once; the fresh one failing too goes to the user", async () => {
  const toVerify = async () => {
    const w = world();
    await w.s.tick();
    w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
    w.finish("Triage");
    await w.s.tick();
    w.finish("New chat");
    await w.s.tick();
    w.finish("Verify 1");
    await w.s.tick();
    assert.match(w.sent.at(-1)!.text, /Give your verdict/, "nudged once");
    w.finish("Verify 1");
    await w.s.tick();
    return w;
  };
  const w = await toVerify();
  assert.equal(w.runs()[0].stage, "verifying", "not escalated");
  const fresh = w.chats.find((c) => c.title === "Verify 1 (fresh)")!;
  assert.ok(fresh, "a fresh verification chat");
  assert.equal(w.runs()[0].verifyChatId, fresh.id);
  assert.equal(w.runs()[0].verifyRestarts, 1);
  assert.match(w.sent.at(-1)!.text, /^Verify the work on wish #1[\s\S]*GetWorkspaceDiff/, "the same verification, in full");
  assert.notEqual(w.d.chat.main("f1")?.id, fresh.id, "it is not taken for the implementer");
  w.finish("Verify 1 (fresh)");
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /Give your verdict/, "the fresh one is nudged too");
  w.finish("Verify 1 (fresh)");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.match(w.comments.at(-1)!, /ended twice without a verdict, and so did a fresh verification chat/);

  // The fresh one gives its verdict: the wish carries on.
  const w2 = await toVerify();
  const fresh2 = w2.chats.find((c) => c.title === "Verify 1 (fresh)")!;
  assert.match(w2.s.verdict("f1", fresh2.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" }), /Recorded/);
  w2.finish("Verify 1 (fresh)");
  await w2.s.tick();
  assert.equal(w2.runs()[0].stage, "pr");
});

test("an implementer that gave up on merging the base goes to the user at once, with its reason, without verifying", async () => {
  const w = world();
  await toOpenPr(w);
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  const chatsBefore = w.chats.length;
  w.setBaseMerged(false);
  const main = w.finish("New chat");
  main.lastText = "I ran git merge --abort: main rewrote the claims format\nthat this PR also changes, and which one wins is a product call.";
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.equal(w.chats.length, chatsBefore, "no verifier started");
  assert.match(w.comments.at(-1)!, /could not merge `main`/);
  assert.match(w.comments.at(-1)!, /main rewrote the claims format that this PR also changes/, "its reason, on one line");
  assert.equal(w.runs()[0].conflicts, 1, "the other attempts are not burnt");
});

// Several instances on one wishlist: claims on the issue (shared/claims.ts), the same fake issue and clock for both.
const two = (opts: { a?: Partial<InstanceIdentity>; b?: Partial<InstanceIdentity>; repoNeeds?: string[]; evidenceB?: Partial<TakeoverEvidence>; settings?: UnsupervisedSettings } = {}) => {
  const issue = fakeIssue();
  const a = world(opts.settings, undefined, { issue, me: { name: "pc", tags: ["windows"], ...opts.a }, repoNeeds: opts.repoNeeds });
  const b = world(opts.settings && { ...opts.settings }, undefined, { issue, me: { name: "mac", tags: ["mac"], ...opts.b }, repoNeeds: opts.repoNeeds, shared: true, evidence: opts.evidenceB });
  return { a, b, issue };
};

test("a wish is claimed on its issue before it starts; another instance leaves it alone", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  assert.equal(a.runs()[0].stage, "triaging");
  assert.equal(issue.claims.length, 1);
  assert.equal(issue.claims[0].by, "pc");
  assert.equal(a.runs()[0].claimId, issue.claims[0].id);
  assert.ok(issue.labels.includes("sc:by:pc"), "the holder's label, to see on GitHub");
  issue.labels = issue.labels.filter((l) => l !== "sc:triaging"); // even with no stage label (sc:needs-human removed by the user)
  await b.s.tick();
  assert.deepEqual(b.runs(), [], "the other instance does not start it");
});

test("two instances racing for a wish: the earlier claim wins, the later takes its own back and starts nothing", async () => {
  const issue = fakeIssue();
  // mac claimed it a moment before pc's list (which still showed it free) came back.
  issue.claims.push({ id: 99, by: "mac", at: "2026-11-14T10:00:00Z", beat: "2026-11-14T10:00:00Z" });
  const a = world(undefined, undefined, { issue, list: () => [wish(1)] });
  await a.s.tick();
  assert.deepEqual(a.runs(), [], "no run, no feature");
  assert.deepEqual(issue.claims.map((c) => c.by), ["mac"], "its own claim taken back");
  assert.equal(a.chats.length, 0);
});

test("a holder says it is alive every 5 minutes; quiet for longer than staleAfter, another instance takes the wish over", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  const first = issue.claims[0].beat;
  a.tick(6 * 60_000);
  await a.s.tick();
  assert.notEqual(issue.claims[0].beat, first, "the heartbeat edits the claim");

  a.tick(90 * 60_000); // pc quiet for 1.5 h: not stale yet
  await b.s.tick();
  assert.deepEqual(b.runs(), []);
  a.tick(60 * 60_000); // 2.5 h: stale
  await b.s.tick();
  assert.equal(b.runs()[0]?.stage, "triaging", "mac took it over");
  assert.equal(holderOf(issue.claims)?.by, "mac");
  assert.equal(holderOf(issue.claims)?.over, "pc");
  assert.ok(issue.labels.includes("sc:by:mac") && !issue.labels.includes("sc:by:pc"));
  assert.match(b.sent[0].text, /pc \(another Superconductor\) was working on this wish before/, "triage is told, to look for its branch or PR");

  // pc wakes up: it is no longer its wish; it stops and keeps its feature, paused.
  await a.s.tick();
  assert.equal(a.runs()[0].handedOff?.to, "mac");
  assert.deepEqual(a.paused, ["f1"]);
  const before = a.sent.length;
  a.finish("Triage");
  await a.s.tick();
  assert.equal(a.sent.length, before, "nothing more is asked of its chats");
  assert.equal(a.runs().length, 1, "and it does not start the wish again while mac holds it");
});

test("a wish waiting for a person is not taken over automatically, however quiet its holder", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  issue.labels = ["wish", "sc:by:pc", "sc:needs-human"];
  a.tick(5 * 3_600_000);
  await b.s.tick();
  assert.deepEqual(b.runs(), []);
});

test("Take over by hand: whoever holds it, the wish is this instance's now, and the old holder stops", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  assert.deepEqual(await b.s.takeOver("web", 1), { ok: true, value: "Taken over from pc." });
  assert.equal(holderOf(issue.claims)?.by, "mac");
  await a.s.tick();
  assert.equal(a.runs()[0].handedOff?.to, "mac");
  assert.deepEqual(await b.s.takeOver("web", 1), { ok: false, error: "This instance is working on it already." });
  // pc takes it back by hand: a fresh run (and feature) in place of the one it lost.
  assert.equal((await a.s.takeOver("web", 1)).ok, true);
  assert.equal(a.runs().length, 1);
  assert.equal(a.runs()[0].handedOff, undefined);
  await b.s.tick();
  assert.equal(b.runs()[0].handedOff?.to, "pc");
});

test("a deleted claim frees the wish: its holder stops", async () => {
  const { a, issue } = two();
  await a.s.tick();
  issue.claims = [];
  await a.s.tick();
  assert.equal(a.runs()[0].handedOff?.to, undefined);
  assert.ok(a.runs()[0].handedOff?.at);
  assert.deepEqual(a.paused, ["f1"]);
});

test("only an instance with every sc:on:* tag (and the repo's) takes a wish", async () => {
  const { a, b, issue } = two();
  issue.labels.push("sc:on:mac");
  await a.s.tick();
  assert.deepEqual(a.runs(), [], "pc (windows) has no mac tag");
  assert.match(String(((await a.s.takeOver("web", 1)) as { error?: string }).error), /needs mac/, "not by hand either");
  await b.s.tick();
  assert.equal(b.runs()[0].stage, "triaging");

  const repo = two({ repoNeeds: ["mac"], b: { tags: ["mac", "xcode"] } });
  await repo.a.s.tick();
  assert.deepEqual(repo.a.runs(), [], "the repo's own default");
  await repo.b.s.tick();
  assert.equal(repo.b.runs().length, 1);
});

test("Let go: the wish is new again for the others, and this instance does not take it again by itself", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  assert.deepEqual(await a.s.release("web#1"), { ok: true, value: undefined });
  assert.deepEqual(issue.claims, []);
  assert.deepEqual(issue.labels, ["wish"]);
  assert.equal(a.runs()[0].handedOff?.released, true);
  await a.s.tick();
  assert.equal(a.runs().length, 1, "not started again here");
  await b.s.tick();
  assert.equal(b.runs()[0].stage, "triaging");
});

test("a run from before claims claims its wish on the next tick", async () => {
  const { a, issue } = two();
  await a.s.tick();
  a.d.saveRuns((runs) => runs.map((r) => ({ ...r, claimId: undefined })));
  issue.claims = [];
  await a.s.tick();
  assert.equal(a.runs()[0].claimId, issue.claims[0].id);
  assert.equal(a.runs()[0].handedOff, undefined);
});

test("mayTake: tags, claims, quiet holders", () => {
  const me = { name: "pc", tags: ["windows"], staleAfterMs: 3_600_000 };
  const now = Date.parse("2026-11-14T12:00:00Z");
  const claim = (by: string, beat: string): Claim => ({ id: 1, by, at: beat, beat });
  assert.equal(mayTake(wish(1), me, now), true);
  assert.equal(mayTake({ ...wish(1), labels: ["sc:on:mac"] }, me, now), false);
  assert.equal(mayTake(wish(1), me, now, ["windows"]), true, "the repo needs what it has");
  assert.equal(mayTake(wish(1, "web", "implementing"), me, now), false, "in flight, from before claims: not by itself");
  assert.equal(mayTake({ ...wish(1, "web", "implementing"), claim: claim("mac", "2026-11-14T11:30:00Z") }, me, now), false, "held");
  assert.equal(mayTake({ ...wish(1, "web", "implementing"), claim: claim("mac", "2026-11-14T10:30:00Z") }, me, now), true, "quiet for 1.5 h");
  assert.equal(mayTake({ ...wish(1, "web", "implementing"), claim: claim("pc", "2026-11-14T11:30:00Z") }, me, now), true, "its own (no run for it any more)");
});

test("mayTake: a wish not by me waits its Take over after from when it was made; the others take it at once", () => {
  const me = { name: "pc", tags: ["windows"], staleAfterMs: 3_600_000 };
  const other = { name: "mac", tags: ["windows"], staleAfterMs: 3_600_000 };
  const made = "2026-11-14T12:00:00Z";
  const w = { ...wish(1, "web", "new", made), labels: ["sc:not-by:pc"] };
  assert.equal(mayTake(w, me, Date.parse("2026-11-14T12:30:00Z")), false, "half an hour: left to the others");
  assert.equal(mayTake(w, me, Date.parse("2026-11-14T13:00:00Z")), false, "exactly the timeout: still waiting");
  assert.equal(mayTake(w, me, Date.parse("2026-11-14T13:01:00Z")), true, "nobody took it: it does");
  assert.equal(mayTake(w, other, Date.parse("2026-11-14T12:00:01Z")), true, "another instance takes it at once");
  assert.equal(mayTake({ ...w, labels: ["sc:not-by:mac"] }, me, Date.parse("2026-11-14T12:00:01Z")), true, "another's label is not this one's");
  const o = { line: "chn", settings: { enabled: true, parallel: 2 }, repos: [{ name: "web", path: "/w" }] };
  assert.deepEqual(pickWishes(o, [w], [], me, Date.parse("2026-11-14T12:30:00Z")), []);
  assert.deepEqual(pickWishes(o, [w], [], other, Date.parse("2026-11-14T12:30:00Z")).map((x) => x.number), [1]);
});

test("mayTake: a wish claimed by me when it was added is mine; another takes it only once the claim goes quiet", () => {
  const me = { name: "pc", tags: ["windows"], staleAfterMs: 3_600_000 };
  const other = { name: "mac", tags: ["windows"], staleAfterMs: 3_600_000 };
  const at = "2026-11-14T12:00:00Z";
  const w = { ...wish(1, "web", "new", at), labels: ["sc:by:pc"], claim: { id: 9, by: "pc", at, beat: at } };
  assert.equal(mayTake(w, me, Date.parse("2026-11-14T12:00:01Z")), true);
  assert.equal(mayTake(w, other, Date.parse("2026-11-14T12:30:00Z")), false, "held");
  assert.equal(mayTake(w, other, Date.parse("2026-11-14T13:01:00Z")), true, "quiet for longer than its Take over after");
});

test("triage finds the wish needs a mac: the label goes on the issue, and an instance without one lets it go for one that has it", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  assert.match(a.sent[0].text, /This machine has: windows/, "triage is told what this machine has");
  const triage = a.chats.find((c) => c.title === "Triage")!;
  a.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "1. Add the widget. 2. xcodebuild test", done: DONE, needs: ["Mac"] });
  a.finish("Triage");
  await a.s.tick();
  assert.ok(issue.labels.includes("sc:on:mac"), "the tag, cleaned, on the issue");
  assert.deepEqual(issue.claims, [], "its claim taken back");
  assert.ok(!issue.labels.some((l) => l.startsWith("sc:by:") || l === "sc:triaging"), "new again, nobody on it");
  assert.match(a.comments.at(-1)!, /needs mac[\s\S]*pc \(windows\) lacks mac[\s\S]*xcodebuild test/, "why, with triage's plan for whoever takes it");
  assert.equal(a.runs()[0].handedOff?.released, true);
  assert.deepEqual(a.paused, ["f1"]);
  assert.equal(a.chats.filter((c) => c.title === "New chat").length, 0, "nothing implemented here");

  await a.s.tick();
  assert.equal(a.runs().length, 1, "it does not take it again");
  await b.s.tick();
  assert.equal(b.runs()[0].stage, "triaging", "the mac takes it");
});

test("triage names a tag this instance has: it carries on", async () => {
  const { a, issue } = two();
  await a.s.tick();
  const triage = a.chats.find((c) => c.title === "Triage")!;
  a.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "Use the Windows API", done: DONE, needs: ["windows"] });
  a.finish("Triage");
  await a.s.tick();
  assert.ok(issue.labels.includes("sc:on:windows"));
  assert.equal(a.runs()[0].stage, "implementing");
  assert.equal(a.runs()[0].handedOff, undefined);
});

test("triage has questions and needs a mac: the questions go on the issue, and once answered a mac takes it, not this instance", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  const triage = a.chats.find((c) => c.title === "Triage")!;
  a.s.verdict("f1", triage.id, { kind: "triage", ready: false, questions: ["Which iOS version?"], needs: ["mac"] });
  a.finish("Triage");
  await a.s.tick();
  assert.match(a.comments.at(-1)!, /Which iOS version\?[\s\S]*a Superconductor with mac takes it/);
  assert.ok(issue.labels.includes("sc:needs-human") && issue.labels.includes("sc:on:mac"));
  assert.deepEqual(issue.claims, []);
  await b.s.tick();
  assert.deepEqual(b.runs(), [], "not while it waits for an answer");

  issue.labels = issue.labels.filter((l) => l !== "sc:needs-human"); // answered
  await a.s.tick();
  assert.equal(a.runs().length, 1);
  assert.equal(a.sent.filter((m) => /Triage a wish/.test(m.text)).length, 1, "this instance does not triage it again");
  await b.s.tick();
  assert.equal(b.runs()[0].stage, "triaging");
});

test("a wish taken over while it waited for the user is not resumed by the old holder once answered", async () => {
  const { a, b, issue } = two({ b: { tags: ["mac", "windows"] } });
  await a.s.tick();
  const triage = a.chats.find((c) => c.title === "Triage")!;
  a.s.verdict("f1", triage.id, { kind: "triage", ready: false, questions: ["Which one?"] });
  a.finish("Triage");
  await a.s.tick();
  assert.equal(a.runs()[0].stage, "needs-human");
  assert.equal((await b.s.takeOver("web", 1)).ok, true);
  await a.s.tick();
  assert.equal(a.runs()[0].handedOff?.to, "mac");
  issue.labels = issue.labels.filter((l) => l !== "sc:needs-human");
  const before = a.sent.length;
  await a.s.tick();
  assert.equal(a.sent.length, before, "the old holder stays out of it");
});

test("the answers to a paused wish: each question quoted with its answer, blank ones left out", () => {
  assert.equal(answerComment(["Which page?", "Which colours?"], ["Settings", "  "]), "> Which page?\n\nSettings");
  assert.equal(answerComment(["Two\nlines?"], ["Yes"]), "> Two\n> lines?\n\nYes");
  assert.equal(answerComment([], [" It is fine now. "]), "It is fine now.", "no questions: the answer as it is");
  assert.equal(answerComment(["Q?"], [""]), "");
  const c = (body: string) => ({ body });
  assert.deepEqual(answersSince([c("plan"), c("🎼 **Superconductor needs more before it can do this:**\n- Q?"), c("A1"), c("A2")]), [c("A1"), c("A2")]);
  assert.deepEqual(answersSince([c("⏸ **Superconductor needs you:** CI?"), c("fixed")]), [c("fixed")]);
  assert.deepEqual(answersSince([c("hello")]), [], "it never asked");
});

/** A world whose wish waits for the user with triage's questions. */
async function asked(settings: UnsupervisedSettings = { enabled: true, maxRounds: 2 }, questions = ["Which page?", "Which colours?"]) {
  const w = world(settings);
  await w.s.tick();
  const triage = w.chats.find((c) => c.title === "Triage")!;
  w.s.verdict("f1", triage.id, { kind: "triage", ready: false, questions });
  w.finish("Triage");
  await w.s.tick();
  return { w, triage };
}

test("answering triage's questions from the phone: a comment on the issue; fully answered removes sc:needs-human and carries on at once", async () => {
  const { w, triage } = await asked();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.deepEqual(w.runs()[0].questions, ["Which page?", "Which colours?"], "kept for the page");
  assert.deepEqual((await w.s.waitingWish("web#1"))?.answers, [], "nothing answered yet");

  assert.equal((await w.s.answer("web#1", ["", ""], false)).ok, false, "nothing to send");
  const partly = await w.s.answer("web#1", ["The settings page", ""], false);
  assert.ok(partly.ok && /still waits/.test(partly.value));
  assert.equal(w.comments.at(-1), "> Which page?\n\nThe settings page");
  assert.equal(w.runs()[0].stage, "needs-human", "not fully answered: it keeps waiting");
  assert.ok(w.issue.labels.includes("sc:needs-human"));
  assert.deepEqual((await w.s.waitingWish("web#1"))?.answers.map((a) => a.body), ["> Which page?\n\nThe settings page"], "the answers so far");

  const n = w.comments.length;
  const done = await w.s.answer("web#1", ["", "Dark and light"], true);
  assert.ok(done.ok && /triage reads your answers/.test(done.value), done.ok ? done.value : done.error);
  assert.equal(w.comments.length, n + 1);
  assert.ok(!w.issue.labels.includes("sc:needs-human"), "sc:needs-human removed");
  assert.equal(w.runs()[0].stage, "triaging", "it carries on at once");
  assert.equal(w.runs()[0].questions, undefined);
  assert.equal(w.sent.at(-1)!.chat, triage.id, "in the same triage chat");
  assert.match(w.sent.at(-1)!.text, /The user has answered[\s\S]*Dark and light/);
  assert.equal((await w.s.answer("web#1", ["x"], true)).ok, false, "no longer waiting");
});

test("fully answered with nothing written still carries on; with Unsupervised off it waits for the switch", async () => {
  const settings = { enabled: true, maxRounds: 2 };
  const { w } = await asked(settings, ["Which page?"]);
  settings.enabled = false;
  const n = w.comments.length;
  const off = await w.s.answer("web#1", [""], true);
  assert.ok(off.ok && /switched on/.test(off.value));
  assert.equal(w.comments.length, n, "nothing written: no empty comment");
  assert.equal(w.runs()[0].stage, "needs-human");
  settings.enabled = true;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging", "the label is gone: the next tick carries on");
});

test("a wish handed to another instance is not answered here", async () => {
  const { w } = await asked();
  assert.deepEqual(await w.s.release("web#1"), { ok: true, value: undefined });
  assert.equal(await w.s.waitingWish("web#1"), undefined);
  const n = w.comments.length;
  assert.equal((await w.s.answer("web#1", ["x", "y"], true)).ok, false);
  assert.equal(w.comments.length, n, "nothing posted");
});

test("an answer from the wish's chat: every question quoted, then the one answer; no questions, the text alone", () => {
  assert.equal(chatAnswerComment(["Which page?", "Which colours?"], " Settings, dark and light "), "> 1. Which page?\n> 2. Which colours?\n\nSettings, dark and light");
  assert.equal(chatAnswerComment(["Two\nlines?"], "Yes"), "> Two\n> lines?\n\nYes");
  assert.equal(chatAnswerComment([], " It is fine now. "), "It is fine now.");
  assert.equal(chatAnswerComment(["Q?"], "  "), "", "nothing written: nothing to post");
});

test("answering from the wish's chat: one comment quoting the questions, sc:needs-human removed, triage carries on, the log says the chat", async () => {
  const { w, triage } = await asked();
  const n = w.comments.length;
  const done = await w.s.answer("web#1", ["The settings page, dark and light"], true, FROM_CHAT);
  assert.ok(done.ok, done.ok ? "" : done.error);
  assert.equal(w.comments.length, n + 1, "one comment");
  assert.equal(w.comments.at(-1), "> 1. Which page?\n> 2. Which colours?\n\nThe settings page, dark and light");
  assert.ok(!w.issue.labels.includes("sc:needs-human"));
  assert.equal(w.runs()[0].stage, "triaging");
  assert.equal(w.sent.at(-1)!.chat, triage.id);
  assert.match(w.logs.at(-1)!, /answered from the chat/);
  assert.equal((await w.s.answer("web#1", ["again"], true, FROM_CHAT)).ok, false, "a second answer finds it no longer waiting");
});

test("answering from the chat, not fully: the comment only, it keeps waiting", async () => {
  const { w } = await asked();
  const r = await w.s.answer("web#1", ["The settings page"], false, FROM_CHAT);
  assert.ok(r.ok && /still waits/.test(r.value));
  assert.match(w.comments.at(-1)!, /^> 1\. Which page\?[\s\S]*The settings page$/);
  assert.ok(w.issue.labels.includes("sc:needs-human"));
  assert.equal(w.runs()[0].stage, "needs-human");
});

test("a wish's triage and implementer prompts say that replies in the chat go on the issue", async () => {
  const { w } = await asked();
  const triagePrompt = w.sent.find((m) => /^Triage a wish/.test(m.text))!;
  assert.match(triagePrompt.text, /This is wish web#1\. The user's replies in this chat while the wish is waiting are posted on the issue/);
});

test("a permission request pauses the wish with the request in full: which chat, the command; carry on from the desktop resumes it where it was", async () => {
  const w = world();
  const notes: string[] = [];
  w.d.notify = (t) => void notes.push(t);
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  const main = w.chats.find((c) => c.title === "New chat")!;
  main.waiting = describeAsk({ kind: "permission", id: "p1", tool: "Bash", input: { command: "./scripts/x.sh", description: "Runs x" }, reason: "Not in the allow list" });
  await w.s.tick();
  const run = w.runs()[0];
  assert.equal(run.stage, "needs-human");
  assert.equal(run.askingChatId, main.id, "the chat that asks is kept");
  const comment = w.comments.at(-1)!;
  assert.ok(comment.startsWith("⏸ **Superconductor needs you:**"), "still the needs-you comment (answersSince finds it)");
  assert.ok(comment.includes('The implementer (chat "web · New chat") asks to run Bash:\n\n```sh\n./scripts/x.sh\n```'), comment);
  assert.match(comment, /Runs x[\s\S]*Not in the allow list/, "its description and reason");
  assert.match(comment, /answer it in that chat in Superconductor[\s\S]*sc:needs-human/, "how to carry on");
  assert.equal(run.pausedFrom, "implementing", "the stage it paused in is kept");
  assert.match(run.note ?? "", /The implementer \(chat "web · New chat"\)[\s\S]*\.\/scripts\/x\.sh/, "the note has it too");
  assert.equal(notes.at(-1), 'web#1 needs you: The implementer (chat "web · New chat") asks: may it use Bash?', "the notification stays one line");

  main.waiting = undefined;
  const done = await w.s.answer("web#1", [], true, "Superconductor");
  assert.ok(done.ok, done.ok ? done.value : done.error);
  assert.ok(!w.issue.labels.includes("sc:needs-human"), "sc:needs-human removed");
  assert.equal(w.runs()[0].stage, "implementing", "its chat was answered: it carries on where it was, not from triage");
  assert.ok(w.issue.labels.includes("sc:in-progress"));
  assert.equal(w.runs()[0].askingChatId, undefined, "no chat asks any more");
  assert.deepEqual(w.resumed, ["f1"], "the feature is worked again");
});

/** A wish whose implementer asks to run Bash: paused, the main chat waiting. */
async function implementerAsks() {
  const w = world();
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  const main = w.chats.find((c) => c.title === "New chat")!;
  main.waiting = describeAsk({ kind: "permission", id: "p1", tool: "Bash", input: { command: "rm -rf $(x)" } });
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  return { w, main };
}

test("allowing the request in the chat carries the wish on where it was, at once; the implementer's turn then goes to verification", async () => {
  const { w, main } = await implementerAsks();
  main.waiting = undefined; // allowed in the chat
  await w.s.chatAnswered(main.id);
  assert.equal(w.runs()[0].stage, "implementing");
  assert.ok(!w.issue.labels.includes("sc:needs-human") && w.issue.labels.includes("sc:in-progress"));
  assert.deepEqual(w.resumed, ["f1"]);
  assert.equal(w.sent.filter((x) => x.chat === main.id).length, 1, "the implementer is not asked again: it goes on with its turn");
  w.finish("New chat");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "verifying");
});

test("a chat answered while a tick is under way carries on at the next tick; another chat's answer, or a stopped chat, does not", async () => {
  const { w, main } = await implementerAsks();
  await w.s.chatAnswered("someone-else");
  main.waiting = undefined;
  main.running = false; // stopped: its request is denied, but not by the user
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human", "a stopped chat does not carry the wish on");
  main.waiting = describeAsk({ kind: "permission", id: "p2", tool: "Bash", input: { command: "x" } });
  await w.s.chatAnswered(main.id);
  assert.equal(w.runs()[0].stage, "needs-human", "the chat still waits for another answer");
  main.waiting = undefined;
  // A tick is under way: the answer is kept and acted on at the next one.
  const slow = w.d.issue.open;
  let release!: () => void;
  w.d.issue.open = () => new Promise<boolean>((r) => (release = () => r(true)));
  const ticking = w.s.tick();
  while (!release) await new Promise((r) => setImmediate(r));
  await w.s.chatAnswered(main.id);
  assert.equal(w.runs()[0].answeredInChat, true);
  assert.equal(w.runs()[0].stage, "needs-human", "not while the tick is under way");
  release();
  await ticking;
  w.d.issue.open = slow;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
});

test("Carry on while the chat still waits: it carries on from triage, as before", async () => {
  const { w } = await implementerAsks();
  const done = await w.s.answer("web#1", [], true, "Superconductor");
  assert.ok(done.ok);
  assert.equal(w.runs()[0].stage, "triaging");
});

test("a chat's question pauses the wish with its questions, to answer one by one", async () => {
  const w = world();
  await w.s.tick();
  const triage = w.chats.find((c) => c.title === "Triage")!;
  triage.waiting = describeAsk({
    kind: "question",
    id: "q1",
    questions: [{ question: "Which colour?", header: "Colour", options: [{ label: "Red", description: "" }, { label: "Blue", description: "" }], multiSelect: false }],
    answered: false,
    answers: null,
  });
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.equal(w.runs()[0].askingChatId, triage.id);
  assert.deepEqual(w.runs()[0].questions, ["Which colour?"]);
  assert.ok(w.comments.at(-1)!.includes('Triage (chat "web · Triage") asks:\n\n- Which colour? (Red / Blue)'), w.comments.at(-1)!);
});

/** A wish taken through triage and verification, up to where the PR is asked for (its 🧞 steps set first). */
async function toVerified(steps: Feature["autoSteps"]) {
  const w = world();
  await w.s.tick();
  w.d.feature("f1")!.autoSteps = steps;
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify 1")!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish("Verify 1");
  await w.s.tick();
  return w;
}

test("🧞 menu, Create PR off: not asked for; the wish waits for you to open it, then carries on (and asks once turned on again)", async () => {
  const w = await toVerified({ createPr: false });
  assert.equal(w.runs()[0].stage, "pr");
  assert.ok(!w.sent.some((m) => /Closes #1/.test(m.text)), "prMessage not sent");
  assert.match(w.runs()[0].waitingFor ?? "", /you to open the PR/);
  w.tick(60_000);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr", "never 'none is there'");
  assert.equal(w.paused.length, 0);
  // Turned on again: asked for now.
  w.d.feature("f1")!.autoSteps = {};
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /Closes #1/);
  assert.equal(w.runs()[0].prLeft, undefined);
});

test("🧞 menu, Create PR off: a PR opened by hand is merged as usual", async () => {
  const w = await toVerified({ createPr: false });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
});

test("🧞 menu, Merge PR off: it waits for you to merge; merged by hand, it is done", async () => {
  const w = await toVerified({ merge: false });
  w.finish("New chat");
  w.setPr(pr());
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, []);
  assert.match(w.runs()[0].waitingFor ?? "", /you to merge PR #12 \(auto-merge is off\)/);
  assert.equal(w.runs()[0].stage, "pr");
  w.setPr(pr({ state: "MERGED" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
});

test("🧞 menu, conflicts off: no base merge asked; it waits for the PR to be brought up to date", async () => {
  const w = await toVerified({ conflicts: false });
  w.finish("New chat");
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  const before = w.sent.length;
  for (let i = 0; i < 5; i++) await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr");
  assert.equal(w.sent.length, before, "nothing handed to the implementer");
  assert.match(w.runs()[0].waitingFor ?? "", /web #12 to be brought up to date with main/);
});

test("🧞 menu, CI or feedback off: merge waits say they are yours", () => {
  const t = 1_000_000;
  const failing = pr({ checks: { state: "failing", total: 1, passed: 0, failed: [{ name: "b" }], pending: 0 } as PrDetails["checks"] });
  assert.match(String((mergeReadiness(failing, t, t + 60_000, undefined, { ci: false }) as { wait?: string }).wait), /yours/);
  assert.match(String((mergeReadiness(failing, t, t + 60_000) as { wait?: string }).wait), /revisions fix CI/);
});

// Only the trusted login's own wishes (core/wishes.ts, core/trust.ts): text by anyone else never reaches an agent.
const stranger = (n = 1): Wish => ({ ...wish(n), author: "mallory", trusted: false, untrustedWhy: "written by mallory" });

test("a wish that is not trusted (another author's, or edited by someone else) is never picked, started or taken over", async () => {
  const o = { line: "chn", settings: { enabled: true }, repos: [{ name: "web", path: "/w" }] };
  const me: InstanceIdentity = { name: "pc", tags: [], staleAfterMs: 1 };
  assert.equal(mayTake(stranger(), me, Date.now()), false);
  assert.deepEqual(pickWishes(o, [stranger(1), wish(2)], [], me).map((w) => w.number), [2]);
  const w = world(undefined, undefined, { list: () => [stranger()] });
  await w.s.tick();
  assert.deepEqual(w.runs(), [], "nothing started");
  assert.deepEqual(w.sent, []);
  assert.equal(w.issue.claims.length, 0, "no claim either");
  const r = await w.s.takeOver("web", 1);
  assert.equal(r.ok, false);
  assert.match(String((r as { error?: string }).error), /not yours to work.*written by mallory/);
  assert.deepEqual(w.runs(), []);
  assert.equal(w.issue.claims.length, 0);
});

test("a wish whose issue someone else edited meanwhile is paused for the user, and nothing of it goes to a chat", async () => {
  const w = world(undefined, undefined, { untrustedIssue: true });
  await w.s.tick();
  const run = w.runs()[0];
  assert.equal(run.stage, "needs-human");
  assert.match(String(run.note), /not trusted any more \(edited by mallory\)/);
  assert.deepEqual(w.sent, [], "triage was not asked: the issue text stayed with the user");
  assert.match(w.comments.at(-1)!, /edited by mallory/);
  assert.equal(w.paused.length, 1);
});

// ---- the verifier's rubric and risk, the gate to merging, verification of what is pushed after it, the budget (decision 337)

const failing = (c: "requirements" | "builds" | "tests") => ({ ...GOOD.rubric, [c]: { grade: "fail" as const, note: "broken" } });

test("a verdict's failed requirements, builds or tests criterion overrides approved, and a missing risk is high", async () => {
  const w = world();
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  const id = w.chats.find((c) => c.title === "Verify 1")!.id;
  // The prompt asks for the rubric, each criterion, and the risk.
  assert.match(w.sent.at(-1)!.text, /Meets requirements[\s\S]*Builds[\s\S]*Tests pass[\s\S]*Test coverage[\s\S]*Test quality[\s\S]*Code quality[\s\S]*Scope/);
  assert.match(w.sent.at(-1)!.text, /merge risk, low, medium or high/);
  const said = w.s.verdict("f1", id, { kind: "verification", approved: true, summary: "ok", rubric: failing("tests"), risk: "low", riskReason: "small" });
  assert.match(said, /approved overridden: Tests pass: broken/);
  const v = w.runs()[0].verdict as { approved: boolean; fixes?: string[] };
  assert.equal(v.approved, false);
  assert.match(String(v.fixes), /\[Tests pass\] Failed in your own rubric: broken/);
  const noRisk = w.s.verdict("f1", id, { kind: "verification", approved: true, summary: "ok", rubric: GOOD.rubric, done: GOOD.done });
  assert.match(noRisk, /no risk was given: counted as high/);
  assert.equal((w.runs()[0].verdict as { risk?: string }).risk, "high");
  w.finish("Verify 1");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr", "approved without risk still goes on to a PR (merging is gated, not opening it)");
  assert.equal(w.runs()[0].verified?.risk, "high");
});

test("the verifier is told to apply the repo's qa-code-review skill, by its path", async () => {
  const w = world();
  w.d.qaSkill = (_f, repo) => `/tmp/f/${repo}/.claude/skills/qa-code-review/SKILL.md`;
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /QA review skill: read \/tmp\/f\/web\/\.claude\/skills\/qa-code-review\/SKILL\.md first/);
});

test("approval puts the rubric and risk on the issue and the run; medium risk waits for the user (said once), low is merged", async () => {
  const w = world();
  await toOpenPrWith(w, { ...GOOD, risk: "medium", riskReason: "touches the claims" });
  assert.match(w.comments.find((c) => c.startsWith("✅"))!, /\| Builds \| ✅ \| checked \|[\s\S]*Merge risk: 🟠 Medium\*\*: touches the claims/);
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, [], "medium is above the default low");
  assert.equal(w.runs()[0].stage, "pr", "it waits; it is not an escalation");
  assert.match(String(w.runs()[0].waitingFor), /you to merge PR #12: .*Medium merge risk \(touches the claims\)/);
  const told = w.comments.filter((c) => c.startsWith("⏸"));
  assert.equal(told.length, 1);
  await w.s.tick();
  await w.s.tick();
  assert.equal(w.comments.filter((c) => c.startsWith("⏸")).length, 1, "said once per level");
  assert.equal(w.paused.length, 0);
  // The user merges it by hand: the wish is done.
  w.setPr(pr({ state: "MERGED" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
});

test("an orchestra that allows medium risk merges it; high still waits", async () => {
  const w = world({ enabled: true, maxRounds: 2, maxMergeRisk: "medium" });
  await toOpenPrWith(w, { ...GOOD, risk: "medium", riskReason: "shared code" });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
  const h = world({ enabled: true, maxMergeRisk: "medium" });
  await toOpenPrWith(h, { ...GOOD, risk: "high", riskReason: "migrates data" });
  h.setPr(pr());
  await h.s.tick();
  h.tick(20_000);
  await h.s.tick();
  assert.deepEqual(h.merged, []);
});

test("a wish marked OK at medium risk merges at medium, keeps the mark through a re-verification, and still holds at high", async () => {
  const w = world({ enabled: true }); // the orchestra merges only low by itself
  await toOpenPrWith(w, { ...GOOD, risk: "medium", riskReason: "shared code" });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, []);
  assert.equal(w.runs()[0].riskNoted, "medium", "held for the user");
  // The user reads the warning and marks it OK: it merges at the next tick.
  const said = await w.s.acceptRisk("web#1", "you");
  assert.equal(said.ok, true);
  assert.equal(w.runs()[0].acceptedRisk?.risk, "medium");
  assert.equal(w.runs()[0].riskNoted, undefined);
  assert.match(w.comments.at(-1)!, /Marked OK at 🟠 Medium risk by you/);
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
  assert.equal(w.runs()[0].stage, "merged");

  // A second wish: marked, then the PR moves on and the re-verification says medium again: still merges without asking.
  const m = world({ enabled: true });
  await toOpenPrWith(m, { ...GOOD, risk: "medium", riskReason: "shared code" });
  m.setPr(pr());
  await m.s.tick();
  m.tick(20_000);
  await m.s.tick();
  await m.s.acceptRisk("web#1");
  m.setPr(pr({ headOid: "def456" }));
  await m.s.tick();
  m.s.verdict("f1", m.chats.find((c) => c.title === "Re-verify 1")!.id, { kind: "verification", approved: true, ...GOOD, risk: "medium", riskReason: "shared code", summary: "fine" });
  m.finish("Re-verify 1");
  await m.s.tick();
  assert.equal(m.runs()[0].acceptedRisk?.risk, "medium", "the mark survives the round");
  await m.s.tick();
  assert.deepEqual(m.merged, [12]);

  // A third: marked at medium, but a later round says high: it pauses again, and says why.
  const h = world({ enabled: true });
  await toOpenPrWith(h, { ...GOOD, risk: "medium", riskReason: "shared code" });
  h.setPr(pr());
  await h.s.tick();
  h.tick(20_000);
  await h.s.tick();
  await h.s.acceptRisk("web#1");
  h.setPr(pr({ headOid: "def456" }));
  await h.s.tick();
  h.s.verdict("f1", h.chats.find((c) => c.title === "Re-verify 1")!.id, { kind: "verification", approved: true, ...GOOD, risk: "high", riskReason: "now drops a table", summary: "hmm" });
  h.finish("Re-verify 1");
  await h.s.tick();
  await h.s.tick();
  assert.deepEqual(h.merged, []);
  assert.equal(h.runs()[0].riskNoted, "high");
  assert.match(h.comments.at(-1)!, /marked OK at 🟠 Medium but this round is 🔴 High/);
});

test("only a wish held at medium can be marked OK", async () => {
  const w = world({ enabled: true });
  assert.equal((await w.s.acceptRisk("web#9")).ok, false, "no such wish");
  const h = world({ enabled: true });
  await toOpenPrWith(h, { ...GOOD, risk: "high", riskReason: "migrates data" });
  h.setPr(pr());
  await h.s.tick();
  h.tick(20_000);
  await h.s.tick();
  const r = await h.s.acceptRisk("web#1");
  assert.equal(r.ok, false);
  assert.equal(h.runs()[0].acceptedRisk, undefined);
});

test("waitsForUser and workedMs: a wait for the user, ended or still on, is not the wish's time", () => {
  assert.equal(waitsForUser({ riskNoted: "high" }), true, "held for its risk");
  assert.equal(waitsForUser({ prLeft: true }), true, "opening the PR left to you");
  assert.equal(waitsForUser({ waitingFor: "you to merge PR #12 (auto-merge is off)" }), true);
  assert.equal(waitsForUser({ waitingFor: "you to resume it (everything is paused)" }), true, "paused");
  assert.equal(waitsForUser({ waitingFor: "PR #12: checks running" }), false);
  assert.equal(waitsForUser({}), false);
  const t0 = Date.parse("2026-11-14T10:00:00Z");
  const h = 3_600_000;
  assert.equal(workedMs({ startedAt: new Date(t0).toISOString() }, t0 + 2 * h), 2 * h);
  assert.equal(workedMs({ startedAt: new Date(t0).toISOString(), heldMs: 3 * h }, t0 + 4 * h), h, "an ended wait");
  assert.equal(workedMs({ startedAt: new Date(t0).toISOString(), heldMs: h, heldSince: new Date(t0 + 2 * h).toISOString() }, t0 + 5 * h), h, "an ended wait and one still on");
});

test("Max hours counts the time a wish works, not the time its PR waits for you to merge it", async () => {
  // Working past Max hours (2 by default): the user is asked.
  const slow = world({ enabled: true });
  await slow.s.tick();
  slow.s.verdict("f1", slow.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  slow.finish("Triage");
  await slow.s.tick();
  slow.tick(2 * 3_600_000 + 1000);
  await slow.s.tick();
  assert.equal(slow.runs()[0].stage, "needs-human");
  assert.match(slow.runs()[0].note ?? "", /more than 2 hour/);

  // Held at medium for the user for 3 hours: still held, and once marked OK it merges.
  const w = world({ enabled: true });
  await toOpenPrWith(w, { ...GOOD, risk: "medium", riskReason: "shared code" });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.equal(w.runs()[0].riskNoted, "medium", "held for the user");
  await w.s.tick();
  assert.ok(w.runs()[0].heldSince, "the wait is noted");
  w.tick(3 * 3_600_000);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr", "waiting for you is not the wish's time");
  assert.ok(!w.notes.some((n) => /needs you/.test(n)), "and nobody is told it needs them");
  assert.equal((await w.s.acceptRisk("web#1", "you")).ok, true);
  await w.s.tick();
  assert.deepEqual(w.merged, [12], "merged at the next tick, not stopped for the hours it waited");
  assert.equal(w.runs()[0].stage, "merged");
});

test("a held wish whose PR you merged by hand ends as merged, also once its feature archived itself", async () => {
  const w = world({ enabled: true });
  await toOpenPrWith(w, { ...GOOD, risk: "high", riskReason: "migrates data" });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.equal(w.runs()[0].riskNoted, "high", "held for the user");
  // Merged by hand; the sketch archives itself (and is forgotten) before the next tick; the merge closed the issue.
  w.setPrState("MERGED");
  w.dropFeature();
  w.setIssueOpen(false);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
  assert.match(w.comments.at(-1)!, /Merged\*\* in #12 \(merged by you\)/);
  assert.ok(!w.comments.some((c) => /feature or repo is gone/.test(c)), "not asked about a gone feature");
  assert.deepEqual(w.verdicts.map((v) => v.decision), ["merged-by-you"]);

  // GitHub cannot say: tried again at the next tick, nobody asked.
  const t = world({ enabled: true });
  await toOpenPrWith(t, { ...GOOD, risk: "high", riskReason: "migrates data" });
  t.setPr(pr());
  await t.s.tick();
  t.tick(20_000);
  await t.s.tick();
  t.dropFeature();
  t.setPrState(new Error("HTTP 502"));
  await t.s.tick();
  assert.equal(t.runs()[0].stage, "pr");
  assert.match(t.runs()[0].waitingFor ?? "", /trouble: HTTP 502/);
  t.setPrState("MERGED");
  await t.s.tick();
  assert.equal(t.runs()[0].stage, "merged");

  // Gone with its PR still open: the user is asked, as before.
  const g = world({ enabled: true });
  await toOpenPrWith(g, { ...GOOD, risk: "high", riskReason: "migrates data" });
  g.setPr(pr());
  await g.s.tick();
  g.dropFeature();
  await g.s.tick();
  assert.equal(g.runs()[0].stage, "needs-human");
  assert.match(g.comments.at(-1)!, /Its feature or repo is gone/);
});

test("a wish waiting for you whose PR you merged by hand is merged, not closed, once its feature is gone", async () => {
  const w = world({ enabled: true });
  await toOpenPrWith(w, { ...GOOD, risk: "high", riskReason: "migrates data" });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  // It had been paused for you (say, by an earlier escalation) while the PR was open.
  w.d.saveRuns((runs) => runs.map((r) => ({ ...r, stage: "needs-human" as const })));
  w.setPrState("MERGED");
  w.dropFeature();
  w.setIssueOpen(false);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
  assert.deepEqual(w.verdicts.map((v) => v.decision), ["merged-by-you"], "the issue closed by the merge is not a \"closed\" verdict");
});

/** A world driven to an open PR whose verification was approved with `verdict` (the PR is the verifier's commit, abc123). */
async function toOpenPrWith(w: ReturnType<typeof world>, verdict: { rubric: unknown; risk: "low" | "medium" | "high"; riskReason: string }) {
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify 1")!.id, { kind: "verification", approved: true, summary: "ok", ...verdict } as never);
  w.finish("Verify 1");
  await w.s.tick();
  w.finish("New chat"); // opened the PR
}

test("commits pushed after approval (a revision, a CI fix) are verified on their own before the PR is merged, with CI green", async () => {
  const w = world();
  await toOpenPrWith(w, GOOD);
  w.setPr(pr({ headOid: "def456" })); // a revision pushed; CI is green on it
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, [], "green CI on an unverified head is not enough");
  assert.equal(w.runs()[0].stage, "verifying");
  assert.equal(w.runs()[0].reverifies, 1);
  assert.deepEqual(w.runs()[0].reverifying, { from: "abc123", to: "def456" });
  assert.match(w.comments.at(-1)!, /Re-verifying.*abc123 → def456/);
  const re = w.chats.find((c) => c.title === "Re-verify 1")!;
  assert.ok(re, "its own fresh chat");
  assert.match(w.sent.at(-1)!.text, /git -C web diff abc123\.\.def456/);
  assert.match(w.sent.at(-1)!.text, /VerificationVerdict/);
  assert.notEqual(w.chats.find((c) => !WISH_CHAT_TITLE.test(c.title))?.id, re.id, "it is not taken for the implementer");

  const sentBefore = w.sent.length;
  w.s.verdict("f1", re.id, { kind: "verification", approved: true, ...GOOD, summary: "the revisions are right" });
  w.finish("Re-verify 1");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr");
  assert.equal(w.runs()[0].rounds, 1, "an approval of the delta is no extra round");
  assert.equal(w.runs()[0].verifiedHead, "def456");
  assert.equal(w.sent.length, sentBefore, "nothing to push: it is on the PR already");
  assert.match(w.comments.at(-1)!, /Re-verified/);
  await w.s.tick();
  assert.deepEqual(w.merged, [12], "merged at the commit that was verified");
});

test("a delta that is not approved goes back to the implementer and counts as a round; a head that keeps moving asks the user", async () => {
  const w = world({ enabled: true, maxRounds: 3 });
  await toOpenPrWith(w, GOOD);
  w.setPr(pr({ headOid: "def456" }));
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Re-verify 1")!.id, { kind: "verification", approved: false, summary: "The CI fix broke the null case", fixes: ["Restore it"], ...GOOD });
  w.finish("Re-verify 1");
  await w.s.tick();
  await reproduce(w);
  assert.equal(w.runs()[0].stage, "implementing");
  assert.equal(w.runs()[0].rounds, 2, "round 1 was the first approval; this one counts");
  assert.equal(w.runs()[0].reverifying, undefined);
  assert.match(w.sent.at(-1)!.text, /Restore it/);

  const e = world();
  await toOpenPrWith(e, GOOD);
  for (let i = 1; i <= 3; i++) {
    e.setPr(pr({ headOid: `h${i}` }));
    await e.s.tick();
    e.tick(20_000);
    await e.s.tick();
    assert.equal(e.runs()[0].stage, "verifying", `re-verification ${i}`);
    e.d.head = async () => `h${i}`;
    e.s.verdict("f1", e.chats.find((c) => c.title === `Re-verify ${i}`)!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
    e.finish(`Re-verify ${i}`);
    await e.s.tick();
  }
  e.setPr(pr({ headOid: "h4" }));
  await e.s.tick();
  e.tick(20_000);
  await e.s.tick();
  assert.equal(e.runs()[0].stage, "needs-human");
  assert.match(String(e.runs()[0].note), /keep being pushed to PR #12/);
});

test("what a wish's chats used is kept on its run; going over the budget asks the user, and carrying on starts the allowance afresh", async () => {
  const w = world({ enabled: true, maxUsd: 5 });
  let cost = 1.5;
  w.d.usage = () => ({ costUsd: cost, tokens: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 } });
  await w.s.tick(); // starts it
  await w.s.tick();
  assert.equal(w.runs()[0].usage?.costUsd, 1.5);
  assert.equal(w.runs()[0].stage, "triaging");
  cost = 5.01;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.match(String(w.runs()[0].note), /cost \$5\.01, over the \$5\.00 budget/);
  assert.equal(w.runs()[0].usage?.costUsd, 5.01);
  // The user raises nothing but answers: it carries on with a fresh allowance of the same size, not at once over it again.
  w.setLabels(["wish"]);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging");
  assert.equal(w.runs()[0].budgetBase, 5.01);
  cost = 7;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging", "$1.99 of its new $5.00");
  cost = 10.1;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
});

test("no budget set: no cap on what it costs; a merge says what it cost", async () => {
  const w = world();
  w.d.usage = () => ({ costUsd: 123 });
  await toOpenPrWith(w, GOOD);
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
  assert.match(w.comments.at(-1)!, /It cost \$123 of Claude usage in 2 round\(s\)/);
});

test("a round on what was pushed after approval never lowers the risk the whole was graded at", async () => {
  const w = world({ enabled: true, maxMergeRisk: "medium" });
  await toOpenPrWith(w, { ...GOOD, risk: "high", riskReason: "migrates data" });
  w.setPr(pr({ headOid: "def456" }));
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Re-verify 1")!.id, { kind: "verification", approved: true, ...GOOD, risk: "low", riskReason: "a one-line CI fix", summary: "fine" });
  w.finish("Re-verify 1");
  await w.s.tick();
  assert.equal(w.runs()[0].verified?.risk, "high", "the delta alone was low; the work is still high");
  assert.equal(w.runs()[0].verified?.riskReason, "migrates data");
  await w.s.tick();
  assert.deepEqual(w.merged, [], "above medium: still waits for the user");
  assert.match(w.comments.at(-1)!, /High merge risk/);
});

test("a commit that landed on the PR from outside (GitHub's apply suggestion) is verified once, at the PR's own head, not in a loop", async () => {
  const w = world();
  await toOpenPrWith(w, GOOD); // this worktree's head stays abc123: the fake never moves it
  w.setPr(pr({ headOid: "from-github" }));
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /abc123\.\.from-github/);
  w.s.verdict("f1", w.chats.find((c) => c.title === "Re-verify 1")!.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" });
  w.finish("Re-verify 1");
  await w.s.tick();
  assert.equal(w.runs()[0].verifiedHead, "from-github", "what was checked is the PR's commit, whatever this worktree has");
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
  assert.equal(w.runs()[0].reverifies, 1);
});

test("a hold ends when its reason does; a wish held for the user is not stopped by its budget", async () => {
  const w = world({ enabled: true, maxUsd: 5 });
  let cost = 1;
  w.d.usage = () => ({ costUsd: cost });
  await toOpenPrWith(w, { ...GOOD, risk: "medium", riskReason: "shared" });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.equal(w.runs()[0].riskNoted, "medium");
  cost = 9; // the user chats in the feature while the PR waits for them
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "pr", "no escalation while it waits for the user");
  // The PR is checked again and CI is running: not a hold any more.
  w.setPr(pr({ checks: { state: "pending", total: 2, passed: 1, failed: [], pending: 1 } }));
  await w.s.tick();
  assert.equal(w.runs()[0].riskNoted, undefined);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human", "over budget now that it is working again");
});

test("takeovers are counted on the issue: the 1st to 3rd succeed, the 4th is refused by hand", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  assert.equal(issue.claims[0].n ?? 0, 0);
  assert.equal((await b.s.takeOver("web", 1)).ok, true);
  assert.equal(holderOf(issue.claims)?.n, 1);
  assert.equal((await a.s.takeOver("web", 1)).ok, true);
  assert.equal(holderOf(issue.claims)?.n, 2);
  assert.equal((await b.s.takeOver("web", 1)).ok, true);
  assert.equal(holderOf(issue.claims)?.n, 3);
  const r = await a.s.takeOver("web", 1);
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.error : "", /taken over 3 times already/);
  assert.equal(holderOf(issue.claims)?.by, "mac", "the claim is untouched");
});

test("a quiet holder at the takeover cap is not taken over: needs-human and one comment", async () => {
  const { a, b, issue } = two();
  await a.s.tick();
  issue.claims[0] = { ...issue.claims[0], n: 3 };
  a.tick(3 * 3_600_000);
  await b.s.tick();
  await b.s.tick();
  assert.equal(issue.claims.length, 1, "no new claim");
  assert.deepEqual(b.runs(), []);
  assert.ok(issue.labels.includes("sc:needs-human"));
  assert.equal(b.comments.filter((c) => /taken over 3 times/.test(c)).length, 1, "commented once");
});

test("the orchestra's maxTakeovers caps takeovers by hand: with 1, the 2nd is refused", async () => {
  const { a, b, issue } = two({ settings: { enabled: true, maxRounds: 2, maxTakeovers: 1 } });
  await a.s.tick();
  assert.equal((await b.s.takeOver("web", 1)).ok, true);
  assert.equal(holderOf(issue.claims)?.n, 1);
  const before = issue.claims.length;
  const r = await a.s.takeOver("web", 1);
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.error : "", /taken over 1 times already \(the limit is 1\)/);
  assert.equal(issue.claims.length, before, "no new claim");
  assert.equal(holderOf(issue.claims)?.by, "mac", "the claim is untouched");
});

test("a quiet holder at the orchestra's maxTakeovers is not taken over: needs-human and one comment naming the cap", async () => {
  const { a, b, issue } = two({ settings: { enabled: true, maxRounds: 2, maxTakeovers: 2 } });
  await a.s.tick();
  issue.claims[0] = { ...issue.claims[0], n: 2 };
  a.tick(3 * 3_600_000);
  await b.s.tick();
  await b.s.tick();
  assert.equal(issue.claims.length, 1, "no new claim");
  assert.deepEqual(b.runs(), []);
  assert.ok(issue.labels.includes("sc:needs-human"));
  const capped = b.comments.filter((c) => /taken over 2 times/.test(c));
  assert.equal(capped.length, 1, "commented once");
  assert.match(capped[0], /at most 2\)/);
});

test("a takeover rolls an issue that is ahead of what exists back, and resumes from the plan on the issue", async () => {
  const { a, b, issue } = two({ evidenceB: { hasPlanComment: true, plan: "1. do it", hasBranch: false, prState: "none" } });
  await a.s.tick();
  issue.labels = ["wish", "sc:by:pc", "sc:verifying"];
  assert.equal((await b.s.takeOver("web", 1)).ok, true);
  assert.equal(b.comments.filter((c) => /Rolled back to "planned"/.test(c)).length, 1, "one comment saying what was rolled back");
  assert.equal(b.runs()[0].stage, "implementing", "starts at the audited stage, not triage");
  assert.ok(issue.labels.includes("sc:in-progress"));
  assert.ok(b.sent.at(-1)!.text.includes("1. do it"), "the plan on the issue is reused");
  assert.ok(!b.sent.some((m) => /Triage a wish/.test(m.text)));
});

test("a takeover where the evidence matches changes no stage and comments nothing", async () => {
  const { a, b, issue } = two({ evidenceB: { hasPlanComment: true, plan: "p", hasBranch: true, prState: "none" } });
  await a.s.tick();
  issue.labels = ["wish", "sc:by:pc", "sc:in-progress"];
  assert.equal((await b.s.takeOver("web", 1)).ok, true);
  assert.equal(b.comments.filter((c) => /Audit on takeover/.test(c)).length, 0);
  assert.equal(b.runs()[0].stage, "implementing");
});

/** A carrier other than GitHub (a Commission's Slack thread), on its own fake: what reaches it, and only it. */
function fakeCarrier(issue: FakeIssue = fakeIssue()) {
  const comments: string[] = [];
  const stages: WishStage[] = [];
  const carrier: WishIssue = {
    comment: async (_p, _n, body) => void comments.push(body),
    setStage: async (_p, _n, s) => {
      stages.push(s);
      issue.labels = [...issue.labels.filter((l) => !l.startsWith("sc:") || l.startsWith("sc:by:")), ...(s === "new" ? [] : [WISH_STAGE_LABELS[s].label])];
    },
    labels: async () => issue.labels,
    claims: async () => [...issue.claims],
    audit: async () => ({ stage: stageOf(issue.labels), hasPlanComment: false, hasBranch: false, prState: "none" as const }),
    claim: async (_p, _n, c) => {
      const id = issue.nextId++;
      issue.claims.push({ id, ...c });
      return id;
    },
    beat: async (_p, id, c) => void (issue.claims = issue.claims.map((x) => (x.id === id ? { id, ...c } : x))),
    unclaim: async (_p, id) => void (issue.claims = issue.claims.filter((x) => x.id !== id)),
    setHolder: async (_p, _n, by) => void (issue.labels = [...issue.labels.filter((l) => !l.startsWith("sc:by:")), ...(by ? [`sc:by:${by}`] : [])]),
    addNeeds: async () => {},
    open: async () => true,
    view: async () => ({ title: "Dark mode", body: "Make it dark", comments: comments.map((body) => ({ author: "sc", body })), trusted: true }),
  };
  return { carrier, issue, comments, stages };
}

/** A Commission: a Slack thread whose first message's ts (1734000000.123456) is its number. */
const commission = (): Wish => ({ ...wish(5), number: 1734000000123456, title: "Dark mode", url: "https://acme.slack.com/archives/C1/p1734000000123456", carrier: "slack" });

test("a Commission is worked through its own carrier: claimed, staged and commented there, never on GitHub", async () => {
  const slack = fakeCarrier();
  const w = world(undefined, undefined, { list: () => [commission()] });
  w.d.carriers = { slack: slack.carrier };
  const titles: string[] = [];
  const create = w.d.createFeature;
  w.d.createFeature = (input) => (titles.push(input.title ?? ""), create(input));
  await w.s.tick();
  const run = w.runs()[0];
  assert.equal(run.key, "web~1734000000123456", "its own key: it never meets issue #1734000000123456");
  assert.equal(run.carrier, "slack");
  assert.equal(run.stage, "triaging");
  assert.equal(slack.issue.claims.length, 1, "claimed in its thread");
  assert.ok(slack.issue.labels.includes("sc:by:pc"));
  assert.deepEqual(slack.stages, ["triaging"]);
  assert.deepEqual(titles, ["Dark mode"], "no #number in its feature's title");
  assert.equal(w.d.feature("f1")?.wish?.carrier, "slack");
  assert.deepEqual([w.comments, w.stages, w.issue.claims], [[], [], []], "GitHub is never touched");

  const triage = w.chats.find((c) => c.title === "Triage")!;
  w.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "1. Add a dark theme", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.match(slack.comments.at(-1)!, /1\. Add a dark theme/, "the plan is posted in its thread");
  assert.deepEqual(w.comments, []);
});

test("a Commission is left alone by an instance without its carrier; Take over finds it by carrier and number", async () => {
  const none = world(undefined, undefined, { list: () => [commission()] });
  await none.s.tick();
  assert.deepEqual(none.runs(), [], "no Slack here: not started");
  assert.deepEqual(none.issue.claims, []);

  const slack = fakeCarrier();
  const w = world(undefined, undefined, { list: () => [commission()] });
  w.d.carriers = { slack: slack.carrier };
  assert.equal((await w.s.takeOver("web", 1734000000123456)).ok, false, "not an issue with that number");
  assert.equal((await w.s.takeOver("web", 1734000000123456, "slack")).ok, true);
  assert.equal(w.runs()[0].key, "web~1734000000123456");
  assert.equal(slack.issue.claims.length, 1);
});

test("a Commission's feature without a run is restored with its carrier and title", () => {
  const w = world();
  const f = { id: "f9", title: "Dark mode", archived: false, line: "chn", wish: { repo: "web", number: 1734000000123456, url: "u", carrier: "slack" } } as Feature;
  assert.equal(w.s.restore([f], () => undefined), 1);
  assert.deepEqual(
    (({ key, carrier, title }) => ({ key, carrier, title }))(w.runs()[0]),
    { key: "web~1734000000123456", carrier: "slack", title: "Dark mode" },
  );
});

test("a Commission from Slack end to end: claimed and staged in its thread, triage asks there, your reply carries it on, the plan is posted there", async () => {
  const slack = fakeSlack(clock.now);
  const c = new Commissions({ slack: slack.api, channelOf: () => "C1", people: () => ["U1"], run: async () => "[]", now: () => clock.now });
  const w = world();
  w.d.carriers = { slack: c };
  w.d.listWishes = (r) => c.list(r);
  const ts = slack.say("C1", "U1", "Add a dark mode toggle");
  const n = tsToNumber(ts)!;
  const card = () => parseCard(slack.thread("C1", ts).find((m) => parseCard(m.metadata as never))?.metadata as never);
  const emoji = () => slack.message("C1", ts)?.reactions?.filter((r) => r.users?.includes("UBOT")).map((r) => r.name);

  await w.s.tick();
  assert.equal(w.runs()[0].key, `web~${n}`);
  assert.equal(card()?.stage, "triaging");
  assert.deepEqual(emoji(), ["mag"]);
  assert.equal(holderOf(await c.claims("/w", n))?.by, "pc", "claimed in the thread");
  assert.match(w.sent.at(-1)!.text, /Add a dark mode toggle/, "triage reads your message");

  const triage = w.chats.find((x) => x.title === "Triage")!;
  w.s.verdict("f1", triage.id, { kind: "triage", ready: false, questions: ["Which pages?"] });
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.equal(card()?.stage, "needs-human");
  assert.deepEqual(emoji(), ["raised_hand"]);
  assert.match(slack.thread("C1", ts).at(-1)?.text ?? "", /needs more[\s\S]*Which pages\?/, "the question is asked in the thread");

  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human", "waits for you");
  slack.say("C1", "U1", "Only the settings page", ts);
  w.tick(30_000);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging", "your reply carried it on");
  assert.equal(card()?.stage, "triaging");
  w.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "1. Add a theme switch to settings", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.match(slack.thread("C1", ts).at(-1)?.text ?? "", /Superconductor's plan[\s\S]*theme switch/);
  assert.deepEqual(emoji(), ["hammer_and_wrench"]);
  assert.deepEqual([w.comments, w.stages, w.issue.claims], [[], [], []], "GitHub is never touched");
});

/** Two instances on one Slack channel, each with its own Commissions carrier (as two machines would be). */
function twoOnSlack(b: Partial<InstanceIdentity>) {
  const slack = fakeSlack(clock.now);
  const on = (w: ReturnType<typeof world>) => {
    const c = new Commissions({ slack: slack.api, channelOf: () => "C1", people: () => ["U1"], run: async () => "[]", now: () => clock.now });
    w.d.carriers = { slack: c };
    w.d.listWishes = (r) => c.list(r);
    return c;
  };
  const a = world(undefined, undefined, { me: { name: "pc", tags: ["windows"] } });
  const bw = world(undefined, undefined, { me: { name: "mac", ...b }, shared: true });
  return { slack, a, b: bw, ca: on(a), cb: on(bw) };
}

test("a Commission backed off with questions is asked in its thread, and your reply there lets an instance with the tags take it", async () => {
  const { slack, a, b } = twoOnSlack({ tags: ["mac"] });
  const ts = slack.say("C1", "U1", "Fix the iOS share sheet");
  const card = () => parseCard(slack.thread("C1", ts).find((m) => parseCard(m.metadata as never))?.metadata as never);

  await a.s.tick();
  const triage = a.chats.find((x) => x.title === "Triage")!;
  a.s.verdict("f1", triage.id, { kind: "triage", ready: false, needs: ["mac"], questions: ["Which iOS versions?"] });
  a.finish("Triage");
  await a.s.tick();
  const asked = slack.thread("C1", ts).at(-1)?.text ?? "";
  assert.match(asked, /Which iOS versions\?[\s\S]*lacks mac[\s\S]*Reply in this thread/, "the questions and how to answer them, in Slack's words");
  assert.doesNotMatch(asked, /sc:needs-human/, "no label to remove in Slack");
  assert.equal(card()?.stage, "needs-human");

  await b.s.tick();
  assert.deepEqual(b.runs(), [], "it waits for you");
  slack.say("C1", "U1", "iOS 17 and up", ts);
  b.tick(30_000);
  await b.s.tick();
  assert.equal(b.runs()[0]?.stage, "triaging", "your reply in the thread answered it: the Mac took it");
  assert.match(b.sent.at(-1)!.text, /iOS 17 and up/, "triage reads your answer");
  assert.deepEqual([a.comments, b.comments], [[], []], "GitHub is never touched");
});

test("a Commission at the takeover cap is asked about in its thread; your reply there lets it be taken over, counting afresh", async () => {
  const { slack, a, b, ca } = twoOnSlack({ tags: ["windows"] });
  const ts = slack.say("C1", "U1", "Add a dark mode toggle");
  const n = tsToNumber(ts)!;
  await b.s.tick();
  // The Mac's claim has had 3 takeovers already, and the Mac goes quiet.
  const claim = slack.thread("C1", ts).find((m) => parseClaimMetadata(1, m.metadata as never))!;
  const json = JSON.parse((claim.metadata as { event_payload: { json: string } }).event_payload.json) as Record<string, unknown>;
  (claim.metadata as { event_payload: { json: string } }).event_payload.json = JSON.stringify({ ...json, n: 3 });
  a.tick(3 * 3_600_000);
  await a.s.tick();
  await a.s.tick();
  const capped = slack.thread("C1", ts).filter((m) => /taken over 3 times/.test(m.text ?? ""));
  assert.equal(capped.length, 1, "said once");
  assert.match(capped[0].text ?? "", /reply in this thread to let it go on/);
  assert.doesNotMatch(capped[0].text ?? "", /sc:needs-human/);
  assert.deepEqual(a.runs(), [], "not taken over");

  slack.say("C1", "U1", "Go ahead, the Mac is gone for good", ts);
  a.tick(30_000);
  await a.s.tick();
  assert.equal(a.runs()[0]?.stage, "triaging", "your reply lifted the cap");
  assert.deepEqual((({ by, n: k }) => ({ by, n: k }))(holderOf(await ca.claims("/w", n))!), { by: "pc", n: 1 }, "its takeovers count afresh");
});

test("a held wish its carrier says you marked OK (a 👍 in a Commission's thread) merges at medium, as OK at Medium does", async () => {
  const w = world({ enabled: true }); // the orchestra merges only low by itself
  let approved = false;
  w.d.issue.riskApproved = async () => approved;
  w.d.issue.riskOkHint = "React 👍 here.";
  await toOpenPrWith(w, { ...GOOD, risk: "medium", riskReason: "shared code" });
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, []);
  assert.equal(w.runs()[0].riskNoted, "medium");
  const held = w.comments.at(-1)!;
  assert.ok(held.startsWith("⏸ **PR #12 waits for you to merge it**") && held.endsWith("React 👍 here."), "the hold says how to OK it");
  await w.s.tick();
  assert.deepEqual(w.merged, [], "no 👍 yet: it waits");
  approved = true;
  await w.s.tick();
  assert.equal(w.runs()[0].acceptedRisk?.by, "you (👍 in Slack)");
  assert.ok(w.comments.at(-1)!.includes("Marked OK at 🟠 Medium risk by you (👍 in Slack)"));
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
});

test("a 👍 never OKs high risk, and a hold at high does not offer it", async () => {
  const h = world({ enabled: true });
  h.d.issue.riskApproved = async () => true;
  h.d.issue.riskOkHint = "React 👍 here.";
  await toOpenPrWith(h, { ...GOOD, risk: "high", riskReason: "migrates data" });
  h.setPr(pr());
  await h.s.tick();
  h.tick(20_000);
  await h.s.tick();
  await h.s.tick();
  assert.deepEqual(h.merged, []);
  assert.equal(h.runs()[0].acceptedRisk, undefined);
  assert.ok(!h.comments.some((c) => c.includes("React 👍 here.")));
});

test("a failing issue write during release is logged under its name and the release still resolves", async () => {
  const { w } = await asked();
  const entries: { scope: string; msg: string; err?: unknown }[] = [];
  const note = (scope: string, msg: string, err?: unknown) => void entries.push({ scope, msg, err });
  w.d.logger = { debug: note, info: note, warn: note, error: note };
  w.d.issue.setStage = async () => {
    throw new Error("boom setStage");
  };
  w.d.issue.unclaim = async () => {
    throw new Error("boom unclaim");
  };
  assert.deepEqual(await w.s.release("web#1"), { ok: true, value: undefined });
  const scopes = entries.map((e) => e.scope);
  assert.ok(scopes.includes("supervisor.setStage"), scopes.join());
  assert.ok(scopes.includes("supervisor.unclaim"), scopes.join());
  assert.match(String((entries.find((e) => e.scope === "supervisor.setStage")!.err as Error).message), /boom setStage/);
});

test("a wish whose chat the usage limit stopped waits for the limit: no verification, no nudge, no escalation", async () => {
  const w = world();
  await w.s.tick();
  const triage = w.chats.find((c) => c.title === "Triage")!;
  // Triage stopped by the limit before its verdict: not nudged, it waits.
  Object.assign(w.finish("Triage"), { quota: true });
  const asked = w.sent.length;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging");
  assert.equal(w.runs()[0].waitingFor, "the usage limit to reset (or to be resumed)");
  assert.equal(w.sent.length, asked, "no nudge into a stopped chat");
  delete (triage as { quota?: boolean }).quota;
  w.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "x", done: DONE });
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  // The implementer stopped by the limit mid-work: no verification yet.
  const main = Object.assign(w.finish("New chat"), { quota: true });
  await w.s.tick();
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.equal(w.runs()[0].waitingFor, "the usage limit to reset (or to be resumed)");
  delete (main as { quota?: boolean }).quota;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "verifying", "resumed and finished: on to verification");
});

// The shadow trial of a raised "Merges up to" (core/verdictlog.ts), and the verdict log.
const TRIAL: MergeShadow = { from: "low", to: "medium", since: "2026-11-14T09:00:00Z", agreed: 0 };
const MEDIUM = { ...GOOD, risk: "medium" as const, riskReason: "shared code" };

/** A world in a shadow trial (low → medium), driven to an open, otherwise-ready PR at `risk`, held or merged. */
async function inTrial(risk: typeof MEDIUM | typeof GOOD = MEDIUM, shadow: Partial<MergeShadow> = {}, settings: UnsupervisedSettings = { enabled: true, maxMergeRisk: "medium" }) {
  const w = world(settings, {}, { shadows: { chn: { ...TRIAL, ...shadow } } });
  await toOpenPrWith(w, risk);
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  return w;
}

test("in a shadow trial a medium PR is not merged: it says once that it would have merged, and waits for you", async () => {
  const w = await inTrial();
  assert.deepEqual(w.merged, [], "held, though the orchestra now merges medium");
  assert.equal(w.runs()[0].stage, "pr");
  assert.equal(w.runs()[0].shadowHeld, true);
  const said = w.comments.filter((c) => c.startsWith("🧪"));
  assert.equal(said.length, 1);
  assert.match(said[0], /Would have merged\*\* PR #12 \(🟠 Medium: shared code\) — shadow trial for "Merges up to 🟠 Medium": 0 of 3 agreements/);
  assert.match(String(w.runs()[0].waitingFor), /would have merged PR #12/);
  await w.s.tick();
  await w.s.tick();
  assert.equal(w.comments.filter((c) => c.startsWith("🧪")).length, 1, "said once");
  assert.equal(w.paused.length, 0, "it waits; it is not an escalation");
});

test("in a shadow trial low-risk PRs merge as before", async () => {
  const w = await inTrial(GOOD);
  assert.deepEqual(w.merged, [12]);
  assert.equal(w.comments.filter((c) => c.startsWith("🧪")).length, 0);
  assert.equal(w.shadows.chn?.agreed, 0, "an auto-merge is no agreement");
  assert.equal(w.verdicts.length, 1);
  assert.equal(w.verdicts[0].decision, "auto-merged");
  assert.equal(w.verdicts[0].agreed, undefined, "nobody decided");
});

test("marking it OK counts one agreement and merges it; the record says so once", async () => {
  const w = await inTrial();
  const r = await w.s.acceptRisk("web#1", "you");
  assert.equal(r.ok, true);
  assert.match(r.ok ? r.value : "", /1 of 3 agreements/);
  assert.equal(w.shadows.chn?.agreed, 1);
  assert.match(w.comments.at(-1)!, /Marked OK at 🟠 Medium risk by you\*\* \(shadow trial for "Merges up to 🟠 Medium": 1 of 3 agreements\)/);
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
  await w.s.tick();
  assert.equal(w.shadows.chn?.agreed, 1, "not counted again at the merge");
  assert.equal(w.verdicts.length, 1, "one record per wish end");
  assert.deepEqual(
    { decision: w.verdicts[0].decision, fate: w.verdicts[0].fate, risk: w.verdicts[0].risk, shadow: w.verdicts[0].shadow, agreed: w.verdicts[0].agreed, by: w.verdicts[0].by, pr: w.verdicts[0].pr, approved: w.verdicts[0].approved },
    { decision: "marked-ok", fate: "merged", risk: "medium", shadow: true, agreed: true, by: "you", pr: 12, approved: true },
  );
});

test("after the trial's agreements medium merges by itself, with no hold", async () => {
  const w = await inTrial(MEDIUM, { agreed: 2 });
  await w.s.acceptRisk("web#1");
  assert.equal(w.shadows.chn, undefined, "the third agreement ends the trial");
  assert.ok(w.notes.some((n) => /🟠 Medium now merges by itself in chn/.test(n)));
  await w.s.tick();
  assert.deepEqual(w.merged, [12]);
  // The next medium wish, in the same orchestra (the same state): merged by itself.
  const n2 = world({ enabled: true, maxMergeRisk: "medium" }, {}, { shadows: w.shadows });
  await toOpenPrWith(n2, MEDIUM);
  n2.setPr(pr());
  await n2.s.tick();
  n2.tick(20_000);
  await n2.s.tick();
  assert.deepEqual(n2.merged, [12]);
  assert.equal(n2.comments.filter((c) => c.startsWith("🧪") || c.startsWith("⏸")).length, 0);
  assert.equal(n2.verdicts[0].decision, "auto-merged");
});

test("a merge by hand in a shadow hold is an agreement", async () => {
  const w = await inTrial(MEDIUM, { agreed: 1 });
  w.setPr(pr({ state: "MERGED" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
  assert.equal(w.shadows.chn?.agreed, 2);
  assert.equal(w.verdicts.length, 1);
  assert.equal(w.verdicts[0].decision, "merged-by-you");
  assert.equal(w.verdicts[0].agreed, true);
});

test("Would not merge resets the count and escalates; logged once as a disagreement", async () => {
  const w = await inTrial(MEDIUM, { agreed: 2 });
  assert.equal((await w.s.rejectShadow("web#9")).ok, false, "no such wish");
  const r = await w.s.rejectShadow("web#1", "you");
  assert.equal(r.ok, true);
  assert.equal(w.shadows.chn?.agreed, 0, "the count starts again");
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.deepEqual(w.paused, ["f1"]);
  assert.ok(w.issue.labels.includes("sc:needs-human"));
  assert.match(w.comments.at(-1)!, /⏸ \*\*Superconductor needs you:\*\* you would not merge PR #12 \(🟠 Medium: shared code\).*starts its count again \(0 of 3\)/);
  assert.deepEqual(w.merged, []);
  assert.equal(w.verdicts.length, 1);
  assert.deepEqual({ decision: w.verdicts[0].decision, fate: w.verdicts[0].fate, agreed: w.verdicts[0].agreed, shadow: w.verdicts[0].shadow }, { decision: "would-not-merge", fate: "open", agreed: false, shadow: true });
  // Merged by you later: the decision was already recorded.
  w.setPr(pr({ state: "MERGED" }));
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
  assert.equal(w.verdicts.length, 1);
  assert.equal(w.shadows.chn?.agreed, 0);
});

test("a PR closed in a shadow hold is a disagreement: the count resets and the wish asks you, no new PR", async () => {
  const w = await inTrial(MEDIUM, { agreed: 2 });
  const asked = w.sent.length;
  w.setPr(pr({ state: "CLOSED" }));
  await w.s.tick();
  assert.equal(w.shadows.chn?.agreed, 0);
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.match(w.comments.at(-1)!, /PR #12 was closed without merging while it waited in the shadow trial/);
  assert.equal(w.sent.length, asked, "the implementer is not asked for a new PR");
  assert.deepEqual({ decision: w.verdicts[0].decision, fate: w.verdicts[0].fate, agreed: w.verdicts[0].agreed }, { decision: "closed", fate: "closed", agreed: false });
  assert.equal(w.verdicts.length, 1);
});

test("an issue closed in a shadow hold is a disagreement, and ends the wish", async () => {
  const w = await inTrial(MEDIUM, { agreed: 1 });
  w.setIssueOpen(false);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "merged");
  assert.equal(w.runs()[0].note, "Its issue was closed.");
  assert.equal(w.shadows.chn?.agreed, 0);
  assert.deepEqual({ decision: w.verdicts[0].decision, fate: w.verdicts[0].fate }, { decision: "issue-closed", fate: "open" });
  await w.s.tick();
  assert.equal(w.verdicts.length, 1);
});

test("a setting lowered back to where the trial began holds as before: no trial", async () => {
  const w = await inTrial(MEDIUM, {}, { enabled: true, maxMergeRisk: "low" });
  assert.deepEqual(w.merged, []);
  assert.equal(w.comments.filter((c) => c.startsWith("🧪")).length, 0);
  assert.equal(w.comments.filter((c) => c.startsWith("⏸")).length, 1, "the plain hold");
  assert.equal((await w.s.rejectShadow("web#1")).ok, false, "nothing to reject outside a trial");
  const ok = await w.s.acceptRisk("web#1");
  assert.match(ok.ok ? ok.value : "", /Marked OK at 🟠 Medium risk/);
  assert.equal(w.shadows.chn?.agreed, 0, "no trial counts");
});

test("a trial raised to high holds medium and high; Trial merges 0 means no trial", async () => {
  const h = await inTrial({ ...GOOD, risk: "high" as never, riskReason: "migrates data" } as never, { to: "high" }, { enabled: true, maxMergeRisk: "high" });
  assert.deepEqual(h.merged, []);
  assert.match(h.comments.find((c) => c.startsWith("🧪")) ?? "", /🔴 High: migrates data\) — shadow trial for "Merges up to 🔴 High"/);
  const ok = await h.s.acceptRisk("web#1");
  assert.equal(ok.ok, true, "high can be marked OK in a trial");
  await h.s.tick();
  assert.deepEqual(h.merged, [12]);
  const none = await inTrial(MEDIUM, {}, { enabled: true, maxMergeRisk: "medium", shadowMerges: 0 });
  assert.deepEqual(none.merged, [12]);
});

test("letting a wish go is logged as abandoned, once", async () => {
  const w = await inTrial();
  await w.s.release("web#1");
  assert.equal(w.verdicts.length, 1);
  assert.deepEqual({ decision: w.verdicts[0].decision, fate: w.verdicts[0].fate, agreed: w.verdicts[0].agreed }, { decision: "abandoned", fate: "open", agreed: undefined });
  assert.equal(w.shadows.chn?.agreed, 0, "letting go is no decision on the verdict");
});

// Unattended runs (#120): stalls retried with a backoff, the attempt told to the agent, caps per machine and on turns, wish dependencies.

test("retryPrompt says the attempt and why the one before failed, before the prompt; backoffMs doubles from 30 s up to 5 minutes", () => {
  const t = retryPrompt("Implement it.", 2, 3, "no agent event for 5 minutes in implementation");
  assert.match(t, /^This is attempt 2 of 3\. The previous attempt failed: no agent event for 5 minutes in implementation\. Check what is already done in the worktree before redoing it\./);
  assert.ok(t.endsWith("\n\nImplement it."));
  assert.deepEqual([1, 2, 3, 4, 5, 6, 10].map(backoffMs), [30_000, 60_000, 120_000, 240_000, 300_000, 300_000, 300_000]);
  assert.equal(MAX_ATTEMPTS, 3);
});

/** A world driven to implementing, with the implementer running and interrupts recorded (an interrupt ends its turn). */
async function implementing() {
  const w = world();
  await w.s.tick();
  w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "1. Add it.", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  const main = w.chats.find((c) => c.title === "New chat")!;
  main.lastEventAt = clock.now;
  const interrupted: string[] = [];
  w.d.chat.interrupt = async (id) => {
    interrupted.push(id);
    const c = w.chats.find((x) => x.id === id)!;
    c.running = false;
    c.turns++;
  };
  return { w, main, interrupted };
}

test("a stalled implementer is interrupted and its step sent again after the backoff, saying the attempt; the third stall asks the user", async () => {
  const { w, main, interrupted } = await implementing();
  const prompt = w.sent.at(-1)!.text;
  w.tick(STALL_MS); // exactly 5 minutes: not yet
  await w.s.tick();
  assert.deepEqual(interrupted, [], "quiet for 5 minutes and a second is needed");
  w.tick(60_000);
  await w.s.tick();
  assert.deepEqual(interrupted, [main.id]);
  let r = w.runs()[0];
  assert.equal(r.attempt, 2);
  assert.match(String(r.lastFailure), /^no agent event for 5 minutes in implementation \(last activity 2026-11-14T10:0\d:\d\d\.\d{3}Z\)$/);
  assert.equal(Date.parse(r.retryAt!) - clock.now, 30_000, "first retry after 30 s");
  assert.match(w.comments.at(-1)!, /Stalled.*interrupted; trying again in 30 s \(attempt 2 of 3\)/);
  assert.ok(w.logs.some((l) => /no agent event for 5 minutes/.test(l)));
  assert.equal(r.stage, "implementing");
  const sentBefore = w.sent.length;
  // Its turn ended (interrupted): it is not taken for done and verified; it waits for the retry.
  w.tick(10_000);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
  assert.equal(w.sent.length, sentBefore, "not before retryAt");
  assert.match(String(w.runs()[0].waitingFor), /retry of the implementation \(attempt 2 of 3\)/);
  w.tick(20_000);
  await w.s.tick();
  assert.equal(w.sent.length, sentBefore + 1);
  const retry = w.sent.at(-1)!;
  assert.equal(retry.chat, main.id);
  assert.match(retry.text, /^This is attempt 2 of 3\. The previous attempt failed: no agent event for 5 minutes in implementation/);
  assert.ok(retry.text.endsWith(prompt), "the step's own prompt follows");
  assert.equal(w.runs()[0].retryAt, undefined);

  // Stalls again: 60 s backoff, attempt 3.
  main.lastEventAt = clock.now;
  w.tick(STALL_MS + 1);
  await w.s.tick();
  r = w.runs()[0];
  assert.equal(r.attempt, 3);
  assert.equal(Date.parse(r.retryAt!) - clock.now, 60_000, "then 60 s");
  w.tick(60_000);
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /^This is attempt 3 of 3\./);

  // A third stall: the user.
  main.lastEventAt = clock.now;
  w.tick(STALL_MS + 1);
  await w.s.tick();
  r = w.runs()[0];
  assert.equal(r.stage, "needs-human");
  assert.match(String(r.note), /It stalled: 3 attempts at the implementation did not finish; the last: no agent event for 5 minutes/);
  assert.equal(interrupted.length, 3);
});

test("the implementer's turn ending normally after a retry moves it on to verification, and the next step's attempts count afresh", async () => {
  const { w } = await implementing();
  w.tick(STALL_MS + 1);
  await w.s.tick();
  w.tick(30_000);
  await w.s.tick();
  assert.equal(w.runs()[0].attempt, 2);
  w.finish("New chat");
  await w.s.tick();
  const r = w.runs()[0];
  assert.equal(r.stage, "verifying");
  assert.equal(r.attempt, undefined);
  assert.equal(r.lastFailure, undefined);
  assert.match(String(r.stepPrompt), /VerificationVerdict/, "the verifier's prompt is kept for its own retries");
});

test("a chat with recent events, or waiting on an ask or on the usage limit, is not stalled; nor is one whose session gives no times", async () => {
  const { w, main, interrupted } = await implementing();
  // Busy: an event 4 minutes ago, however long the turn.
  for (let i = 0; i < 5; i++) {
    w.tick(4 * 60_000);
    main.lastEventAt = clock.now;
    await w.s.tick();
  }
  assert.deepEqual(interrupted, []);
  // The usage limit stopped it (and it still reads as running): it waits for the limit.
  main.quota = true;
  w.tick(STALL_MS + 1);
  await w.s.tick();
  assert.deepEqual(interrupted, []);
  delete main.quota;
  // No time from the session (none live): nothing to go by.
  delete main.lastEventAt;
  await w.s.tick();
  assert.deepEqual(interrupted, []);
  assert.equal(w.runs()[0].stage, "implementing");
  // Waiting on the user's answer: that is the user's, not a stall.
  main.lastEventAt = clock.now - STALL_MS - 1;
  main.waiting = "May I run rm?";
  await w.s.tick();
  assert.deepEqual(interrupted, []);
  assert.equal(w.runs()[0].stage, "needs-human");
});

test("a stalled triage or verifier chat is retried too; an interrupt that did not stop it ends its session first", async () => {
  const w = world();
  await w.s.tick();
  const triage = w.chats.find((c) => c.title === "Triage")!;
  triage.lastEventAt = clock.now;
  const stopped: string[] = [];
  w.d.chat.stop = (id) => {
    stopped.push(id);
    w.chats.find((x) => x.id === id)!.running = false;
  };
  w.tick(STALL_MS + 1);
  await w.s.tick();
  assert.equal(w.runs()[0].attempt, 2);
  assert.match(String(w.runs()[0].lastFailure), /in triage/);
  assert.equal(triage.running, true, "the fake interrupt does nothing: still running");
  w.tick(30_000);
  await w.s.tick();
  assert.deepEqual(stopped, [triage.id]);
  assert.match(w.sent.at(-1)!.text, /^This is attempt 2 of 3[\s\S]*TriageVerdict/);
  // It answers this time.
  w.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "p", done: DONE });
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
});

test("a chat that ended without its verdict is asked again as the next attempt, saying so", async () => {
  const w = world();
  await w.s.tick();
  w.finish("Triage");
  await w.s.tick();
  assert.equal(w.runs()[0].nudged, true);
  assert.equal(w.runs()[0].attempt, 2);
  assert.match(w.sent.at(-1)!.text, /^This is attempt 2 of 3\. The previous attempt failed: your turn ended without a verdict\.[\s\S]*Give your verdict with TriageVerdict/);
});

test("Max turns: over the cap asks the user with the count; under it, or none set, it carries on; carrying on counts afresh", async () => {
  const w = world({ enabled: true, maxTurns: 40 });
  let turns = 10;
  w.d.turns = () => turns;
  await w.s.tick();
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging");
  turns = 40;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging", "at the cap is not over it");
  turns = 41;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "needs-human");
  assert.equal(w.runs()[0].note, "It has taken 41 agent turns, over the 40-turn cap for a wish; raise it in Configure → Unsupervised, then carry on.");
  w.setLabels(["wish"]);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging");
  assert.equal(w.runs()[0].turnsBase, 41);
  turns = 70;
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging", "29 of its new 40");

  const none = world();
  none.d.turns = () => 10_000;
  await none.s.tick();
  await none.s.tick();
  assert.equal(none.runs()[0].stage, "triaging", "no cap set");
});

test("pickWishes: the machine's room counts runs of every orchestra; blocked wishes wait and the next oldest is taken", () => {
  const o = { line: "chn", settings: { enabled: true, parallel: 3 }, repos: [{ name: "web", path: "/w", parallel: 2 }, { name: "api", path: "/a" }] };
  const all = [wish(1), wish(2), wish(3), wish(4, "api")];
  assert.deepEqual(pickWishes(o, all, []).map((w) => w.number), [1, 2, 4], "the repo's cap still holds");
  // Two wishes in flight in another orchestra, and room for three on this machine: one more here.
  const elsewhere = [{ key: "lib#1", repo: "lib", line: "other", stage: "implementing" } as WishRun, { key: "lib#2", repo: "lib", line: "other", stage: "pr" } as WishRun];
  const room = 3 - elsewhere.length;
  assert.deepEqual(pickWishes(o, all, elsewhere, undefined, undefined, undefined, { machineRoom: room }).map((w) => w.number), [1]);
  assert.deepEqual(pickWishes(o, all, elsewhere, undefined, undefined, undefined, { machineRoom: 0 }), []);
  assert.deepEqual(pickWishes(o, all, [], undefined, undefined, undefined, { blocked: new Set(["web#1"]) }).map((w) => w.number), [2, 3, 4], "#1 waits; the next oldest is taken");
});

test("a wish blocked by an open issue is not started; once that issue is closed it is, on a later tick; an unreadable blocker blocks", async () => {
  let open = true;
  const looked: number[] = [];
  const w = world({ enabled: true }, {}, { list: () => [{ ...wish(1), body: "Needs the API first.\n\nBlocked by #7" }] });
  w.d.issue.open = async (_p, n) => {
    looked.push(n);
    if (n !== 7) return true;
    return open;
  };
  await w.s.tick();
  assert.equal(w.runs().length, 0, "#7 is open");
  assert.deepEqual(looked, [7]);
  w.d.issue.open = async () => {
    throw new Error("gh: HTTP 502");
  };
  await w.s.tick();
  assert.equal(w.runs().length, 0, "cannot tell: fail closed");
  open = false;
  w.d.issue.open = async (_p, n) => (n === 7 ? open : true);
  await w.s.tick();
  assert.equal(w.runs()[0]?.stage, "triaging", "#7 closed: it starts");
});

test("the machine's cap: nothing starts while this machine has as many wishes in flight", async () => {
  const w = world({ enabled: true, parallel: 5 });
  w.d.machineParallel = () => 1;
  w.d.saveRuns(() => [{ key: "lib#9", repo: "lib", number: 9, title: "x", url: "u", line: "other", stage: "implementing", rounds: 0, startedAt: "2026-11-14T09:00:00Z", updatedAt: "2026-11-14T09:00:00Z", claimId: 1, featureId: "gone" } as WishRun]);
  // Only startNew is under test: the other orchestra's run is left alone (its feature is elsewhere).
  const s = w.s as unknown as { startNew(o: ReturnType<SupervisorDeps["orchestras"]>[number]): Promise<void> };
  await s.startNew(w.d.orchestras()[0]);
  assert.equal(w.runs().filter((r) => r.key === "web#1").length, 0, "1 in flight elsewhere, cap 1");
  w.d.machineParallel = () => 2;
  await s.startNew(w.d.orchestras()[0]);
  assert.equal(w.runs().find((r) => r.key === "web#1")?.stage, "triaging");
});

// ---- what done means, the repo's scored example verdicts, and reproducing blocking findings (#118)

/** A wish triaged ready (with `done`) and implemented: its first verifier has been asked. */
async function triagedAndBuilt(w: ReturnType<typeof world>, done: string[] = DONE): Promise<void> {
  await w.s.tick();
  assert.match(w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "1. Add it.", done }), /Recorded/);
  w.finish("Triage");
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
}

/** The first verifier does not approve, with these fixes, and ends its turn; the next tick acts on it. */
async function notApproved(w: ReturnType<typeof world>, fixes: string[], over: Record<string, unknown> = {}): Promise<void> {
  const verify = w.chats.find((c) => c.title === "Verify 1")!;
  w.s.verdict("f1", verify.id, { kind: "verification", approved: false, summary: "Problems found", fixes, ...GOOD, ...over } as never);
  w.finish("Verify 1");
  await w.s.tick();
}

const TWO_FIXES = ["[Tests pass] The null case fails", "[Code quality] Dead code in a.ts"];

test("a ready triage without what done means is refused; triage is told the plan ends with it", async () => {
  const w = world();
  await w.s.tick();
  assert.match(w.sent[0].text, /"Done means" list: give it as done/);
  const triage = w.chats[0].id;
  assert.match(w.s.verdict("f1", triage, { kind: "triage", ready: true, plan: "1. Add it." }), /Ready needs a plan ending with what done means: give `done`/);
  assert.match(w.s.verdict("f1", triage, { kind: "triage", ready: true, plan: "1. Add it.", done: ["  ", "- [ ] "] }), /give `done`/, "blank items are none");
  assert.equal(w.runs()[0].verdict, undefined, "nothing recorded");
  assert.match(w.s.verdict("f1", triage, { kind: "triage", ready: false, questions: ["Which page?"] }), /Recorded/, "not ready needs no done list");
});

test("a ready triage writes plan.md ending with its Done means checklist, and the verifier grades each item", async () => {
  const w = world();
  const written: { folder: string; text: string }[] = [];
  w.d.writePlan = (f, text) => void written.push({ folder: f.folder, text });
  await triagedAndBuilt(w, ["npm test passes", "- [ ] The README says how (read README.md)"]);
  const plan = "1. Add it.\n\n## Done means\n- [ ] npm test passes\n- [ ] The README says how (read README.md)";
  assert.deepEqual(written, [{ folder: "/tmp/f", text: plan }], "the feature's plan.md");
  assert.equal(w.runs()[0].plan, plan);
  assert.deepEqual(w.runs()[0].done, ["npm test passes", "The README says how (read README.md)"]);
  assert.ok(w.comments.some((c) => c.includes(`Superconductor's plan:**\n\n${plan}`)), "on the issue");
  assert.ok(w.sent.some((x) => x.text.includes(`Implement it by this plan:\n\n${plan}`)), "and to the implementer");
  const msg = w.sent.at(-1)!.text;
  assert.match(msg, /grade each item of the plan's "Done means" list pass or fail in done[^\n]*\n- npm test passes\n- The README says how \(read README\.md\)/);

  const id = w.chats.find((c) => c.title === "Verify 1")!.id;
  const said = w.s.verdict("f1", id, {
    kind: "verification",
    approved: true,
    summary: "ok",
    ...GOOD,
    done: [
      { item: "npm test passes", grade: "pass", note: "ran it" },
      { item: "The README says how (read README.md)", grade: "fail", note: "README.md is unchanged" },
    ],
  });
  assert.match(said, /approved overridden: done-means item\(s\) failed: The README says how/);
  const v = w.runs()[0].verdict as { approved: boolean; fixes?: string[] };
  assert.equal(v.approved, false);
  assert.deepEqual(v.fixes, ["[Done: The README says how (read README.md)] README.md is unchanged"]);
  w.finish("Verify 1");
  await w.s.tick();
  await reproduce(w);
  assert.match(w.comments.at(-1)!, /\| Done means \| \| Note \|[\s\S]*\| npm test passes \| ✅ \| ran it \|[\s\S]*❌ \| README\.md is unchanged \|/, "the grades on the issue, under the rubric");
});

test("the repo's scored example verdicts are in every verifier message when it has them, and absent when it has none", async () => {
  const w = world();
  const asked: string[] = [];
  w.d.verifierExamples = (_f, repo) => (asked.push(repo), "### 1. Approve, low risk\nA one-line fix with a test.");
  await toOpenPr(w);
  const first = w.sent.find((x) => /^Verify the work/.test(x.text))!.text;
  assert.match(first, /Scored example verdicts for this repo \(calibration: grade as strictly as these; they are examples, not this work\):\n\n### 1\. Approve, low risk/);
  assert.ok(first.indexOf("Scored example") > first.indexOf("merge risk, low, medium or high"), "after the rubric");
  assert.deepEqual(asked, ["web"]);
  // The merge check of a conflict resolution gets them too.
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /show --cc[\s\S]*Scored example verdicts for this repo[\s\S]*### 1\. Approve/);

  const none = world();
  none.d.verifierExamples = () => undefined;
  await triagedAndBuilt(none);
  assert.doesNotMatch(none.sent.at(-1)!.text, /Scored example/);
});

test("a repo whose run script declares a URL has its verifier start the program and look at its pages", async () => {
  const w = world();
  const asked: string[] = [];
  w.d.programUrls = (_f, repo) => (asked.push(repo), [{ program: "run", url: "http://localhost:45000/" }]);
  await toOpenPr(w);
  const first = w.sent.find((x) => /^Verify the work/.test(x.text))!.text;
  assert.match(first, /StartProgram \(repo web, program run\)/);
  assert.match(first, /Screenshot and ReadPage/);
  assert.match(first, /http:\/\/localhost:45000\//);
  assert.match(first, /cite what you saw/);
  assert.match(first, /StopProgram/);
  assert.match(first, /never an external site/);
  assert.ok(first.indexOf("StartProgram") > first.indexOf("The changes are in web/"), "after the changes paragraph");
  assert.ok(first.indexOf("StartProgram") < first.indexOf("Then call VerificationVerdict"), "before the rubric");
  assert.ok(asked.includes("web"));
  // The merge check of a conflict resolution gets them too.
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY" }));
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /show --cc[\s\S]*StartProgram \(repo web, program run\)[\s\S]*Screenshot and ReadPage/);
});

test("a repo without a declared URL is verified as before, without page checks", async () => {
  for (const urls of [undefined, () => []]) {
    const w = world();
    if (urls) w.d.programUrls = urls;
    await triagedAndBuilt(w);
    const text = w.sent.find((x) => /^Verify the work/.test(x.text))!.text;
    assert.doesNotMatch(text, /StartProgram|Screenshot|ReadPage/);
  }
  const failing = world();
  failing.d.programUrls = () => {
    throw new Error("unreadable");
  };
  await triagedAndBuilt(failing);
  assert.doesNotMatch(failing.sent.find((x) => /^Verify the work/.test(x.text))!.text, /StartProgram/, "a failing dep is none");
});

test("verifierPageLines: nothing without URLs; every program and URL with them", () => {
  assert.deepEqual(verifierPageLines("web", []), []);
  assert.deepEqual(verifierPageLines("web", undefined), []);
  const text = verifierPageLines("web", [
    { program: "run", url: "http://localhost:45000/" },
    { program: "admin", url: "http://localhost:45001/admin" },
  ]).join("\n");
  assert.match(text, /program run: http:\/\/localhost:45000\//);
  assert.match(text, /program admin: http:\/\/localhost:45001\/admin/);
  assert.match(text, /program run or admin, whichever serves/);
});

test("a verdict that is not approved is reproduced in a second fresh chat before any fix goes to the implementer", async () => {
  const w = world({ enabled: true, maxRounds: 3, verifier: { agent: "copilot", model: "gpt-5" } });
  await triagedAndBuilt(w);
  const verify = w.chats.find((c) => c.title === "Verify 1")!;
  const main = w.chats.find((c) => c.title === "New chat")!;
  const before = w.sent.length;
  await notApproved(w, TWO_FIXES);
  const run = w.runs()[0];
  assert.equal(run.stage, "verifying");
  const repro = w.chats.find((c) => c.title === "Reproduce 1")!;
  assert.ok(repro && repro.id !== verify.id, "a chat of its own");
  assert.equal(repro.agent, "copilot", "the verifier's agent");
  assert.ok(w.configured.some((c) => c.chat === repro.id && c.model === "gpt-5"), "and model");
  assert.equal(run.reproducing?.chatId, repro.id);
  assert.deepEqual(w.sent.slice(before).map((x) => x.chat), [repro.id], "only the reproducer is asked: nothing goes to the implementer");
  const msg = w.sent.at(-1)!.text;
  assert.match(msg, /1\. \[Tests pass\] The null case fails\n2\. \[Code quality\] Dead code in a\.ts/);
  assert.match(msg, /## Done means\n- \[ \] It works: npm test passes/, "the plan with its done list");
  assert.doesNotMatch(msg, /Problems found/, "none of the verifier's own words but its fixes");
  assert.match(msg, /ReproductionVerdict/);
  assert.equal(run.rounds, 0, "the reproduction is not a round");
  assert.ok(!w.comments.some((c) => /Not yet/.test(c)), "nothing said yet");
  assert.match(w.s.verdict("f1", verify.id, { kind: "verification", approved: true, ...GOOD, summary: "never mind" }), /being reproduced/, "the verifier cannot change its verdict now");
  await w.s.tick();
  assert.equal(w.runs()[0].waitingFor, "the reproducer");
  assert.equal(w.sent.filter((x) => x.chat === main.id).length, 1, "still only the first implement message");
});

test("partly reproduced: the implementer gets only the reproduced fixes; the issue lists the dropped ones", async () => {
  const w = world({ enabled: true, maxRounds: 3 });
  await triagedAndBuilt(w);
  const main = w.chats.find((c) => c.title === "New chat")!;
  await notApproved(w, TWO_FIXES);
  await reproduce(w, [true, false]);
  const run = w.runs()[0];
  assert.equal(run.stage, "implementing");
  assert.equal(run.rounds, 1);
  assert.equal(run.reproducing, undefined);
  const told = w.sent.at(-1)!;
  assert.equal(told.chat, main.id);
  assert.match(told.text, /- \[Tests pass\] The null case fails \(reproduced: checked 1\)/, "keeps its citation");
  assert.doesNotMatch(told.text, /^- \[Code quality\]/m, "the dropped fix is not one to make");
  assert.match(told.text, /could not reproduce these, so leave them: "\[Code quality\] Dead code in a\.ts"/);
  const said = w.comments.at(-1)!;
  assert.match(said, /Not yet\*\* \(round 1 of 3\)/);
  assert.match(said, /Not reproduced\*\* \(dropped[\s\S]*- ~~\[Code quality\] Dead code in a\.ts~~ — checked 2/);
  // The next round's not-approved verdict gets a reproduction of its own.
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify 2")!.id, { kind: "verification", approved: false, summary: "Still", fixes: ["[Tests pass] Still fails"], ...GOOD });
  w.finish("Verify 2");
  await w.s.tick();
  assert.ok(w.chats.find((c) => c.title === "Reproduce 2"));
});

test("none reproduced: it counts as approved, at medium risk or higher, with the overridden criteria on the issue", async () => {
  const w = world();
  await triagedAndBuilt(w);
  await notApproved(w, ["[Tests pass] The null case fails"], { rubric: failing("tests") });
  await reproduce(w, false);
  const run = w.runs()[0];
  assert.equal(run.stage, "pr", "on as an approval");
  assert.equal(run.rounds, 1);
  assert.equal(run.verified?.risk, "medium", "the verifier said low, but the two contexts disagreed");
  assert.match(String(run.verified?.riskReason), /could not reproduce/);
  assert.equal(run.verifiedHead, "abc123", "approved at this head");
  assert.match(w.sent.at(-1)!.text, /Closes #1/, "the PR is asked for");
  const said = w.comments.at(-1)!;
  assert.match(said, /✅ \*\*Verified\*\* \(round 1/);
  assert.match(said, /Not reproduced:\*\* the verifier did not approve it[\s\S]*~~\[Tests pass\] The null case fails~~ — checked 1/);
  assert.match(said, /Overridden by the reproduction: Tests pass\./);
  assert.match(said, /Merge risk: 🟠 Medium/);
  // Medium is held for a person before merge (the orchestra merges low by itself).
  w.finish("New chat");
  w.setPr(pr());
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.deepEqual(w.merged, []);
  assert.match(String(w.runs()[0].waitingFor), /you to merge PR #12/);
});

test("a reproducer that ends twice without a verdict fails closed: every one of the verifier's fixes goes to the implementer", async () => {
  const w = world({ enabled: true, maxRounds: 3 });
  await triagedAndBuilt(w);
  const main = w.chats.find((c) => c.title === "New chat")!;
  await notApproved(w, TWO_FIXES);
  w.finish("Reproduce 1");
  await w.s.tick();
  assert.match(w.sent.at(-1)!.text, /attempt 2 of 3[\s\S]*ReproductionVerdict/, "nudged once");
  assert.equal(w.runs()[0].stage, "verifying");
  w.finish("Reproduce 1");
  await w.s.tick();
  const run = w.runs()[0];
  assert.equal(run.stage, "implementing");
  assert.equal(run.reproducing, undefined);
  const told = w.sent.at(-1)!;
  assert.equal(told.chat, main.id);
  assert.match(told.text, /- \[Tests pass\] The null case fails\n- \[Code quality\] Dead code in a\.ts/);
  assert.match(w.comments.at(-1)!, /The reproducer gave no verdict, so all of the verifier's fixes count/);
});

test("a reproduction verdict is taken only from the reproduction chat, while it runs, with a finding for every fix", async () => {
  const w = world();
  await triagedAndBuilt(w);
  const verify = w.chats.find((c) => c.title === "Verify 1")!;
  const main = w.chats.find((c) => c.title === "New chat")!;
  const findings = TWO_FIXES.map((fix) => ({ fix, reproduced: false, note: "no" }));
  assert.match(w.s.verdict("f1", verify.id, { kind: "reproduction", findings }), /Only the reproduction chat/, "none is under way");
  await notApproved(w, TWO_FIXES);
  for (const id of [verify.id, main.id, w.chats[0].id, undefined])
    assert.match(w.s.verdict("f1", id, { kind: "reproduction", findings }), /Only the reproduction chat/);
  assert.equal(w.runs()[0].verdict, undefined, "nothing recorded");
  const repro = w.chats.find((c) => c.title === "Reproduce 1")!;
  assert.match(w.s.verdict("f1", repro.id, { kind: "reproduction", findings: findings.slice(0, 1) }), /These have none: "\[Code quality\] Dead code in a\.ts"/, "a fix without a finding");
  assert.equal(w.runs()[0].verdict, undefined);
  assert.match(w.s.verdict("f1", repro.id, { kind: "reproduction", findings }), /Recorded/);
});

// The repo's own .devtools/wish.md (#127): read from the base branch at the start of each step, added to that step's prompt.
const WISH_MD = [
  "Preamble that is ignored.",
  "## Triage",
  "TRIAGE-NOTE: check the docs folder too.",
  "## plan",
  "PLAN-NOTE: list the migrations.",
  "## IMPLEMENT",
  "IMPLEMENT-NOTE: run npm run lint before committing.",
  "## Verify",
  "VERIFY-NOTE: open the app and look.",
  "## Rubric",
  "- CHANGELOG.md has an entry for it",
  "## Done means",
  "- [ ] npm run lint passes",
].join("\n");

/** One wish all the way through: triage, implement, verify, PR, a conflict and its merge check, then a revision re-verified. Every message sent, in order. */
async function wholeWay(w: ReturnType<typeof world>, good: typeof GOOD = GOOD): Promise<string[]> {
  await toOpenPrWith(w, good);
  w.setPr(pr({ mergeable: "CONFLICTING", mergeState: "DIRTY", headOid: "old111" }));
  await w.s.tick();
  w.finish("New chat");
  await w.s.tick();
  w.s.verdict("f1", w.chats.find((c) => c.title === "Verify merge 1")!.id, { kind: "verification", approved: true, ...good, summary: "ok" });
  w.finish("Verify merge 1");
  await w.s.tick();
  w.finish("New chat");
  w.setPr(pr({ headOid: "def456" }));
  await w.s.tick();
  w.tick(20_000);
  await w.s.tick();
  assert.ok(w.chats.find((c) => c.title === "Re-verify 1"), "it got as far as a re-verification");
  return w.sent.map((x) => x.text);
}

test("without .devtools/wish.md (none, or unreadable) every message of the pipeline is the built-in one, byte for byte", async () => {
  const built = await wholeWay(world());
  const none = world();
  none.d.wishFile = async () => undefined;
  assert.deepEqual(await wholeWay(none), built);
  const broken = world();
  broken.d.wishFile = async () => {
    throw new Error("fatal: invalid object name 'origin/main'");
  };
  assert.deepEqual(await wholeWay(broken), built, "an error reading it is no file");
  const empty = world();
  empty.d.wishFile = async () => "# Our wishes\n\nNothing here yet.\n## Triage\n\n## Rubric\n";
  assert.deepEqual(await wholeWay(empty), built, "empty sections change nothing");
});

test(".devtools/wish.md from the base branch reaches each step: triage, plan and done template; implement; verify, merge check and re-verify", async () => {
  const w = world();
  const asked: { repo: string; base?: string }[] = [];
  w.d.wishFile = async (_f, repo, base) => (asked.push({ repo, ...(base ? { base } : {}) }), WISH_MD);
  const sent = await wholeWay(w, { ...GOOD, done: [...GOOD.done, { item: "CHANGELOG.md has an entry for it", grade: "pass", note: "read it" }] });
  const [triage] = sent;
  assert.match(triage, /TRIAGE-NOTE/);
  assert.match(triage, /PLAN-NOTE/);
  assert.match(triage, /start your done list from these items, adapted to this wish[^\n]*\n- npm run lint passes/);
  assert.ok(triage.indexOf("PLAN-NOTE") < triage.indexOf("Do it"), "before the issue text");
  assert.doesNotMatch(triage, /Preamble|IMPLEMENT-NOTE|VERIFY-NOTE/, "only triage's sections");
  const verifiers = w.chats.filter((c) => /^(Verify|Re-verify)/.test(c.title)).map((c) => ({ title: c.title, text: w.sent.find((x) => x.chat === c.id)!.text }));
  assert.deepEqual(verifiers.map((v) => v.title), ["Verify 1", "Verify merge 1", "Re-verify 1"]);
  for (const v of verifiers) {
    assert.match(v.text, /This repo's \.devtools\/wish\.md adds to verifying:\n\nVERIFY-NOTE/, v.title);
    assert.match(v.text, /adds criteria of its own[^\n]*\n- CHANGELOG\.md has an entry for it/, `${v.title}: the rubric item is graded`);
    assert.doesNotMatch(v.text, /IMPLEMENT-NOTE|TRIAGE-NOTE/, v.title);
  }
  const main = w.chats.find((c) => c.title === "New chat")!;
  const implementer = w.sent.filter((x) => x.chat === main.id).map((x) => x.text);
  assert.ok(implementer.length >= 2);
  for (const t of implementer.filter((x) => /^You are working on wish/.test(x))) assert.match(t, /This repo's \.devtools\/wish\.md adds to implementing:\n\nIMPLEMENT-NOTE/);
  assert.ok(implementer.filter((x) => /^You are working on wish/.test(x)).length >= 2, "the plan and the conflict both carry it");
  assert.ok(asked.every((a) => a.repo === "web"));
  assert.ok(asked.some((a) => a.base === "main"), "the merge check reads it from the PR's base");
});

test("a rubric item from .devtools/wish.md left ungraded or failed makes the verdict not approved; graded pass, it is approved", async () => {
  const toVerify = async () => {
    const w = world();
    w.d.wishFile = async () => WISH_MD;
    await w.s.tick();
    w.s.verdict("f1", w.chats[0].id, { kind: "triage", ready: true, plan: "p", done: DONE });
    w.finish("Triage");
    await w.s.tick();
    w.finish("New chat");
    await w.s.tick();
    assert.deepEqual(w.runs()[0].wishRubric, ["CHANGELOG.md has an entry for it"]);
    return { w, id: w.chats.find((c) => c.title === "Verify 1")!.id };
  };
  const ungraded = await toVerify();
  assert.match(ungraded.w.s.verdict("f1", ungraded.id, { kind: "verification", approved: true, ...GOOD, summary: "ok" }), /not graded.*CHANGELOG\.md has an entry for it/);
  let v = ungraded.w.runs()[0].verdict as Extract<WishRun["verdict"], { kind: "verification" }>;
  assert.equal(v.approved, false);
  assert.ok(v.fixes?.some((x) => x.startsWith("[Done: CHANGELOG.md has an entry for it]")));

  const failed = await toVerify();
  const done = [...GOOD.done, { item: "CHANGELOG.md has an entry for it", grade: "fail" as const, note: "no entry" }];
  failed.w.s.verdict("f1", failed.id, { kind: "verification", approved: true, ...GOOD, done, summary: "ok" });
  v = failed.w.runs()[0].verdict as typeof v;
  assert.equal(v.approved, false);
  assert.ok(v.fixes?.includes("[Done: CHANGELOG.md has an entry for it] no entry"));

  const passed = await toVerify();
  passed.w.s.verdict("f1", passed.id, { kind: "verification", approved: true, ...GOOD, done: [...GOOD.done, { item: "CHANGELOG.md has an entry for it", grade: "pass", note: "read it" }], summary: "ok" });
  v = passed.w.runs()[0].verdict as typeof v;
  assert.equal(v.approved, true);
  assert.equal(v.done?.length, 2);
});

test("while everything is paused a wish stays where it is with its claim alive, and no new one starts", async () => {
  const w = world();
  w.d.held = () => true;
  await w.s.tick();
  assert.deepEqual(w.runs(), [], "none started");
  w.d.held = () => false;
  await w.s.tick();
  const [triage, asked] = [w.chats[0], w.sent.length];
  // Its turn is stopped: it ended without a verdict, for which it would be asked again.
  w.d.held = (id) => id === undefined || id === "f1";
  w.finish("Triage");
  const beat = w.runs()[0].beatAt;
  w.tick(10 * 60_000);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "triaging");
  assert.match(w.runs()[0].waitingFor ?? "", /resume/);
  assert.equal(w.sent.length, asked);
  assert.notEqual(w.runs()[0].beatAt, beat, "others still see that it is this one's");
  // Resumed by itself: it goes on, though no other may start.
  w.d.held = (id) => id === undefined;
  assert.match(w.s.verdict("f1", triage.id, { kind: "triage", ready: true, plan: "x", done: DONE }), /Recorded/);
  await w.s.tick();
  assert.equal(w.runs()[0].stage, "implementing");
});

test("a wish paused for longer than Max hours carries on when resumed: the pause is not its time", async () => {
  const w = world();
  await w.s.tick();
  w.d.held = (id) => id === undefined || id === "f1";
  w.tick(60_000);
  await w.s.tick();
  assert.ok(w.runs()[0].heldSince, "the pause counts as a wait");
  w.tick(5 * 3_600_000);
  await w.s.tick();
  w.d.held = () => false;
  await w.s.tick();
  assert.notEqual(w.runs()[0].stage, "needs-human", "not escalated for Max hours");
  assert.doesNotMatch(w.runs()[0].waitingFor ?? "", /hours/);
});
