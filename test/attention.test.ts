// The tooltip on a tab's attention dot names the chats that want the user.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatItem } from "../src/shared/chat.ts";
import {
  addEntry,
  askLine,
  attentionTitle,
  type ChatSignals,
  chatAttention,
  entryOf,
  featureAttention,
  type InboxEntry,
  lastEnded,
  markChatRead,
  nextUnread,
  nextUnreadKey,
  type RepoSignals,
  repoAttention,
  unreadCount,
  waitingText,
} from "../src/shared/attention.ts";

test("nothing wants the user: no title", () => {
  assert.equal(attentionTitle([]), undefined);
  assert.equal(attentionTitle([{ title: "a", state: undefined }]), undefined);
});
test("one chat waiting names it", () => assert.equal(attentionTitle([{ title: "Fix login", state: "needs" }]), "Needs you: Fix login"));
test("several waiting say how many", () =>
  assert.equal(
    attentionTitle([
      { title: "a", state: "needs" },
      { title: "b", state: "needs" },
    ]),
    "2 chats need you: a, b",
  ));
test("finished chats are named", () =>
  assert.equal(
    attentionTitle([
      { title: "a", state: "done" },
      { title: "b", state: "done" },
      { title: "c", state: undefined },
    ]),
    "Finished while you were away: a, b",
  ));
test("waiting comes before finished", () =>
  assert.equal(
    attentionTitle([
      { title: "done one", state: "done" },
      { title: "waiting one", state: "needs" },
    ]),
    "Needs you: waiting one\nFinished while you were away: done one",
  ));
test("a blank title still names something", () => assert.equal(attentionTitle([{ title: " ", state: "needs" }]), "Needs you: Untitled chat"));

test("a chat's name carries what it asks", () =>
  assert.equal(attentionTitle([{ title: "Fix login", state: "needs", waitingFor: "your answer: Which database?" }]), "Needs you: Fix login (your answer: Which database?)"));

// ---- The five states ----
const chat = (c: Partial<ChatSignals> = {}): ChatSignals => ({ running: false, unread: false, ...c });

test("an open ask is 'needs you', even while the turn runs, with the question as its line", () => {
  const l = chatAttention(chat({ running: true, ask: "Which database?\nmore" }));
  assert.deepEqual(l, { state: "needs", waitingFor: "your answer: Which database?" });
  assert.equal(waitingText(l), "waiting for: your answer: Which database?");
});
test("a running turn is 'working' and waits for nobody", () => assert.deepEqual(chatAttention(chat({ running: true, unread: true })), { state: "working" }));
test("a turn that stopped unseen is 'failing', with the error", () =>
  assert.deepEqual(chatAttention(chat({ unread: true, ended: { ok: false, text: "Stopped: out of credit" } })), { state: "failing", waitingFor: "you to look at why it stopped: out of credit" }));
test("a turn that finished unseen is 'ready for review', with the answer's start", () => {
  assert.deepEqual(chatAttention(chat({ unread: true, ended: { ok: true, text: "Added the inbox." } })), { state: "review", waitingFor: "you to read its answer: Added the inbox." });
  assert.equal(chatAttention(chat({ unread: true, ended: { ok: true, text: "Done." } })).waitingFor, "you to look at what it did");
});
test("a chat that was seen is 'done'", () => assert.deepEqual(chatAttention(chat({ ended: { ok: false, text: "x" } })), { state: "done" }));

