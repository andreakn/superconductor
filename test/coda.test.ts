// Coda: a repo's lessons and review feedback, kept on this machine; told to the repo's chats.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Coda, makeLaw, unmakeLaw, VERIFIER_EXAMPLES_MAX } from "../src/main/core/coda.ts";
import { Comments } from "../src/main/core/comments.ts";
import { superconductorHandlers, superconductorInstructions, toolNamesFor } from "../src/main/core/mcp.ts";
import { Store } from "../src/main/core/store.ts";
import type { Chat } from "../src/shared/chat.ts";
import { activeLessons, auditionLessonsText, isBot, LAWS_KEY, lawsText, type Lesson, lessonsReport, lessonsText, onTrial, stage, stageLabel, TRIAL_FEATURES } from "../src/shared/coda.ts";
import type { PrThread } from "../src/shared/github.ts";
import type { Feature } from "../src/shared/types.ts";

const root = mkdtempSync(join(tmpdir(), "superconductor-coda-"));
after(() => rmSync(root, { recursive: true, force: true }));
let clock = Date.parse("2026-11-18T10:00:00Z");
const changed: string[] = [];
const coda = new Coda(
  () => join(root, "coda"),
  () => new Date((clock += 1000)),
  (repo) => changed.push(repo),
);
const thread = (over: Partial<PrThread> = {}): PrThread => ({ path: "a.ts", line: 3, outdated: false, author: "kari", body: "Use execFile", url: "u1", replies: 0, ...over });

test("lessons are added, updated, retired and revived; each change is announced", () => {
  const a = coda.add("web", { rule: "  Spawn git with execFile and an argument array  ", why: "exec breaks on Windows", source: "people", evidence: ["u1"], seen: 2, feature: "finse" });
  assert.equal(a.rule, "Spawn git with execFile and an argument array");
  assert.equal(a.seen, 2);
  assert.ok(existsSync(join(root, "coda", "web", "lessons.json")));
  const b = coda.update("web", a.id, { evidence: ["u1", "u2"], seen: 3, why: "" });
  assert.deepEqual(b.evidence, ["u1", "u2"]);
  assert.equal(b.why, undefined);
  assert.ok(b.updatedAt);
  assert.ok(coda.retire("web", a.id, "outdated").retired);
  assert.equal(coda.revive("web", a.id).retired, undefined);
  assert.throws(() => coda.update("web", "nope", {}), /no lesson nope/);
  assert.throws(() => coda.add("web", { rule: " ", source: "you" }), /needs its rule/);
  assert.deepEqual([...new Set(changed)], ["web"]);
});

test("a repo name never escapes the Coda folder", () => {
  assert.equal(coda.folder("../evil"), join(root, "coda", "__evil"));
  assert.equal(coda.folder("a/b"), join(root, "coda", "a_b"));
});

test("review threads are kept once each, people told apart from bots", () => {
  const first = coda.recordThreads("api", "finse", 7, [thread(), thread({ url: "u2", author: "copilot-pull-request-reviewer" }), thread({ url: "u3", body: " " })]);
  assert.deepEqual(first.map((f) => [f.url, f.people]), [["u1", true], ["u2", false]]);
  assert.equal(coda.recordThreads("api", "finse", 7, [thread(), thread({ url: "u4", author: "dependabot[bot]" })]).length, 1);
  // A fresh instance reads what is on disk, so nothing is kept twice after a restart.
  const again = new Coda(() => join(root, "coda"));
  assert.equal(again.recordThreads("api", "other", 8, [thread(), thread({ url: "u5" })]).length, 1);
  assert.deepEqual(again.feedback("api").map((f) => f.url), ["u1", "u2", "u4", "u5"]);
  assert.ok(isBot("Copilot") && isBot("github-actions") && !isBot("kari"));
});

const lesson = (over: Partial<Lesson>): Lesson => ({ id: "x", rule: "r", source: "copilot", evidence: [], seen: 1, createdAt: "2026-01-01T00:00:00Z", ...over });

