import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, mock, test } from "node:test";
import { ARM_MS, ASK_SHOWN_MS, BOUNCE_MS, Decks, HOLD_MS, readSaved } from "../src/main/core/deck.ts";
import { DECK_ICONS } from "../src/shared/deck-icons.ts";
import {
  choose,
  clearSlot,
  type DeckAsk,
  type DeckDo,
  type DeckFeature,
  type DeckFrame,
  type DeckKey,
  type DeckModelId,
  type DeckReport,
  type DeckWorld,
  DECK_MODELS,
  deckLabel,
  deckLayout,
  deckModel,
  deckNow,
  HOME,
  LABEL_MAX,
  modelOfUsb,
  moveSlot,
  nextOf,
  overKeys,
  putOnSlot,
  stepOf,
  tidySlots,
  wanting,
} from "../src/shared/deck.ts";

const feature = (id: string, o: Partial<DeckFeature> = {}): DeckFeature => ({ id, title: `Title ${id}`, label: id, icon: "rocket", hue: "sky", state: "done", since: 0, repos: [{ name: "shop" }], ...o });
const world = (features: DeckFeature[], report: Partial<DeckReport> | null = { screen: "board" }, o: Partial<DeckWorld> = {}): DeckWorld => ({ features, report: report && { screen: "feature", ...report }, windowShown: true, halls: 1, ...o });
const question: DeckAsk = { chat: "c1", id: "q1", kind: "question", questions: [{ question: "Which one?", options: ["Red", "Blue"], multi: false }] };
const permission: DeckAsk = { chat: "c1", id: "p1", kind: "permission", tool: "Bash", text: "rm -rf build" };
const words = (k: DeckKey): string => (k.face.t === "control" ? k.face.label : k.face.t === "text" ? k.face.text : k.face.t === "feature" ? k.face.label : k.face.t === "repo" ? k.face.name : "");
const named = (keys: DeckKey[], label: string): DeckKey => {
  const k = keys.find((x) => words(x) === label);
  assert.ok(k, `there is a key "${label}" among ${keys.map(words).filter(Boolean).join(", ")}`);
  return k;
};

test("every deck: each key is a feature's or a control's, once, and the way to every page is always there", () => {
  for (const m of DECK_MODELS) {
    const l = deckLayout(m);
    const all = [...l.body, ...l.controls.map((c) => c.key)].sort((a, b) => a - b);
    assert.deepEqual(all, Array.from({ length: m.cols * m.rows }, (_, i) => i), m.id);
    const now = deckNow(world([feature("a")]), ["a"], HOME, m);
    assert.equal(now.keys.length, m.cols * m.rows);
    const ways = [...now.keys, ...now.dials].map((k) => k.tap);
    assert.ok(ways.some((d) => d?.do === "page" && d.page === "more"), `${m.id} has More`);
    // From every page there is a way home.
    for (const page of ["more", "off", "feature"] as const) {
      const p = deckNow(world([feature("a")], { feature: "a" }), ["a"], { page, at: 0 }, m);
      assert.equal(p.view.page, page, `${m.id} shows ${page}`);
      assert.ok([...p.keys, ...p.dials].some((k) => k.tap?.do === "page" && k.tap.page === "home"), `${m.id}: home from ${page}`);
    }
  }
  assert.deepEqual(DECK_MODELS.map((m) => deckLayout(m).body.length), [4, 6, 8, 10, 24, 27, 24]);
});

test("USB models by the library's names", () => {
  assert.equal(modelOfUsb("xl"), "xl");
  assert.equal(modelOfUsb("32-module"), "xl");
  assert.equal(modelOfUsb("original-mk2-scissor"), "mk2");
  assert.equal(modelOfUsb("15-module"), "mk2");
  assert.equal(modelOfUsb("6-module"), "mini");
  assert.equal(modelOfUsb("pedal"), undefined);
});