const item = (x: Record<string, unknown>) => x as unknown as ChatItem;
test("askLine reads the newest open question or permission from the transcript", () => {
  assert.equal(askLine([]), undefined);
  const q = item({ kind: "question", id: "q", answered: false, answers: null, questions: [{ question: "Use Postgres?", header: "", options: [], multiSelect: false }] });
  assert.equal(askLine([q]), "Use Postgres?");
  assert.equal(askLine([item({ ...q, answered: true })]), undefined);
  assert.equal(askLine([item({ kind: "permission", id: "p", tool: "Bash", input: {} })]), "may it use Bash?");
  assert.equal(askLine([item({ kind: "permission", id: "p", tool: "Bash", input: {}, answer: true })]), undefined);
});
test("lastEnded: how the last turn ended, and nothing once a new turn began", () => {
  const user = item({ kind: "user", id: "u", text: "go" });
  const text = item({ kind: "text", id: "t", text: "All done\nsecond line" });
  assert.deepEqual(lastEnded([user, text, item({ kind: "result", id: "r", ok: true })]), { ok: true, text: "All done" });
  assert.deepEqual(lastEnded([user, item({ kind: "result", id: "r", ok: false, error: "boom" })]), { ok: false, text: "boom" });
  assert.equal(lastEnded([user, text, item({ kind: "result", id: "r", ok: true }), user]), undefined);
});

// ---- A repo's PR ----
const pr = (p: Partial<NonNullable<RepoSignals["pr"]>> = {}): NonNullable<RepoSignals["pr"]> => ({
  state: "OPEN",
  mergeable: "MERGEABLE",
  reviewDecision: null,
  threads: [],
  approvals: [],
  changesRequested: [],
  requested: [],
  checks: { state: "passing", failed: [] },
  ...p,
});
test("failing checks, conflicts and requested changes are 'failing'", () => {
  assert.deepEqual(repoAttention({ pr: pr({ checks: { state: "failing", failed: [1, 2] } }) }), { state: "failing", waitingFor: "the checks to pass (2 failing)" });
  assert.equal(repoAttention({ pr: pr({ mergeable: "CONFLICTING" }) }).state, "failing");
  assert.equal(repoAttention({ pr: pr({ changesRequested: ["bob"] }) }).waitingFor, "the changes bob asked for to be made");
});
test("an open PR without a verdict waits for review; an approved one for the merge", () => {
  assert.deepEqual(repoAttention({ pr: pr({ requested: ["alice"] }) }), { state: "review", waitingFor: "a review (asked: alice)" });
  assert.deepEqual(repoAttention({ pr: pr() }), { state: "review", waitingFor: "a review of the PR" });
  assert.deepEqual(repoAttention({ pr: pr({ reviewDecision: "APPROVED" }) }), { state: "review", waitingFor: "you to merge the approved PR" });
  assert.equal(repoAttention({ pr: pr({ threads: [1] }) }).waitingFor, "you to answer 1 unresolved review comment");
});
test("pending checks are 'working'; a merged PR is 'done', and settles a stale 'blocked'", () => {
  assert.equal(repoAttention({ pr: pr({ checks: { state: "pending", failed: [] } }) }).state, "working");
  assert.equal(repoAttention({ pr: pr({ state: "MERGED" }), reported: { status: "blocked", text: "x" } }).state, "done");
});
test("an agent's report of needing input beats the PR", () =>
  assert.deepEqual(repoAttention({ reported: { status: "needs-input", text: "Which branch?" }, pr: pr({ checks: { state: "failing", failed: [1] } }) }), { state: "needs", waitingFor: "your answer: Which branch?" }));
test("reports without a PR: working, ready, done", () => {
  assert.equal(repoAttention({ reported: { status: "working", text: "" } }).state, "working");
  assert.equal(repoAttention({ reported: { status: "ready", text: "" } }).state, "review");
  assert.equal(repoAttention({}).state, "done");
});

