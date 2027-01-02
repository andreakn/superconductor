// What the Stream Deck knows of the features (core/deckworld.ts), from the chats' states, the PRs and the transcripts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type DeckSources, deckAsk, deckStage, DeckWatch, onDeck, overviewDue } from "../src/main/core/deckworld.ts";
import type { Chat, ChatItem } from "../src/shared/chat.ts";
import type { DeckAsk, DeckFeature } from "../src/shared/deck.ts";
import type { Feature, FeatureOverview } from "../src/shared/types.ts";

const feature = (id: string, o: object = {}): Feature => ({ id, name: `song-${id}`, title: `The ${id} work`, status: "active", repos: [], ...o }) as unknown as Feature;
const chat = (id: string, featureId: string, repo?: string): Chat => ({ id, featureId, ...(repo ? { repo } : {}) }) as unknown as Chat;
const pr = (o: object = {}) => ({ number: 7, url: "https://example.com/7", state: "OPEN", mergeable: "MERGEABLE", reviewDecision: null, threads: [], approvals: [], changesRequested: [], requested: [], checks: { state: "passing", failed: [] }, ...o });
const overview = (...repos: object[]): FeatureOverview => ({ repos }) as unknown as FeatureOverview;
const question = (id: string, answered = false): ChatItem => ({ kind: "question", id, answered, answers: null, questions: [{ question: "Which?", header: "", multiSelect: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] }] }) as unknown as ChatItem;

type State = { running?: boolean; waiting?: boolean; ask?: DeckAsk; ended?: { ok: boolean; text?: string } };
function sources(features: Feature[], chats: Chat[], states: Record<string, State> = {}, o: Partial<DeckSources> = {}): DeckSources {
  return {
    features,
    chats,
    chat: (id) => ({ running: Boolean(states[id]?.running), waiting: Boolean(states[id]?.waiting) }),
    ask: (id) => states[id]?.ask,
    unread: new Map(Object.entries(states).flatMap(([id, s]) => (s.ended ? [[id, s.ended] as const] : []))),
    overview: () => undefined,
    runs: {},
    programs: {},
    ...o,
  };
}
const ask = (chatId: string, id = "q1"): DeckAsk => ({ chat: chatId, id, kind: "question", questions: [{ question: "Which?", options: ["A", "B"], multi: false }] });
const one = (s: DeckSources): DeckFeature => new DeckWatch().features(s)[0];

test("the newest open question is what a chat waits for", () => {
  assert.deepEqual(deckAsk("c", [question("q1", true), question("q2")]), { ...ask("c", "q2") });
  assert.equal(deckAsk("c", [question("q1", true)]), undefined);
  assert.equal(deckAsk("c", []), undefined);
});

test("a permission request says what it wants to do; one answered is over", () => {
  const item = (o: object) => ({ kind: "permission", id: "p", tool: "Bash", input: { command: "git push" }, ...o }) as unknown as ChatItem;
  assert.deepEqual(deckAsk("c", [item({})]), { chat: "c", id: "p", kind: "permission", tool: "Bash", text: "git push", whole: true });
  // It was given more than the command: the text is not all of it.
  const more = deckAsk("c", [item({ input: { command: "git push", dangerouslyDisableSandbox: true } })]);
  assert.ok(more?.kind === "permission" && !more.whole);
  assert.equal(deckAsk("c", [item({ answer: false })]), undefined);
  const odd = deckAsk("c", [item({ input: null })]);
  assert.ok(odd?.kind === "permission" && odd.text);
});

test("what a deck cannot answer is for the window", () => {
  assert.equal(deckAsk("c", [{ kind: "site_ask", id: "s", site: "example.com", url: "https://example.com" }])?.kind, "window");
  assert.equal(deckAsk("c", [{ kind: "proposal", id: "p", repos: [{ name: "shop", reason: "" }] }])?.kind, "window");
});

test("a feature's state is that of its most urgent chat, and the press opens that chat", () => {
  const chats = [chat("main", "f"), chat("repo", "f", "shop")];
  const f = one(sources([feature("f")], chats, { main: { running: true }, repo: { running: true, waiting: true, ask: ask("repo") } }));
  assert.equal(f.state, "needs");
  assert.equal(f.busy, true);
  assert.equal(f.wantsChat, "repo");
  assert.equal(f.ask?.id, "q1");
  assert.match(f.waitingFor ?? "", /Which\?/);
});

test("of two questions the central chat's comes first, whichever is older", () => {
  for (const chats of [[chat("main", "f"), chat("repo", "f", "shop")], [chat("repo", "f", "shop"), chat("main", "f")]]) {
    const f = one(sources([feature("f")], chats, { main: { running: true, waiting: true, ask: ask("main") }, repo: { running: true, waiting: true, ask: ask("repo") } }));
    assert.equal(f.ask?.chat, "main");
  }
});

test("a chat that finished unseen wants to be read, one that stopped is failing, a read one is done", () => {
  const at = (s: State) => one(sources([feature("f")], [chat("c", "f")], { c: s }));
  const read = at({ ended: { ok: true, text: "Fixed it." } });
  assert.deepEqual([read.state, read.wants, read.wantsChat], ["review", true, "c"]);
  assert.deepEqual([at({ ended: { ok: false, text: "no credit" } }).state, at({ running: true }).state], ["failing", "working"]);
  assert.deepEqual([at({}).state, at({}).wants], ["done", undefined]);
});

