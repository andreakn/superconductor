// Revisions: Copilot's unanswered comments answered, Copilot asked again, failing CI fixed; at most N rounds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { copilotCommentsMessage, freshRevisions, revisionSteps } from "../src/main/core/revise.ts";
import type { PrDetails, PrThread } from "../src/shared/github.ts";
import type { Feature, FeatureOverview, RepoOverview } from "../src/shared/types.ts";

const feature = (over: Partial<Feature> = {}) => ({ id: "f", name: "autumn-leaves", folder: "/x", createdAt: "", archived: false, port: 45000, repos: [], ...over }) as Feature;
const thread = (over: Partial<PrThread> = {}): PrThread => ({ path: "a.ts", line: 3, outdated: false, author: "copilot-pull-request-reviewer", body: "Off by one", url: "u", replies: 0, ...over });
const pr = (over: Partial<PrDetails> = {}) =>
  ({
    number: 7,
    state: "OPEN",
    threads: [thread()],
    requested: [],
    checks: { state: "passing", total: 1, passed: 1, failed: [], pending: 0 },
    headOid: "c1",
    copilot: { verdict: "comments", summary: "", at: "t1", current: true },
    ...over,
  }) as PrDetails;
const clean = { uncommitted: 0, ahead: 0, aheadBase: 0, behindBase: 0, pushed: true };
const ov = (p: PrDetails | null, name = "web") => ({ id: "f", progress: { done: 0, total: 0 }, todosOpen: 0, errors: [], repos: [{ name, branch: "b", local: clean, pr: p } as RepoOverview] }) as FeatureOverview;
const both = () => ({ copilot: true, ci: true });
const idle = () => false;

test("Copilot's unanswered comments start a round, once per review; then Copilot is asked again after a push", () => {
  let f = feature();
  let r = revisionSteps(f, ov(pr()), both, idle);
  assert.deepEqual(r.steps.map((s) => s.kind), ["copilot"]);
  assert.equal(r.state.web.copilot, 1);
  f = feature({ revision: r.state });
  // The same review again: nothing (the chat is on it).
  assert.deepEqual(revisionSteps(f, ov(pr()), both, idle).steps, []);
  // Pushed, threads answered: ask Copilot again, once.
  const pushed = pr({ headOid: "c2", threads: [thread({ replies: 1 })], copilot: { verdict: "comments", summary: "", at: "t1", current: false } });
  r = revisionSteps(f, ov(pushed), both, idle);
  assert.deepEqual(r.steps.map((s) => s.kind), ["askCopilot"]);
  f = feature({ revision: r.state });
  assert.deepEqual(revisionSteps(f, ov(pushed), both, idle).steps, []);
  // Copilot's new review has no unanswered comments: done.
  assert.deepEqual(revisionSteps(f, ov(pr({ headOid: "c2", threads: [], copilot: { verdict: "approve", summary: "", at: "t2", current: true } })), both, idle).steps, []);
});

test("nothing while Copilot is still reviewing, for outdated or answered or human threads, or a busy chat", () => {
  const f = feature();
  assert.deepEqual(revisionSteps(f, ov(pr({ requested: ["Copilot"] })), both, idle).steps, []);
  assert.deepEqual(revisionSteps(f, ov(pr({ threads: [thread({ outdated: true }), thread({ replies: 2 }), thread({ author: "alice" })] })), both, idle).steps, []);
  assert.deepEqual(revisionSteps(f, ov(pr()), both, () => true).steps, []);
  assert.deepEqual(revisionSteps(f, ov(pr({ state: "MERGED" })), both, idle).steps, []);
  assert.deepEqual(revisionSteps(f, ov(pr()), () => ({ copilot: false, ci: true }), idle).steps, [], "the repo does not allow it");
  assert.deepEqual(revisionSteps(feature({ revisions: 0 }), ov(pr()), both, idle).steps, [], "revisions off");
});

test("failing CI is handed over once per commit, before Copilot's comments", () => {
  const failing = pr({ checks: { state: "failing", total: 2, passed: 1, failed: [{ name: "build" }], pending: 0 } });
  let r = revisionSteps(feature(), ov(failing), both, idle);
  assert.deepEqual(r.steps.map((s) => s.kind), ["ci"]);
  // Next tick, same commit: Copilot's turn (CI was handed over already).
  r = revisionSteps(feature({ revision: r.state }), ov(failing), both, idle);
  assert.deepEqual(r.steps.map((s) => s.kind), ["copilot"]);
  r = revisionSteps(feature({ revision: r.state }), ov(failing), both, idle);
  assert.deepEqual(r.steps, []);
  assert.deepEqual(revisionSteps(feature(), ov(failing), () => ({ copilot: false, ci: false }), idle).steps, []);
});