test("every sign used is there to draw", () => {
  const src = readFileSync(new URL("../src/shared/deck.ts", import.meta.url), "utf8");
  for (const [, name] of src.matchAll(/icon: "([a-z0-9-]+)"/g)) assert.ok(name in DECK_ICONS, name);
});

test("labels: the first words that say something, at most what fits", () => {
  assert.equal(deckLabel("Add support for VIPPS login"), "VIPPS login");
  assert.equal(deckLabel("Use the elgato streamdeck in Superconductor"), "elgato");
  assert.equal(deckLabel("Internationalisation"), "Internation…");
  assert.equal(deckLabel("CRI: stores in prod"), "CRI stores");
  assert.equal(deckLabel("Shop opening times page"), "Shop opening");
  assert.equal(deckLabel("Checkout with VIPPS now"), "Checkout now");
  assert.equal(deckLabel("the"), "the");
  assert.equal(deckLabel(""), "");
  for (const t of ["Heartbeats for the CSM workers", "Ærlig talt – øl", "a-very-long-hyphenated-name x"]) assert.ok(deckLabel(t).length <= LABEL_MAX, t);
});

test("a text over keys: cut between words, and says when there is more", () => {
  assert.deepEqual(overKeys("one two three four", 3, 8), ["one two", "three", "four"]);
  const cut = overKeys("one two three four five six", 2, 8);
  assert.equal(cut.length, 2);
  assert.ok(cut[1].endsWith("…"));
  assert.ok(overKeys("x".repeat(100), 9, 30).every((l) => l.length <= 30));
});

test("places: a feature that ends leaves its own empty, nothing else moves, a new one takes the first free", () => {
  const fs = [feature("a"), feature("b"), feature("c")];
  assert.deepEqual(tidySlots([], fs, true, []), ["a", "b", "c"]);
  assert.deepEqual(tidySlots(["a", "b", "c"], [fs[0], fs[2]], true, []), ["a", null, "c"]);
  assert.deepEqual(tidySlots(["a", null, "c"], [fs[0], fs[2], feature("d")], true, []), ["a", "d", "c"]);
  assert.deepEqual(tidySlots(["a"], fs, false, []), ["a"]);
  assert.deepEqual(tidySlots([], [feature("w", { wish: true }), fs[0], fs[1]], true, ["b"]), ["a"], "no wish, none taken off");
  assert.deepEqual(tidySlots([], [feature("talk", { chat: true }), fs[0]], true, []), ["a", "talk"], "features before chats");
});

test("moving: swaps two, or moves to an empty one; a taken place is never written over", () => {
  assert.deepEqual(moveSlot(["a", "b"], 0, 1), ["b", "a"]);
  assert.deepEqual(moveSlot(["a", "b"], 0, 4), [null, "b", null, null, "a"]);
  assert.deepEqual(moveSlot(["a"], 0, -1), ["a"]);
  assert.deepEqual(putOnSlot(["a", "b"], "c", 1), ["a", "b"]);
  assert.deepEqual(putOnSlot(["a", null, "b"], "b", 1), ["a", "b"]);
  assert.deepEqual(clearSlot(["a", "b"], "b"), ["a"]);
});

test("Next: asks first, then failures, then the longest waiting; again: the one after the open one", () => {
  const fs = [feature("r", { state: "review", wants: true, since: 1 }), feature("f", { state: "failing", wants: true, since: 5 }), feature("n", { state: "needs", wants: true, since: 9 }), feature("quiet")];
  assert.deepEqual(wanting(world(fs)).map((f) => f.id), ["n", "f", "r"]);
  assert.equal(nextOf(world(fs))?.id, "n");
  assert.equal(nextOf(world(fs, { feature: "n" }))?.id, "f");
  assert.equal(nextOf(world(fs, { feature: "r" }))?.id, "n");
  assert.equal(nextOf(world([fs[3]])), undefined);
});