// ---- A feature ----
test("a feature takes the most urgent state of its chats and repos", () => {
  const f = featureAttention({ chats: [{ state: "working" }, { state: "review", waitingFor: "you to read its answer: x" }], repos: [{ pr: pr({ checks: { state: "failing", failed: [1] } }) }] });
  assert.equal(f.state, "failing");
  assert.equal(featureAttention({ chats: [{ state: "working" }], repos: [] }).state, "working");
  assert.equal(featureAttention({ chats: [], repos: [] }).state, "done");
});
test("a chat's question outranks a failing PR; comments to bless need you", () => {
  assert.equal(featureAttention({ chats: [{ state: "needs", waitingFor: "your answer: ?" }], repos: [{ pr: pr({ mergeable: "CONFLICTING" }) }] }).state, "needs");
  assert.equal(featureAttention({ chats: [], repos: [], blessing: 2 }).waitingFor, "you to bless 2 comments by others");
});

// ---- The inbox ----
const entry = (id: string, chatId: string, kind: InboxEntry["kind"], at: number, read = false): InboxEntry => ({ id, chatId, kind, text: id, at, read });
test("entries come newest first, an id is kept once, and only the last N stay", () => {
  let l: InboxEntry[] = [];
  l = addEntry(l, entry("a", "c1", "needs", 1));
  l = addEntry(l, entry("b", "c2", "review", 2));
  l = addEntry(l, entry("a", "c1", "needs", 3));
  assert.deepEqual(l.map((e) => e.id), ["a", "b"]);
  for (let i = 0; i < 5; i++) l = addEntry(l, entry(`n${i}`, "c3", "review", 10 + i), 3);
  assert.deepEqual(l.map((e) => e.id), ["n4", "n3", "n2"]);
});
test("opening a chat reads its entries", () => {
  const l = [entry("a", "c1", "needs", 1), entry("b", "c2", "review", 2)];
  const r = markChatRead(l, "c1");
  assert.deepEqual(r.map((e) => e.read), [true, false]);
  assert.equal(unreadCount(r), 1);
  assert.equal(markChatRead(r, "c1"), r);
});
test("next unread: asks first, then stops, then finished, the oldest of each first", () => {
  const l = [entry("fin", "c1", "review", 1), entry("fail", "c2", "failing", 5), entry("ask2", "c3", "needs", 9), entry("ask1", "c4", "needs", 4), entry("seen", "c5", "needs", 0, true)];
  assert.equal(nextUnread(l)?.id, "ask1");
  assert.equal(nextUnread(l, (c) => c !== "c4" && c !== "c3")?.id, "fail");
  assert.equal(nextUnread([entry("x", "c", "needs", 1, true)]), undefined);
});
test("a notification becomes an entry: asked, stopped or finished", () => {
  assert.equal(entryOf("c", { kind: "needs", what: "question", body: "Which?" }, 1, "q1").kind, "needs");
  assert.equal(entryOf("c", { kind: "done", what: "stopped", body: "Stopped: x" }, 1, "r1").kind, "failing");
  assert.equal(entryOf("c", { kind: "done", what: "done", body: "ok" }, 1, "r2").kind, "review");
  assert.equal(entryOf("c", { kind: "done", what: "done", body: "ok" }, 1, "r2").id, "c:r2");
});
test("the next-unread key is Cmd+Shift+U on a Mac and Ctrl+Shift+U elsewhere, and clashes with nothing else", () => {
  const k = (o: Partial<Parameters<typeof nextUnreadKey>[0]>) => ({ key: "U", altKey: false, metaKey: false, ctrlKey: false, shiftKey: true, ...o });
  assert.equal(nextUnreadKey(k({ metaKey: true }), true), true);
  assert.equal(nextUnreadKey(k({ ctrlKey: true }), true), false);
  assert.equal(nextUnreadKey(k({ ctrlKey: true }), false), true);
  assert.equal(nextUnreadKey(k({ ctrlKey: true, shiftKey: false }), false), false);
  assert.equal(nextUnreadKey(k({ metaKey: true, altKey: true }), true), false);
  assert.equal(nextUnreadKey(k({ metaKey: true, key: "]" }), true), false);
});
test("a turn that was paused has not ended", () => assert.equal(lastEnded([{ kind: "result", id: "r", ok: false, durationMs: 1, turns: 0, paused: true }]), undefined));