test("the agents are told the lessons in force, people's first, cut to fit", () => {
  const text = lessonsText("web", [
    lesson({ id: "1", rule: "Copilot thing", seen: 5 }),
    lesson({ id: "2", rule: "People thing", source: "people", why: "it broke" }),
    lesson({ id: "3", rule: "Retired thing", retired: { at: "2026-02-01" } }),
  ]);
  const lines = text.split("\n");
  assert.match(lines[0], /Lessons from earlier work in web/);
  assert.deepEqual(lines.slice(1), ["- People thing (it broke)", "- Copilot thing"]);
  assert.equal(lessonsText("web", []), "");
  const cut = lessonsText("web", [lesson({ rule: "a".repeat(50) }), lesson({ rule: "b".repeat(50) })], 60);
  assert.match(cut, /\(1 more not shown\.\)/);
});

const repoPath = join(root, "web");
const feature: Feature = {
  id: "f1", name: "finse", folder: root, createdAt: "", archived: false, port: 41000,
  repos: [{ name: "web", source: repoPath, path: repoPath, branch: "b", baseRef: "main", setup: "none" }],
};
const chat = (over: Partial<Chat> = {}): Chat => ({ id: "c", featureId: "f1", title: "t", model: "opus", effort: "high", mode: "default", createdAt: "", ...over }) as Chat;

test("a repo's lessons chat gets only the lesson tools and its own instructions; work chats are told the lessons", () => {
  const lessonsChat = chat({ repo: "web", lessons: true });
  assert.deepEqual(toolNamesFor(feature, lessonsChat), ["ListLessons", "RecordLesson", "UpdateLesson", "RetireLesson", "GetRepoFeedback"]);
  assert.ok(toolNamesFor(feature, chat({ repo: "web" })).includes("RecordLesson"));
  const of = () => coda.lessons("web");
  assert.match(superconductorInstructions(feature, "claude", lessonsChat, [], [], undefined, of), /This is the lessons chat of the web repo/);
  assert.match(superconductorInstructions(feature, "claude", chat({ repo: "web" }), [], [], undefined, of), /Lessons from earlier work in web[^]*- Spawn git with execFile/);
  assert.match(superconductorInstructions(feature, "copilot", chat(), [], [], undefined, of), /Lessons from earlier work in web/);
});

test("the lesson tools work on the chat's repo", () => {
  const store = new Store(join(root, ".data", "state.json"));
  const h = superconductorHandlers(() => feature, new Comments(store), undefined, { chat: () => chat({ repo: "web", lessons: true }), coda });
  assert.match(h.recordLesson({ rule: "Run npm test before pushing", source: "you" }), /Recorded lesson \w+ for web/);
  const listed = h.listLessons({});
  assert.match(listed, /Run npm test before pushing \(from you, seen 1×, made 2026-11-18 in finse; told in 0 feature\(s\), came back 0× since\)/);
  const id = /\[(\w+)\] Run npm test/.exec(listed)![1];
  assert.match(h.updateLesson({ id, rule: "Run npm test and typecheck before pushing" }), /Updated lesson/);
  assert.match(h.retireLesson({ id, reason: "CI does it" }), /Retired lesson/);
  assert.doesNotMatch(h.listLessons({}), /typecheck/);
  assert.match(h.listLessons({ retired: true }), /retired 2026-11-18: CI does it/);
  assert.match(h.recordLesson({ repo: "nope", rule: "x", source: "you" }), /No repo "nope"/);
  assert.match(superconductorHandlers(() => feature, new Comments(store)).listLessons({}), /not kept here/);
});