test("the dial goes along the keys, round the end", () => {
  const w = world([feature("a"), feature("b")], { feature: "b" });
  assert.equal(stepOf(w, ["a", null, "b"], 1)?.id, "a");
  assert.equal(stepOf(w, ["a", null, "b"], -1)?.id, "a");
  assert.equal(stepOf(world([feature("a")], null), ["a"], 1)?.id, "a");
});

test("the open feature's keys follow what the window offers", () => {
  const xl = deckModel("xl");
  const at = (offers: object) => deckNow(world([feature("a")], { feature: "a", offers: { feature: "a", ...offers } }), ["a"], HOME, xl).keys;
  assert.equal(named(at({ fix: 1, create: 1 }), "Fix CI").tap?.do, "window");
  assert.deepEqual(named(at({ create: 1 }), "Create PR").tap, { do: "window", command: "deckDo:create:a", show: true });
  assert.equal(named(at({ merge: 2 }), "Merge").tap?.do, "arm", "a merge is asked twice");
  assert.equal(named(at({}), "Next step").tap, undefined);
  // Offers for another feature (the window has not caught up) are not this one's.
  const stale = deckNow(world([feature("a"), feature("b")], { feature: "a", offers: { feature: "b", merge: 1 } }), ["a"], HOME, xl).keys;
  assert.equal(named(stale, "Next step").tap, undefined);
});

test("while the window shows a peer, or another screen, nothing is the open feature", () => {
  for (const r of [{ feature: "a", peer: true }, { feature: "a", screen: "board" }, null]) {
    const now = deckNow(world([feature("a", { ask: question, state: "needs" })], r), ["a"], HOME, deckModel("xl"));
    assert.equal(named(now.keys, "Answer").tap, undefined);
    assert.equal(named(now.keys, "Talk").tap, undefined);
    assert.equal(now.keys[0].tap?.do, "open");
  }
});

test("Allow is offered only while the window shows that very request", () => {
  const f = feature("a", { state: "needs", ask: permission });
  const at = (r: Partial<DeckReport>, o: Partial<DeckWorld> = {}) => deckNow(world([f], { feature: "a", ...r }, o), ["a"], { page: "answer", at: 0 }, deckModel("xl")).keys;
  assert.equal(named(at({ chat: "c1" }), "Allow").tap?.do, "allow");
  for (const keys of [at({ chat: "c2" }), at({}), at({ chat: "c1" }, { windowShown: false })]) {
    assert.ok(!keys.some((k) => words(k) === "Allow"));
    assert.equal(named(keys, "In window").tap?.do, "open");
    assert.equal(named(keys, "Deny").tap?.do, "allow", "no is always safe");
  }
});

test("answers: one of several, any of several, more than one question", () => {
  const ask: Extract<DeckAsk, { kind: "question" }> = { chat: "c", id: "q", kind: "question", questions: [{ question: "A?", options: ["1", "2"], multi: true }, { question: "B?", options: ["x", "y"], multi: false }] };
  const step = (v: typeof HOME, q: number, o?: string) => {
    const r = choose(ask, v, q, o);
    assert.ok("view" in r);
    return r.view;
  };
  let v = step(HOME, 0, "1");
  v = step(v, 0, "2");
  v = step(v, 0, "1");
  assert.deepEqual(v.chosen?.picked[0], ["2"]);
  v = step(v, 0, "1");
  v = step(v, 0);
  assert.equal(v.chosen?.question, 1);
  assert.deepEqual(choose(ask, v, 1, "y"), { answers: { "A?": "2, 1", "B?": "y" } });
});

test("small decks page through what does not fit, and every option of a question can be reached", () => {
  const options = ["One", "Two", "Three", "Four", "Five", "Six"];
  const f = feature("a", { state: "needs", ask: { chat: "c", id: "q", kind: "question", questions: [{ question: "Pick?", options, multi: false }] } });
  for (const m of DECK_MODELS) {
    const seen = new Set<string>();
    let pages = 1;
    for (let at = 0; at < pages; at++) {
      const now = deckNow(world([f], { feature: "a", chat: "c" }), ["a"], { page: "answer", at }, m);
      pages = now.pages;
      for (const k of now.keys) if (k.tap?.do === "choose") seen.add(k.tap.option);
    }
    assert.deepEqual([...seen], options, m.id);
  }
});