test("the rounds run out: said once, then nothing", () => {
  const f = feature({ revisions: 2, revision: { web: { copilot: 2, ci: 0, copilotReview: "t1" } } });
  const next = pr({ copilot: { verdict: "comments", summary: "", at: "t3", current: true } });
  let r = revisionSteps(f, ov(next), both, idle);
  assert.deepEqual(r.steps, [{ kind: "usedUp", repo: "web", what: "copilot", rounds: 2 }]);
  r = revisionSteps(feature({ revisions: 2, revision: r.state }), ov(pr({ copilot: { verdict: "comments", summary: "", at: "t4", current: true } })), both, idle);
  assert.deepEqual(r.steps, []);
  // Allowing more rounds picks it up again.
  assert.deepEqual(revisionSteps(feature({ revisions: 3, revision: r.state }), ov(pr({ copilot: { verdict: "comments", summary: "", at: "t5", current: true } })), both, idle).steps.map((s) => s.kind), ["copilot"]);
});

test("a fresh start (🥊 or ✈) gives every repo its full rounds again, and hands over what ran out", () => {
  // Copilot's rounds ran out on review t3 (never handed over); CI's last hand-over was c1.
  const failing = pr({ headOid: "c1", checks: { state: "failing", total: 1, passed: 0, failed: [{ name: "build" }], pending: 0 } });
  let r = revisionSteps(feature({ revisions: 2, revision: { web: { copilot: 2, ci: 1, ciHead: "c1", copilotReview: "t1" } } }), ov(pr({ copilot: { verdict: "comments", summary: "", at: "t3", current: true } })), both, idle);
  assert.deepEqual(r.steps.map((s) => s.kind), ["usedUp"]);
  const fresh = freshRevisions(r.state);
  assert.deepEqual(fresh.web, { copilot: 0, ci: 0, ciHead: "c1" });
  // The review that ran out is handed over now, as round 1 of 2.
  r = revisionSteps(feature({ revisions: 2, revision: fresh }), ov(pr({ copilot: { verdict: "comments", summary: "", at: "t3", current: true } })), both, idle);
  assert.deepEqual(r.steps.map((s) => s.kind), ["copilot"]);
  assert.equal(r.state.web.copilot, 1);
  // CI already handed over for c1 is not handed over again.
  assert.deepEqual(revisionSteps(feature({ revisions: 2, revision: fresh }), ov(failing), () => ({ copilot: false, ci: true }), idle).steps, []);
  // CI that ran out on c2 is.
  const ranOut = freshRevisions({ web: { copilot: 0, ci: 2, ciHead: "c2", usedUp: ["ci"] } });
  assert.deepEqual(revisionSteps(feature({ revisions: 2, revision: ranOut }), ov(pr({ ...failing, headOid: "c2" })), () => ({ copilot: false, ci: true }), idle).steps.map((s) => s.kind), ["ci"]);
  // Others' rounds reset; the threads already handed over stay handed over.
  assert.deepEqual(freshRevisions({ web: { copilot: 1, ci: 0, reviews: 3, reviewed: ["u1"], usedUp: ["reviews"] } }).web, { copilot: 0, ci: 0, reviews: 0, reviewed: ["u1"] });
});

test("the message for an agent without the skill names each comment", () => {
  const m = copilotCommentsMessage(7, [thread(), thread({ path: "b.ts", line: null, body: "Name it\nmore" })]);
  assert.match(m, /PR #7/);
  assert.match(m, /2 comments/);
  assert.match(m, /a\.ts:3: Off by one/);
  assert.match(m, /b\.ts: Name it \(u\)/);
});

test("others' comments (autopilot only): each unanswered thread handed over once", () => {
  const withAlice = pr({ threads: [thread({ author: "alice", url: "a1" })], copilot: undefined });
  const all = () => ({ copilot: true, ci: true, reviews: true });
  let r = revisionSteps(feature(), ov(withAlice), all, idle);
  assert.deepEqual(r.steps.map((s) => s.kind), ["reviews"]);
  r = revisionSteps(feature({ revision: r.state }), ov(withAlice), all, idle);
  assert.deepEqual(r.steps, [], "handed over already");
  const more = pr({ threads: [thread({ author: "alice", url: "a1" }), thread({ author: "bob", url: "b1" })], copilot: undefined });
  const next = revisionSteps(feature({ revision: r.state }), ov(more), all, idle);
  assert.deepEqual(next.steps.map((s) => (s.kind === "reviews" ? s.comments.map((c) => c.url) : [])), [["b1"]]);
  assert.deepEqual(revisionSteps(feature(), ov(withAlice), both, idle).steps, [], "not without autopilot");
});

test("a PR a person signed off for its latest commit gets no revisions (each would push)", () => {
  const signed = pr({ checks: { state: "failing", total: 2, passed: 1, failed: [{ name: "build" }], pending: 0, signedOff: ["tester-verification/SHOP-1"] } });
  assert.deepEqual(revisionSteps(feature(), ov(signed), both, idle).steps, []);
});

test("the spelled-out hand-over asks for one push, and leaves Copilot's threads to Superconductor", () => {
  const m = copilotCommentsMessage(7, [thread()]);
  assert.match(m, /push once/);
  assert.match(m, /Leave Copilot's threads open \(Superconductor resolves them once answered\)/);
});