test("lessons count the features they were told in (once each), and the feedback that came back since", async () => {
  const { lessonVerdict, lessonsReport } = await import("../src/shared/coda.ts");
  const c = new Coda(() => join(root, "proof"));
  const a = c.add("web", { rule: "Use execFile | never exec", source: "people", seen: 3 });
  const r = c.add("web", { rule: "Old rule", source: "people" });
  c.retire("web", r.id);
  assert.equal(lessonVerdict(c.lessons("web")[0]).kind, "new");
  c.toldTo("web", "finse");
  c.toldTo("web", "finse");
  c.toldTo("web", "blue-moon");
  const [told, retired] = c.lessons("web");
  assert.deepEqual(told.toldIn, ["finse", "blue-moon"]);
  assert.equal(retired.toldIn, undefined, "a retired lesson is not told");
  assert.equal(lessonVerdict(told).label, "holding: not seen again in 2 features");
  c.update("web", a.id, { recurred: ["u9", "u9", "u10"] });
  const leaking = c.lessons("web")[0];
  assert.deepEqual(leaking.since, ["u9", "u10"]);
  assert.equal(lessonVerdict(leaking).kind, "leaking");
  const report = lessonsReport("web", c.lessons("web"), { total: 12, people: 5 });
  assert.match(report, /1 lesson in force, from 12 review comments \(5 by people\)\. 0 holding \(their feedback not seen again since\), 1 came back\./);
  assert.match(report, /\| Use execFile \\\| never exec \| in force \| reviewers \| 3× \| 2 features \| 2× \|/);
  assert.doesNotMatch(report, /Old rule/);
});

// Laws of the land: lessons told in every hall, kept apart from every hall's own lessons.
test("making a law copies the lesson into the laws and retires the hall's copy", () => {
  const hall = new Coda(() => join(root, "hall-a", "coda"));
  const laws = new Coda(() => join(root, "laws"));
  const l = hall.add("web", { rule: "Spawn git with execFile", why: "exec breaks on Windows", source: "people", evidence: ["u1"], seen: 3, feature: "finse" });
  const law = makeLaw(hall, laws, "web", l.id);
  assert.equal(law.rule, l.rule);
  assert.equal(law.why, l.why);
  assert.equal(law.seen, 3);
  assert.deepEqual(activeLessons(laws.lessons(LAWS_KEY)).map((x) => x.rule), ["Spawn git with execFile"]);
  assert.equal(hall.lessons("web")[0].retired?.reason, "made a law");
  assert.deepEqual(activeLessons(hall.lessons("web")), []);
  // Only a lesson in force can be made a law, and only once.
  assert.throws(() => makeLaw(hall, laws, "web", l.id), /not in force/);
  assert.throws(() => makeLaw(hall, laws, "web", "nope"), /no lesson nope/);
});

test("a chat is told its hall's lessons and the laws; a retired law is not told, and another hall's lessons never are", () => {
  const laws = new Coda(() => join(root, "laws-2"));
  const hallA = new Coda(() => join(root, "hall-a2", "coda"));
  const hallB = new Coda(() => join(root, "hall-b2", "coda"));
  hallA.add("web", { rule: "Only hall A says this", source: "you" });
  const a = hallA.add("web", { rule: "Always run the tests", source: "you" });
  const keep = laws.add(LAWS_KEY, { rule: "Write terse PRs", source: "you" });
  const gone = laws.add(LAWS_KEY, { rule: "An old law", source: "you" });
  unmakeLaw(laws, gone.id);
  makeLaw(hallA, laws, "web", a.id);
  const lawsNow = activeLessons(laws.lessons(LAWS_KEY));
  assert.deepEqual(lawsNow.map((l) => l.rule).sort(), ["Always run the tests", "Write terse PRs"]);
  assert.ok(!lawsNow.some((l) => l.id === gone.id));
  assert.match(lawsText(lawsNow), /Laws of the land[^]*- Write terse PRs/);
  assert.equal(lawsText([]), "");
  const f = feature;
  const told = (hall: Coda) => superconductorInstructions(f, "claude", undefined, [], [], undefined, (repo) => hall.lessons(repo), lawsNow);
  const inA = told(hallA);
  assert.match(inA, /Only hall A says this/);
  assert.match(inA, /Laws of the land/);
  assert.match(inA, /Always run the tests/);
  const inB = told(hallB);
  assert.doesNotMatch(inB, /Only hall A says this/);
  assert.match(inB, /Write terse PRs/);
  assert.doesNotMatch(inB, /An old law/);
  assert.equal(keep.id.length > 0, true);
  // lessonsText alone (the hall's) never carries the laws.
  assert.doesNotMatch(lessonsText("web", hallB.lessons("web")), /Write terse PRs/);
});