// ---- The controller ----

let dir = "";
beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  dir = mkdtempSync(join(tmpdir(), "deck-"));
});
afterEach(() => {
  mock.timers.reset();
  rmSync(dir, { recursive: true, force: true });
});

function rig(w: DeckWorld, model: DeckModelId = "xl") {
  const done: DeckDo[] = [];
  const frames: DeckFrame[] = [];
  const state = { w };
  const decks = new Decks(join(dir, "deck.json"), { world: () => state.w, run: (d) => done.push(d) });
  decks.attach("d", model, (f) => frames.push(f));
  const last = () => frames.at(-1) as DeckFrame;
  const keyOf = (label: string) => {
    const i = last().keys.findIndex((k) => words(k) === label);
    assert.ok(i >= 0, `"${label}" is on the deck: ${last().keys.map(words).filter(Boolean).join(", ")}`);
    return i;
  };
  const down = (k: number) => decks.input("d", { t: "down", key: k });
  const up = (k: number) => decks.input("d", { t: "up", key: k });
  const tap = (label: string | number) => {
    const k = typeof label === "number" ? label : keyOf(label);
    down(k);
    up(k);
  };
  const pass = (ms: number) => mock.timers.tick(ms);
  return { decks, done, frames, state, last, keyOf, down, up, tap, pass, set: (n: DeckWorld) => ((state.w = n), decks.refresh()) };
}

test("a press opens the feature, at the chat that asks; pressed again, its own page", () => {
  const r = rig(world([feature("a"), feature("b", { state: "needs", wantsChat: "c9", wants: true })]));
  r.tap("b");
  assert.deepEqual(r.done, [{ do: "open", id: "b", chat: "c9" }]);
  // Open at once on the deck, before the window has said so.
  assert.equal((r.last().keys[1].face as { open?: true }).open, true);
  r.set(world(r.state.w.features, { feature: "b" }));
  r.tap("b");
  assert.ok(r.last().keys.some((k) => words(k) === "Plan"));
  assert.equal(r.done.length, 1, "nothing more was opened");
});

test("held, a feature is picked up; the next key takes it, and it is saved", () => {
  const r = rig(world([feature("a"), feature("b")]));
  r.down(0);
  r.pass(HOLD_MS);
  r.up(0);
  assert.equal(r.done.length, 0, "a hold opens nothing");
  r.tap(5);
  assert.deepEqual(r.decks.slots, [null, "b", null, null, null, "a"]);
  assert.deepEqual(readSaved(JSON.parse(readFileSync(join(dir, "deck.json"), "utf8"))).slots, r.decks.slots);
  r.tap(5);
  assert.deepEqual(r.done, [{ do: "open", id: "a" }], "put down: it opens again");
});

test("Merge takes a second press: not a bounce, not one much later", () => {
  const w = world([feature("a")], { feature: "a", offers: { feature: "a", merge: 1 } });
  const r = rig(w);
  const k = r.keyOf("Merge");
  r.tap(k);
  assert.match(words(r.last().keys[k] as DeckKey), /Press again/);
  r.pass(BOUNCE_MS - 50);
  r.tap(k);
  assert.equal(r.done.length, 0, "a bounce");
  r.pass(ARM_MS);
  assert.equal(words(r.last().keys[k] as DeckKey), "Merge", "forgotten");
  r.tap(k);
  r.pass(ARM_MS + 1000);
  r.tap(k);
  assert.equal(r.done.length, 0, "too late: it asks again");
  r.pass(BOUNCE_MS);
  r.tap(k);
  assert.deepEqual(r.done, [{ do: "window", command: "deckDo:merge1:a" }]);
});