test("a paused feature with nothing going on sleeps, and wakes when it wants something", () => {
  const paused = feature("f", { status: "paused" });
  assert.equal(one(sources([paused], [chat("c", "f")])).state, "asleep");
  assert.equal(one(sources([paused], [chat("c", "f")], { c: { ended: { ok: true } } })).state, "review");
});

test("failing CI wants you, but not while an agent is at it", () => {
  const ov = overview({ name: "shop", pr: pr({ checks: { state: "failing", failed: [{}] } }) });
  const f = (s: Record<string, State>) => one(sources([feature("f", { repos: [{ name: "shop" }] })], [chat("c", "f")], s, { overview: () => ov }));
  assert.deepEqual([f({}).state, f({}).wants], ["failing", true]);
  assert.equal(f({ c: { running: true } }).wants, undefined);
  assert.deepEqual(f({}).repos, [{ name: "shop", pr: { number: 7, url: "https://example.com/7", state: "OPEN", checks: "failing" } }]);
});

test("since when: kept while it stays so, new with each question", () => {
  const w = new DeckWatch();
  const s = (id: string) => sources([feature("f")], [chat("c", "f")], { c: { running: true, waiting: true, ask: ask("c", id) } });
  assert.equal(w.features(s("q1"), 1000)[0].since, 1000);
  assert.equal(w.features(s("q1"), 5000)[0].since, 1000);
  assert.equal(w.features(s("q2"), 9000)[0].since, 9000);
});

test("how far it has come: no PR, open, merged, in test, in prod", () => {
  const merged = (tags: string[]) => ({ name: "shop", pr: pr({ state: "MERGED" }), stages: ["test", "prod"], release: tags.map((stage) => ({ stage, tags: ["v1"] })) });
  assert.equal(deckStage(undefined), 0);
  assert.equal(deckStage(overview({ name: "shop", pr: null })), 0);
  assert.equal(deckStage(overview({ name: "shop", pr: pr({ state: "CLOSED" }) })), 0);
  assert.equal(deckStage(overview({ name: "shop", pr: pr() })), 1);
  assert.equal(deckStage(overview(merged([]))), 2);
  assert.equal(deckStage(overview(merged(["test"]))), 3);
  assert.equal(deckStage(overview(merged(["test", "prod"]))), 4);
  // One repo is still open: the feature is not merged.
  assert.equal(deckStage(overview(merged(["test", "prod"]), { name: "api", pr: pr() })), 1);
});

test("what the app works in behind the scenes, and what is archived, has no key", () => {
  assert.equal(onDeck(feature("f")), true);
  for (const o of [{ archived: true }, { codaFor: "x" }, { auditionFor: {} }, { automation: "a" }]) assert.equal(onDeck(feature("f", o)), false);
});

test("PRs are looked at in turn: only of features on a key, the longest ago first, quiet ones rarely", () => {
  const f = (id: string, o: Partial<DeckFeature> = {}) => ({ id, state: "done", repos: [{ name: "shop" }], ...o }) as unknown as DeckFeature;
  const all = [f("a"), f("b"), f("c", { state: "asleep" }), f("d", { repos: [] }), f("off")];
  const shown = new Set(["a", "b", "c", "d"]);
  const now = 10_000_000;
  const due = (at: Record<string, number>) => overviewDue(all, shown, (id) => at[id], now, 180_000);
  assert.equal(due({ a: now - 200_000, b: now - 300_000, c: now - 400_000 }), "b");
  assert.equal(due({ a: now - 1000, b: now - 1000, c: now - 400_000 }), undefined);
  assert.equal(due({ a: now - 1000, b: now - 1000, c: now - 1_000_000 }), "c");
  assert.equal(due({ a: now, b: now }), "c");
});

test("a feature with something a pause holds back says so", () => {
  const s = sources([feature("a"), feature("b")], [chat("c1", "a"), chat("c2", "b")], {}, { held: { a: { cut: 1, queued: 0 } } });
  assert.deepEqual(new DeckWatch().features(s).map((f) => f.held), [true, undefined]);
});

test("a snoozed feature sleeps and does not call, whatever it would say, until the snooze runs out", () => {
  const now = Date.now();
  const at = (snooze?: object) => new DeckWatch().features(sources([feature("f", snooze ? { snooze } : {})], [chat("c", "f")], { c: { ended: { ok: true, text: "Done." } } }), now)[0];
  assert.deepEqual([at().state, at().wants], ["review", true]);
  const asleep = at({ at: new Date(now).toISOString(), until: new Date(now + 60_000).toISOString() });
  assert.deepEqual([asleep.state, Boolean(asleep.wants)], ["asleep", false]);
  assert.equal(at({ at: new Date(now).toISOString(), untilChange: true }).state, "asleep");
  assert.equal(at({ at: "2027-01-01T00:00:00Z", until: new Date(now - 1).toISOString() }).state, "review");
});