// The trial: a learnt proposal is told at once, but in force only once it has held in TRIAL_FEATURES features.
const proposal = (c: Coda, rule: string) => c.add("web", { rule, source: "people", evidence: ["https://github.com/x/web/pull/1#discussion_r1"], proposed: { run: "r1" } });
const find = (c: Coda, id: string) => c.lessons("web").find((l) => l.id === id)!;

test("learning a proposal puts it on trial: it is told (and counts the features), marked, but not yet in force", () => {
  const c = new Coda(() => join(root, "trial-1"));
  const p = proposal(c, "Use execFile");
  assert.equal(stage(find(c, p.id)), "proposed");
  const l = c.learn("web", p.id);
  assert.deepEqual(l.trial, { since: l.createdAt, passed: [] });
  assert.equal(stage(l), "on trial");
  assert.equal(stageLabel(l), `on trial · passed 0 of ${TRIAL_FEATURES}`);
  assert.ok(onTrial(l));
  c.toldTo("web", "finse");
  assert.deepEqual(find(c, p.id).toldIn, ["finse"], "a lesson on trial is told to new chats");
  assert.match(lessonsText("web", c.lessons("web")), /- Use execFile \(on trial\)/);
  assert.match(lessonsReport("web", c.lessons("web"), { total: 1, people: 1 }), /1 lesson told \(0 in force, 1 on trial\)[^]*\| Use execFile \| on trial · passed 0 of 3 \|/);
});

test("a lesson on trial passes the features it was told in, each once, when their Coda run ends; at 3 it is in force", () => {
  const c = new Coda(() => join(root, "trial-2"), () => new Date("2026-12-01T10:00:00Z"));
  const id = c.learn("web", proposal(c, "Run the tests").id).id;
  for (const f of ["a", "b", "c"]) c.toldTo("web", f);
  assert.deepEqual(c.trialRunEnded("web", "elsewhere"), [], "a feature it was not told in does not count");
  assert.deepEqual(find(c, id).trial?.passed, []);
  c.trialRunEnded("web", "a");
  c.trialRunEnded("web", "a");
  assert.deepEqual(find(c, id).trial?.passed, ["a"], "each feature counts once");
  assert.equal(stageLabel(find(c, id)), "on trial · passed 1 of 3");
  c.trialRunEnded("web", "b");
  const promoted = c.trialRunEnded("web", "c");
  assert.deepEqual(promoted.map((l) => l.id), [id]);
  const l = find(c, id);
  assert.equal(l.trial, undefined);
  assert.equal(stage(l), "in force");
  assert.equal(l.promotedAt, "2026-12-01T10:00:00.000Z");
  assert.doesNotMatch(lessonsText("web", c.lessons("web")), /on trial/);
  c.toldTo("web", "d");
  assert.deepEqual(c.trialRunEnded("web", "d"), [], "a lesson in force has no trial to pass");
});

test("feedback that comes back during the trial retires the lesson at once, and it is never promoted", () => {
  const c = new Coda(() => join(root, "trial-3"));
  const id = c.learn("web", proposal(c, "Quote paths").id).id;
  for (const f of ["a", "b", "c"]) c.toldTo("web", f);
  c.trialRunEnded("web", "a");
  const l = c.update("web", id, { recurred: ["https://github.com/x/web/pull/9#discussion_r2"] });
  assert.deepEqual(l.retired?.reason, "came back during its trial");
  assert.equal(stage(l), "retired");
  c.trialRunEnded("web", "b");
  c.trialRunEnded("web", "c");
  assert.ok(find(c, id).retired, "still retired");
  assert.ok(find(c, id).trial, "kept for the record, not promoted");
  assert.deepEqual(find(c, id).trial?.passed, ["a"]);
  // The user may revive it: their call puts it in force, not on a trial it already failed.
  const back = c.revive("web", id);
  assert.equal(stage(back), "in force");
  // Evidence alone (no recurrence) does not retire a lesson on trial.
  const other = c.learn("web", proposal(c, "Other").id).id;
  assert.equal(c.update("web", other, { evidence: ["more"], seen: 3 }).retired, undefined);
});