test("a merge that grew between the presses asks again", () => {
  const at = (merge: number) => world([feature("a")], { feature: "a", offers: { feature: "a", merge } });
  const r = rig(at(1));
  const k = r.keyOf("Merge");
  r.tap(k);
  r.pass(1000);
  r.set(at(2));
  r.tap(k);
  assert.equal(r.done.length, 0);
});

test("an answer counts only for the question that was there to read", () => {
  const f = (ask: DeckAsk) => [feature("a", { state: "needs", ask })];
  const r = rig(world(f(question), { feature: "a", chat: "c1" }));
  r.tap("Answer");
  assert.deepEqual(r.done.shift(), { do: "open", id: "a", chat: "c1" }, "the window shows it whole");
  r.pass(ASK_SHOWN_MS);
  r.set(world(f({ ...question, id: "q2" }), { feature: "a", chat: "c1" }));
  r.tap("Red");
  assert.equal(r.done.length, 0, "another took its place under the finger");
  r.pass(ASK_SHOWN_MS);
  r.tap("Red");
  assert.deepEqual(r.done, [{ do: "answer", chat: "c1", ask: "q2", answers: { "Which one?": "Red" } }]);
});

test("Talk lasts while it is held, and ends when the deck goes", () => {
  const r = rig(world([feature("a")], { feature: "a" }));
  const k = r.keyOf("Talk");
  r.down(k);
  assert.deepEqual(r.done, [{ do: "talk", on: true }]);
  r.up(k);
  assert.deepEqual(r.done.at(-1), { do: "talk", on: false });
  r.down(k);
  r.decks.detach("d");
  assert.deepEqual(r.done.at(-1), { do: "talk", on: false });
});

test("locked, the keys are dark and dead", () => {
  const r = rig(world([feature("a", { title: "Secret" })]));
  r.decks.lock(true);
  assert.ok(r.last().keys.every((k) => k.face.t === "blank" && !k.tip));
  r.tap(0);
  assert.equal(r.done.length, 0);
  r.set(world([feature("a"), feature("b")]));
  assert.ok(r.last().keys.every((k) => k.face.t === "blank"), "also when something changes");
  r.decks.lock(false);
  r.tap("a");
  assert.equal(r.done.length, 1);
});

test("a feature taken off stays off; one that ends leaves its place empty", () => {
  const fs = [feature("a"), feature("b")];
  const r = rig(world(fs, { feature: "a" }));
  r.tap("a");
  r.tap("Take off");
  assert.deepEqual(r.decks.slots, [null, "b"]);
  r.set(world([...fs, feature("c")], { feature: "a" }));
  assert.deepEqual(r.decks.slots, ["c", "b"]);
  r.set(world([fs[1]]));
  assert.deepEqual(r.decks.slots, [null, "b"]);
});

test("a release that never came leaves no dead key", () => {
  const r = rig(world([feature("a")]));
  r.down(0);
  r.tap(0);
  assert.deepEqual(r.done, [{ do: "open", id: "a" }]);
});

test("nothing is sent when nothing changed", () => {
  const r = rig(world([feature("a")]));
  const n = r.frames.length;
  r.decks.refresh();
  r.decks.soon();
  r.pass(200);
  assert.equal(r.frames.length, n);
  r.set(world([feature("a", { state: "review" })]));
  assert.equal(r.frames.length, n + 1);
});

test("a deck.json that is broken or strange still gives a deck", () => {
  assert.equal(readSaved(null).settings.model, "xl");
  assert.equal(readSaved({ settings: { brightness: 900, model: "huge", usb: "yes" } }).settings.brightness, 70);
  assert.equal(readSaved({ settings: { usb: "yes" } }).settings.usb, false);
  assert.deepEqual(readSaved({ slots: ["a", 3, "a", null, "b"] }).slots, ["a", null, null, null, "b"]);
});
