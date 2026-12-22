// The renderer's state store (src/renderer/src/store.ts): unchanged parts keep their identity across pushes, so a
// selector returns the same object and its component does not render again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore, EMPTY_STATE, rawState, sameItems, selection, setAppState, share, shallowEqual, shownState } from "../src/renderer/src/store.ts";
import type { Chat } from "../src/shared/chat.ts";
import type { Feature, State } from "../src/shared/types.ts";

const feature = (id: string, extra: Partial<Feature> = {}): Feature => ({ id, name: id, folder: `/f/${id}`, createdAt: "2026-01-01T00:00:00Z", archived: false, port: 45000, repos: [], ...extra });
const chat = (id: string, featureId: string, extra: Partial<Chat> = {}): Chat => ({ id, featureId, title: id, model: "opus", effort: "high", mode: "default", createdAt: "2026-01-01T00:00:00Z", ...extra });
const state = (features: Feature[], chats: Chat[] = [], extra: Partial<State> = {}): State => ({ ...EMPTY_STATE, features, chats, ...extra });
// What main pushes: a fresh copy each time (structuredClone stands in for IPC).
const push = <T>(v: T): T => structuredClone(v);

test("an equal copy is the old value itself", () => {
  const a = state([feature("a"), feature("b")], [chat("c1", "a")]);
  assert.equal(share(a, push(a)), a);
});

test("only the changed feature is a new object; the others, the chats and the sidebar keep theirs", () => {
  const a = state([feature("a"), feature("b", { title: "B" })], [chat("c1", "a"), chat("c2", "b")]);
  const next = push(a);
  next.features[1].title = "B2";
  const s = share(a, next);
  assert.notEqual(s, a);
  assert.notEqual(s.features, a.features);
  assert.equal(s.features[0], a.features[0]);
  assert.notEqual(s.features[1], a.features[1]);
  assert.equal(s.features[1].title, "B2");
  // Inside the changed feature, its unchanged parts too.
  assert.equal(s.features[1].repos, a.features[1].repos);
  assert.equal(s.chats, a.chats);
  assert.equal(s.sidebar, a.sidebar);
});

test("items with an id are matched by it: one added in front leaves the others as they were", () => {
  const a = state([feature("a"), feature("b")]);
  const next = push(a);
  next.features.unshift(feature("new"));
  const s = share(a, next);
  assert.equal(s.features[1], a.features[0]);
  assert.equal(s.features[2], a.features[1]);
  assert.equal(s.features[0].id, "new");
});

test("a removed item drops out; reordering keeps the items but not the array", () => {
  const a = state([feature("a"), feature("b"), feature("c")]);
  const removed = share(a, state(push(a.features).filter((f) => f.id !== "b")));
  assert.deepEqual(removed.features.map((f) => f.id), ["a", "c"]);
  assert.equal(removed.features[1], a.features[2]);
  const reordered = share(a, state(push(a.features).reverse()));
  assert.notEqual(reordered.features, a.features);
  assert.equal(reordered.features[0], a.features[2]);
});

test("wish runs are matched by their key", () => {
  const run = { key: "shop#7", repo: "shop", number: 7, title: "x", url: "u", line: "", stage: "implementing" as const, rounds: 0, startedAt: "s", updatedAt: "u" };
  const a = state([], [], { wishRuns: [run, { ...run, key: "shop#8", number: 8 }] });
  const next = push(a);
  next.wishRuns![1].stage = "verifying";
  const s = share(a, next);
  assert.equal(s.wishRuns![0], a.wishRuns![0]);
  assert.notEqual(s.wishRuns![1], a.wishRuns![1]);
});

test("a key that appears or goes away is a change; primitives and nulls compare by value", () => {
  const a = { x: 1, y: null as null | number };
  assert.equal(share(a, { x: 1, y: null }), a);
  assert.notEqual(share(a, { x: 1, y: 2 }), a);
  assert.notEqual(share<object>(a, { x: 1 }), a);
  assert.notEqual(share<object>(a, { x: 1, y: null, z: 0 }), a);
  assert.deepEqual(share<unknown>([1, 2], { 0: 1, 1: 2 }), { 0: 1, 1: 2 });
});

test("the store calls its listeners only when something changed", () => {
  const s = createStore(state([feature("a")]));
  let calls = 0;
  const off = s.subscribe(() => calls++);
  const before = s.get();
  s.set(push(before));
  assert.equal(calls, 0);
  assert.equal(s.get(), before);
  s.set(state([feature("a", { title: "A" })]));
  assert.equal(calls, 1);
  off();
  s.set(state([]));
  assert.equal(calls, 1);
});

test("a selection stays the same object while it is equal, whatever the selector's identity", () => {
  const pick = selection<State, Feature[]>(sameItems);
  const a = state([feature("a"), feature("b", { status: "paused" })]);
  const active = (s: State) => s.features.filter((f) => f.status !== "paused");
  const first = pick(a, active);
  // A new inline selector on the same state: the same array.
  assert.equal(pick(a, (s) => s.features.filter((f) => f.status !== "paused")), first);
  // A push changing only the paused feature: still the same array.
  const next = push(a);
  next.features[1].title = "B";
  assert.equal(pick(share(a, next), active), first);
  // A push changing the active one: a new array.
  const third = push(a);
  third.features[0].title = "A";
  assert.notEqual(pick(share(a, third), active), first);
});

test("shallowEqual compares one level by identity", () => {
  const o = {};
  assert.ok(shallowEqual({ a: 1, b: o }, { a: 1, b: o }));
  assert.ok(!shallowEqual({ a: 1, b: o }, { a: 1, b: {} }));
  assert.ok(!shallowEqual<object>({ a: 1 }, { a: 1, b: 2 }));
});

test("the shown state leaves Coda runs and auditions out, and keeps identity across pushes", () => {
  const coda = feature("coda", { kind: "chat", codaFor: { name: "x", folder: "/x", archived: true, repos: [] } });
  const s = state([feature("a"), coda], [chat("c1", "a"), chat("c2", "coda")]);
  setAppState(s);
  assert.deepEqual(shownState.get().features.map((f) => f.id), ["a"]);
  assert.deepEqual(shownState.get().chats.map((c) => c.id), ["c1"]);
  assert.equal(rawState.get().features.length, 2);
  const shown = shownState.get();
  setAppState(push(s));
  assert.equal(shownState.get(), shown);
  // The Coda run's chat changing leaves the shown state alone.
  const next = push(s);
  next.chats[1].title = "renamed";
  setAppState(next);
  assert.equal(shownState.get(), shown);
  assert.equal(rawState.get().chats[1].title, "renamed");
  setAppState(EMPTY_STATE);
});