test("lessons recorded directly, and old lessons without a trial, are in force; a lesson on trial cannot be made a law", () => {
  const c = new Coda(() => join(root, "trial-4"));
  const laws = new Coda(() => join(root, "trial-4-laws"));
  const direct = c.add("web", { rule: "Asked to remember", source: "you" });
  assert.equal(stage(direct), "in force");
  assert.equal(stage(lesson({})), "in force", "a lesson from before trials");
  assert.equal(stage(lesson({ retired: { at: "x" } })), "retired");
  const id = c.learn("web", proposal(c, "On trial").id).id;
  assert.throws(() => makeLaw(c, laws, "web", id), /still on trial \(passed 0 of 3\)/);
  assert.equal(find(c, id).retired, undefined, "a refused law leaves the lesson as it was");
  assert.deepEqual(laws.lessons(LAWS_KEY), []);
  assert.equal(makeLaw(c, laws, "web", direct.id).rule, "Asked to remember");
});

test("an audition is told the lessons in force with their ids (not proposals, retired ones or laws), cut to max", () => {
  const ls = [
    lesson({ id: "a1", rule: "Check errors", why: "they were swallowed", source: "people", seen: 3 }),
    lesson({ id: "t1", rule: "On trial", trial: { since: "2026-01-01", passed: [] } }),
    lesson({ id: "p1", rule: "A proposal", proposed: { run: "r", at: "2026-01-01" } }),
    lesson({ id: "r1", rule: "Retired", retired: { at: "2026-01-01" } }),
  ];
  const text = auditionLessonsText("api", ls);
  assert.match(text, /^Lessons from earlier work in api/);
  assert.match(text, /- \[a1\] Check errors \(they were swallowed\)\n- \[t1\] On trial$/);
  assert.match(text, /pass its id as `lesson` to AuditionComment; leave it out otherwise/);
  assert.doesNotMatch(text, /proposal|Retired|Laws of the land/);
  const cut = auditionLessonsText("api", ls, 40);
  assert.match(cut, /\[t1\] On trial\n\(1 more not shown\.\)$/);
  assert.doesNotMatch(cut, /\[a1\]/);
  assert.equal(auditionLessonsText("api", [ls[2], ls[3]]), "");
});

test("verifierExamples: the repo's verifier-examples.md as it is, none when missing or empty, cut at the cap", () => {
  const c = new Coda(() => join(root, "examples"));
  assert.equal(c.verifierExamples("web"), undefined, "missing");
  mkdirSync(c.folder("web"), { recursive: true });
  const file = join(c.folder("web"), "verifier-examples.md");
  writeFileSync(file, "  \n");
  assert.equal(c.verifierExamples("web"), undefined, "empty");
  writeFileSync(file, "### 1. Approve, low\nA one-line fix with a test.\n");
  assert.equal(c.verifierExamples("web"), "### 1. Approve, low\nA one-line fix with a test.");
  writeFileSync(file, "x".repeat(VERIFIER_EXAMPLES_MAX + 500));
  const cut = c.verifierExamples("web")!;
  assert.ok(cut.startsWith("x".repeat(VERIFIER_EXAMPLES_MAX)));
  assert.ok(!cut.includes("x".repeat(VERIFIER_EXAMPLES_MAX + 1)), "cut");
  assert.match(cut, /verifier-examples\.md is longer than 8000 characters: the rest is cut/);
  mkdirSync(join(c.folder("api"), "verifier-examples.md"), { recursive: true });
  assert.equal(c.verifierExamples("api"), undefined, "unreadable (a folder)");
});
