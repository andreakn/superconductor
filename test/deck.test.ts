import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, mock, test } from "node:test";
import { ARM_MS, ASK_SHOWN_MS, BOUNCE_MS, Decks, HOLD_MS, readSaved } from "../src/main/core/deck.ts";
import { DECK_ICONS } from "../src/shared/deck-icons.ts";
import {
  clearSlot,
  type DeckAsk,
  type DeckDo,
  type DeckFeature,
  type DeckFrame,
  type DeckKey,
  type DeckModelId,
  type DeckProgram,
  type DeckReport,
  type DeckWorld,
  DECK_MODELS,
  deckLabel,
  deckModel,
  hiddenWants,
  HOME,
  LABEL_MAX,
  modelOfUsb,
  moveSlot,
  nextOf,
  overKeys,
  pageGround,
  parkedHere,
  putOnSlot,
  stepOf,
  tidySlots,
  wanting,
} from "../src/shared/deck.ts";
import { addView, removeView, setViewParts } from "../src/shared/deckedit.ts";
import { FADES, freshNow, FULL_MS, readSeen, seeTallies } from "../src/shared/deckfresh.ts";
import type { InfoBlock } from "../src/shared/deckinfo.ts";
import { choose, DECK_ENTRIES, deckEntry, DECK_GROUPS, homeRoom, itemName, optionsOf, wholeOnStrip } from "../src/shared/deckitems.ts";
import { deckNow, ownPages, stripViews, turnPage } from "../src/shared/deckpages.ts";
import { type DeckSetup, fitParts, inUse, item, NOTHING, readSetup, readSetups, resizePart, stripRoom } from "../src/shared/decksetup.ts";
import { changeLook, INSTRUMENTS, readLooks, TINTS, withLooks } from "../src/shared/instruments.ts";
import { PICTURES } from "../src/shared/pictures-data.ts";

const feature = (id: string, o: Partial<DeckFeature> = {}): DeckFeature => ({ id, title: `Title ${id}`, label: id, icon: "rocket", hue: "sky", state: "done", since: 0, repos: [{ name: "shop" }], ...o });
const world = (features: DeckFeature[], report: Partial<DeckReport> | null = { screen: "board" }, o: Partial<DeckWorld> = {}): DeckWorld => ({ features, report: report && { screen: "feature", ...report }, windowShown: true, halls: 1, ...o });
const question: DeckAsk = { chat: "c1", id: "q1", kind: "question", questions: [{ question: "Which one?", options: ["Red", "Blue"], multi: false }] };
const permission: DeckAsk = { chat: "c1", id: "p1", kind: "permission", tool: "Bash", text: "rm -rf build" };
const words = (k: DeckKey): string => (k.face.t === "control" ? k.face.label : k.face.t === "text" ? k.face.text : k.face.t === "feature" ? k.face.label : k.face.t === "repo" ? k.face.name : "");
const programs: DeckProgram[] = [{ repo: "shop", script: "run.sh", label: "run", state: "running" }, { repo: "api", script: "run_orders.sh", label: "orders", state: "stopped" }, { repo: "api", script: "run_stock.sh", label: "stock", state: "failed", code: 2 }];
const named = (keys: DeckKey[], label: string): DeckKey => {
  const k = keys.find((x) => words(x) === label);
  assert.ok(k, `there is a key "${label}" among ${keys.map(words).filter(Boolean).join(", ")}`);
  return k;
};

test("every deck: each key is a feature's or a control's, once, and the way to every page is always there", () => {
  for (const m of DECK_MODELS) {
    const use = inUse(m);
    const all = [...use.rows.flat(), ...Object.keys(use.everywhere).map(Number)].sort((a, b) => a - b);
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
  assert.deepEqual(DECK_MODELS.map((m) => homeRoom(inUse(m))), [4, 6, 8, 10, 24, 22, 24]);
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
  const src = readFileSync(new URL("../src/shared/deckitems.ts", import.meta.url), "utf8");
  const drawn = (name: string) => (name.startsWith("p:") ? name.slice(2) in PICTURES : name in DECK_ICONS);
  for (const e of DECK_ENTRIES) assert.ok(drawn(e.icon), `${e.id}: ${e.icon}`);
  for (const [, name] of src.matchAll(/(?:icon: |control\(|dim\()"([a-z0-9:-]+)"/g)) assert.ok(drawn(name), name);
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

test("one press opens the feature, at the chat that asks, and its own page; its lit key goes home", () => {
  const r = rig(world([feature("a"), feature("b", { state: "needs", wantsChat: "c9", wants: true })]));
  r.tap("b");
  assert.deepEqual(r.done, [{ do: "open", id: "b", chat: "c9" }]);
  // Open at once on the deck, before the window has said so.
  assert.ok(r.last().keys.some((k) => words(k) === "Plan"));
  assert.equal((r.last().keys[0].face as { on?: true }).on, true);
  assert.notEqual(r.last().ground, "#000000", "and its ground says it is not home");
  r.set(world(r.state.w.features, { feature: "b" }));
  r.tap("b");
  assert.equal(r.last().ground, "#000000");
  assert.equal((r.last().keys[1].face as { open?: true }).open, true);
  assert.equal((r.last().keys[1].face as { on?: true }).on, undefined);
  r.tap("b");
  assert.ok(r.last().keys.some((k) => words(k) === "Plan"));
  assert.equal(r.done.length, 1, "nothing more was opened");
});

test("a feature opened from the deck stays the one shown while the window is on its way, not for ever", () => {
  const r = rig(world([feature("a"), feature("b")], { feature: "a" }));
  r.tap("b");
  // Another screen on the way there (its hall is loaded first), then nothing.
  r.set(world(r.state.w.features, null));
  assert.equal((r.last().keys[0].face as { on?: true }).on, true);
  r.pass(4_100);
  r.decks.refresh();
  assert.equal(r.last().ground, "#000000");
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

test("a feature parked stays off the deck; one that ends leaves its place empty", () => {
  const fs = [feature("a"), feature("b")];
  const r = rig(world(fs, { feature: "a" }));
  r.tap("a");
  r.tap("Park");
  assert.deepEqual(r.decks.slots, [null, "b"]);
  assert.equal(r.last().ground, "#000000", "it is home again");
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
  assert.equal(readSaved(null).settings.model, "plus-xl");
  assert.equal(readSaved({ settings: { brightness: 900, model: "huge", usb: "yes" } }).settings.brightness, 70);
  assert.equal(readSaved({ settings: { usb: "yes" } }).settings.usb, false);
  assert.deepEqual(readSaved({ slots: ["a", 3, "a", null, "b"] }).slots, ["a", null, null, null, "b"]);
});

test("a press on Allow counts from when it could be allowed, not from when the question came", () => {
  const f = [feature("a", { state: "needs", ask: permission })];
  const r = rig(world(f, { feature: "a" }));
  r.tap("Answer");
  r.done.length = 0;
  r.pass(ASK_SHOWN_MS);
  const k = r.keyOf("In window");
  r.set(world(f, { feature: "a", chat: "c1" }));
  assert.equal(r.keyOf("Allow"), k, "in the same place");
  r.tap(k);
  assert.equal(r.done.length, 0, "it took the place of another key under the finger");
  r.pass(ASK_SHOWN_MS);
  r.tap(k);
  assert.deepEqual(r.done, [{ do: "allow", chat: "c1", ask: "p1", allow: true }]);
});

// ---- Setups ----

const setup = (o: Partial<DeckSetup> = {}): DeckSetup => ({ id: "s", name: "Mine", model: "plus-xl", ...o });
const plusXl = deckModel("plus-xl");
const open = (o: Partial<DeckFeature> = {}, r: Partial<DeckReport> = {}) => world([feature("a", o)], { feature: "a", ...r });

test("the catalogue: each entry once, in a known group, and does something", () => {
  assert.equal(new Set(DECK_ENTRIES.map((e) => e.id)).size, DECK_ENTRIES.length);
  for (const e of DECK_ENTRIES) {
    assert.ok(DECK_GROUPS.includes(e.group), e.id);
    assert.ok(e.id === "dial" || e.key || e.turn || e.strip, e.id);
    for (const o of e.opts ?? []) if (o.kind === "choice") assert.ok(o.choices?.some((c) => c.value === o.standard), `${e.id}.${o.id}`);
  }
});

test("everything in the catalogue can be on a deck, whatever is known", () => {
  const worlds = [world([], null), world([feature("a")]), open(), open({ chat: true, repos: [] }), open({ ask: question, state: "needs" }), open({ ask: permission, state: "needs", busy: true }), open({ programs })];
  for (const m of DECK_MODELS)
    for (const w of worlds)
      for (const page of ["home", "mine", "answer"]) {
        const list = DECK_ENTRIES.map((e) => item(e.id));
        const size = m.cols * m.rows;
        for (let i = 0; i < list.length; i += size) {
          const keys = Array.from({ length: size }, (_, k) => list[i + k] ?? null);
          const own = setup({ model: m.id, everywhere: {}, pages: { home: { keys }, mine: { name: "Mine", keys }, answer: { keys } }, dials: { always: list.slice(0, m.dials).map((x) => ({ turn: x, press: x })) }, strip: { always: list.filter((x) => deckEntry(x.id)?.strip).map((x) => ({ item: x, wide: 1 })) } });
          const now = deckNow(w, ["a"], { page, at: 0 }, m, own);
          assert.equal(now.keys.length, size);
          assert.equal(now.dials.length, m.dials);
          assert.equal(now.strip.reduce((n, p) => n + p.wide, 0), stripRoom(m));
        }
      }
});

test("the standard names only what is in the catalogue", () => {
  for (const m of DECK_MODELS) {
    const use = inUse(m);
    for (const s of ["always", "changes", "answer"] as const) {
      for (const d of use.dials(s)) {
        if (d.turn) assert.ok(deckEntry(d.turn.id)?.turn, `${m.id} turns ${d.turn.id}`);
        if (d.press) assert.ok(deckEntry(d.press.id)?.key, `${m.id} presses ${d.press.id}`);
      }
      for (const p of use.strip(s)) assert.ok(p.item.id === "dial" || deckEntry(p.item.id)?.strip, p.item.id);
    }
    for (const it of Object.values(use.everywhere)) assert.ok(deckEntry(it.id)?.key, it.id);
  }
});

test("what the user did not change follows the standard", () => {
  const own = setup({ pages: { home: { keys: [item("next"), ...Array(35).fill(null)] } } });
  const now = deckNow(open(), ["a"], HOME, plusXl, own);
  assert.equal(words(now.keys[0]), "Next");
  assert.equal(now.keys[1].face.t, "blank");
  assert.equal(words(now.keys[30]), "Answer", "the keys that are the same everywhere stay");
  assert.deepEqual(now.dials, deckNow(open(), ["a"], HOME, plusXl).dials);
  assert.ok(deckNow(open(), ["a"], { page: "more", at: 0 }, plusXl, own).keys.some((k) => words(k) === "Board"));
});

test("a page made one's own begins as it was", () => {
  const full = open({ repos: [{ name: "shop" }, { name: "api" }], ask: question, state: "needs", run: { running: 1, total: 2 }, programs });
  for (const m of DECK_MODELS)
    for (const page of ["home", "feature", "programs", "answer", "more", "off"]) {
      const own = setup({ model: m.id, pages: ownPages(page, m, undefined, full) });
      const said = (o?: DeckSetup) => {
        const out = new Set<string>();
        const todo = [{ page, at: 0 }];
        for (const v of todo) {
          const now = deckNow(full, ["a"], v, m, o);
          for (const k of now.keys) if (words(k) && !["Home", "More", "More keys"].includes(words(k)) && !(k.face.t === "control" && k.face.dim)) out.add(words(k));
          if (v.at + 1 < now.pages) todo.push({ page: v.page, at: v.at + 1 });
          for (const k of now.keys) if (k.tap?.do === "page" && o?.pages?.[k.tap.page] && !todo.some((t) => t.page === (k.tap as { page: string }).page)) todo.push({ page: k.tap.page, at: 0 });
        }
        return out;
      };
      const [was, is] = [said(), said(own)];
      for (const x of was) assert.ok(is.has(x) || page === "answer", `${m.id} ${page}: ${x} is lost`);
      if (page === "answer") for (const o of ["Red", "Blue"]) assert.ok(is.has(o), `${m.id}: ${o}`);
      assert.deepEqual(readSetup(JSON.parse(JSON.stringify(own))), own, "saved and read it is the same");
    }
});

test("no page is a trap: with no way off it, the last key goes home", () => {
  const own = setup({ everywhere: {}, dials: { always: [] }, pages: { p1: { name: "Bare", keys: Array(36).fill(null) } } });
  const now = deckNow(open(), [], { page: "p1", at: 0 }, plusXl, own);
  assert.deepEqual(now.keys[35].tap, { do: "page", page: "home" });
  assert.equal(deckNow(open(), [], { page: "gone", at: 0 }, plusXl, own).view.page, "home", "a page that was removed");
});

test("keys that fill in order go on over more pages when they are too few", () => {
  const repos = ["a", "b", "c", "d", "e"].map((name) => ({ name }));
  const keys = [item("repo"), item("repo"), item("repo"), ...Array(33).fill(null)];
  const own = setup({ pages: { feature: { keys } } });
  const at = (n: number) => deckNow(open({ repos }), ["a"], { page: "feature", at: n }, plusXl, own);
  assert.deepEqual(at(0).keys.slice(0, 3).map(words), ["a", "b", "More keys"]);
  assert.equal(at(0).pages, 3);
  assert.deepEqual(at(2).keys.slice(0, 2).map(words), ["e", ""]);
});

test("the pages: home's, then the user's own, round again", () => {
  const own = setup({ pages: { p1: { name: "One", keys: Array(36).fill(null) } } });
  const use = inUse(plusXl, own);
  const slots = Array.from({ length: 31 }, (_, i) => `f${i}`);
  const go = (page: string, at: number, by: number) => turnPage({ view: { page, at }, pages: page === "home" ? 2 : 1, shelf: slots }, use, by);
  assert.deepEqual([go("home", 0, 1), go("home", 1, 1), go("p1", 0, 1), go("home", 0, -1)], [{ page: "home", at: 1 }, { page: "p1", at: 0 }, { page: "home", at: 0 }, { page: "p1", at: 0 }]);
});

test("the dials and the strip change with what is done", () => {
  const read = { tab: "changes", reading: { file: "src/shop/cart.ts", at: 2, of: 7, change: 1, changes: 3 } };
  const now = deckNow(open({}, read), ["a"], HOME, plusXl);
  assert.equal(now.situation, "changes");
  assert.deepEqual(now.dials[1].right, { do: "window", command: "deckFile:1" });
  assert.deepEqual(now.strip.map((p) => p.wide), [1, 2, 1, 1, 1]);
  assert.deepEqual(now.strip[1].face, { t: "read", text: "cart.ts", sub: "File 2 / 7 · change 1 / 3 · src/shop", at: 2 / 7 });
  // Turned off by the user: as always.
  const same = deckNow(open({}, read), ["a"], HOME, plusXl, setup({ dials: { changes: null }, strip: { changes: null } }));
  assert.deepEqual(same.dials.map((d) => d.right), deckNow(open(), ["a"], HOME, plusXl).dials.map((d) => d.right));
});

test("a short command can be allowed from the strip alone, a longer one or anything unusual cannot", () => {
  const at = (ask: DeckAsk, own?: DeckSetup) => deckNow(open({ ask, state: "needs" }, {}), ["a"], { page: "answer", at: 0 }, plusXl, own).keys.map(words).includes("Allow");
  const p = (text: string, whole = true): DeckAsk => ({ chat: "c1", id: "p", kind: "permission", tool: "Bash", text, ...(whole ? { whole: true } : {}) });
  assert.equal(at(p("git push origin main")), true);
  assert.equal(at(p("git push origin main", false)), false, "it was given more than the command");
  assert.equal(at(p(`echo ${"word ".repeat(60)}end`)), false, "too long");
  assert.equal(at(p("ls\nrm -rf /")), false);
  assert.equal(at(p("echo hi  there")), false, "not as it was written");
  assert.equal(at(p("echo \u202ehi")), false);
  assert.equal(at(p("git push"), setup({ strip: { answer: null } })), false, "the strip shows something else");
  assert.equal(wholeOnStrip("W".repeat(80), 800), false);
});

test("the dial frames an answer, and its press gives it", () => {
  const f = [feature("a", { state: "needs", ask: question })];
  const r = rig(world(f, { feature: "a", chat: "c1" }), "plus-xl");
  r.tap("Answer");
  r.done.length = 0;
  r.pass(ASK_SHOWN_MS);
  const press = () => (r.decks.input("d", { t: "dialDown", dial: 0 }), r.decks.input("d", { t: "dialUp", dial: 0 }));
  press();
  assert.equal(r.done.length, 0, "nothing is framed yet");
  r.decks.input("d", { t: "dial", dial: 0, by: 1 });
  r.decks.input("d", { t: "dial", dial: 0, by: 1 });
  assert.equal((r.last().keys[r.keyOf("Blue")].face as { cur?: true }).cur, true);
  // Another question took its place: the frame is gone with the old one.
  r.set(world([feature("a", { state: "needs", ask: { ...question, id: "q2" } })], { feature: "a", chat: "c1" }));
  r.pass(ASK_SHOWN_MS);
  press();
  assert.equal(r.done.length, 0);
  r.decks.input("d", { t: "dial", dial: 0, by: -1 });
  press();
  assert.deepEqual(r.done, [{ do: "answer", chat: "c1", ask: "q2", answers: { "Which one?": "Blue" } }]);
});

test("the strip touched: a dial's name presses the dial, something to read opens what it is about", () => {
  const r = rig(world([feature("a", { wants: true, state: "review" })]), "plus-xl");
  r.decks.input("d", { t: "strip", at: 0.05 });
  assert.deepEqual(r.done, [{ do: "open", id: "a" }], "Next");
  r.decks.setSetups({ list: [setup({ strip: { always: [{ item: item("dial"), wide: 1 }, { item: item("feed"), wide: 5 }] } })], use: { "plus-xl": "s" } });
  r.done.length = 0;
  r.decks.input("d", { t: "strip", at: 0.99 });
  assert.deepEqual(r.done, [{ do: "open", id: "a" }]);
});

test("a setup is on the decks at once, and saved; another model keeps its own", () => {
  const r = rig(world([feature("a")]), "xl");
  const keys = [item("screen", { screen: "usage" }), ...Array(31).fill(null)];
  r.decks.setSetups({ list: [setup({ model: "xl", pages: { home: { keys } } })], use: { xl: "s" } });
  assert.equal(words(r.last().keys[0] as DeckKey), "Usage");
  assert.deepEqual(readSaved(JSON.parse(readFileSync(join(dir, "deck.json"), "utf8"))).setups, r.decks.setups);
  r.decks.setSetups({ ...r.decks.setups, use: {} });
  assert.equal(words(r.last().keys[0] as DeckKey), "a");
});

test("a key's own words and sign; a prompt; an address only over https", () => {
  const at = (id: string, opt: Record<string, string>, o: object = {}) => deckNow(open(), ["a"], HOME, plusXl, setup({ pages: { home: { keys: [{ id, opt, ...o }, ...Array(35).fill(null)] } } })).keys[0];
  assert.deepEqual(at("screen", { screen: "board" }, { label: "Overview", icon: "p:rocket" }).face, { t: "control", icon: "p:rocket", label: "Overview" });
  assert.deepEqual(at("prompt", { text: "Run the tests" }).tap, { do: "window", command: "deckPrompt:write:a:Run the tests", show: true });
  assert.equal(at("prompt", { text: "Run the tests", how: "send" }).tap?.do, "arm", "sent on the second press");
  assert.equal(at("prompt", {}).tap, undefined);
  assert.deepEqual(at("link", { url: "https://www.example.com/a" }).tap, { do: "url", url: "https://www.example.com/a" });
  assert.equal(at("link", { url: "file:///etc/passwd" }).tap, undefined);
  assert.equal(itemName(item("screen", { screen: "usage" }), inUse(plusXl)), "A screen: Usage");
  assert.equal(optionsOf(deckEntry("screen")!, item("screen")).screen, "board");
});

test("parts of the strip always fill it", () => {
  const p = (id: string, wide: number) => ({ item: item(id), wide });
  const wide = (l: { wide: number }[]) => l.map((x) => x.wide);
  assert.deepEqual(wide(fitParts([p("ask", 9)], 6)), [6]);
  assert.deepEqual(wide(fitParts([p("ask", 2)], 4)), [2, 1, 1]);
  assert.deepEqual(wide(resizePart([p("dial", 1), p("ask", 4), p("dial", 1)], 1, 2, 6)), [1, 2, 1, 1, 1]);
  assert.deepEqual(wide(resizePart([p("dial", 1), p("dial", 1), p("ask", 3), p("dial", 1)], 1, 3, 6)), [1, 3, 1, 1]);
  assert.deepEqual(wide(resizePart([p("dial", 1), p("dial", 1)], 0, 9, 2)), [2]);
  // On a view of news: empty room is taken first, and what comes free is empty.
  const view = [p("agents", 2), p("quota", 3), p("blank", 3)];
  const ids = (l: { item: { id: string }; wide: number }[]) => l.map((x) => `${x.item.id}${x.wide}`).join(" ");
  assert.equal(ids(resizePart(view, 0, 4, 8, NOTHING)), "agents4 quota3 blank1");
  assert.equal(ids(resizePart(view, 0, 6, 8, NOTHING)), "agents6 quota2");
  assert.equal(ids(resizePart(view, 1, 1, 8, NOTHING)), "agents2 quota1 blank2 blank3");
  assert.equal(ids(resizePart(view, 0, 8, 8, NOTHING)), "agents8");
});

test("a setup from a file or pasted: what is wrong is left out, what is unknown is kept but empty", () => {
  assert.equal(readSetup({ id: "x", model: "huge" }), undefined);
  assert.equal(readSetup("nonsense"), undefined);
  const s = readSetup({ id: "x", model: "mini", name: "", everywhere: { 99: item("next"), 5: item("more"), x: 1 }, pages: { home: { keys: [{ id: "fromTheFuture", opt: { a: 1, b: "c" } }, 7] }, "../evil": { keys: [] }, p: 3 }, dials: { always: [{}], sometimes: [] } });
  assert.deepEqual(s, { id: "x", name: "Setup", model: "mini", everywhere: { 5: { id: "more" } }, pages: { home: { keys: [{ id: "fromTheFuture", opt: { b: "c" } }, null, null, null, null, null] } }, dials: { always: [] } });
  assert.equal(deckNow(open(), [], HOME, deckModel("mini"), s).keys[0].face.t, "blank");
  assert.deepEqual(readSetups({ list: [s, s], use: { mini: "x", xl: "x" } }).use, { mini: "x" });
});

// ---- Orchestras, the parking lot, sideways, and what the strip shows ----

test("the orchestra key goes through them and back to all; its badge counts what waits out of sight", () => {
  const fs = [feature("a", { line: "Shop" }), feature("b", { line: "Home", wants: true, state: "needs" }), feature("c"), feature("d", { line: "Shop", wants: true, state: "review" })];
  const r = rig(world(fs), "plus-xl");
  const key = () => r.last().keys.map((k) => k.face).find((f) => f.t === "control" && f.sub === "orchestra") as { label: string; badge?: string; hot?: string };
  const press = () => r.tap(key().label);
  const shown = () => r.last().keys.flatMap((k) => (k.face.t === "feature" ? [k.face.label] : []));
  assert.deepEqual([key().label, key().badge, shown()], ["All", undefined, ["a", "b", "c", "d"]], "all of them: nothing is hidden");
  press();
  assert.deepEqual([key().label, key().badge, shown()], ["Home", "1", ["b", "c"]], "one of no orchestra is in each");
  press();
  assert.deepEqual([key().label, key().badge, key().hot, shown()], ["Shop", "1", "badge", ["a", "c", "d"]]);
  assert.deepEqual(readSaved(JSON.parse(readFileSync(join(dir, "deck.json"), "utf8"))).orchestra, "Shop", "it is there again after a restart");
  // Moved here, it keeps its place among all.
  r.decks.input("d", { t: "drag", from: 0, to: 8 });
  assert.deepEqual(shown(), ["c", "d", "a"]);
  press();
  assert.deepEqual([key().label, shown()], ["All", ["a", "b", "c", "d"]]);
  press();
  press();
  assert.deepEqual(shown(), ["c", "d", "a"], "each orchestra has its own places");
});

test("the window's dropdown and the deck's key are one choice", () => {
  let told = 0;
  const w = world([feature("a", { line: "Shop" }), feature("b", { line: "Home" }), feature("c")]);
  const decks = new Decks(join(dir, "deck.json"), { world: () => w, run: () => {}, changed: () => told++ });
  // No deck is there: the left pane has its filter all the same.
  decks.setOrchestra("Shop");
  assert.deepEqual([decks.orchestra, told], ["Shop", 1]);
  decks.setOrchestra("Shop");
  assert.equal(told, 1, "the same again is no change");
  const frames: DeckFrame[] = [];
  decks.attach("d", "plus-xl", (f) => frames.push(f));
  const shown = () => frames.at(-1)?.keys.flatMap((k) => (k.face.t === "feature" ? [k.face.label] : []));
  assert.deepEqual(shown(), ["a", "c"]);
  decks.setOrchestra("Home");
  assert.deepEqual(shown(), ["b", "c"], "picked in the window: on the deck at once");
  told = 0;
  const key = frames.at(-1)!.keys.findIndex((k) => k.face.t === "control" && k.face.sub === "orchestra");
  decks.input("d", { t: "down", key });
  decks.input("d", { t: "up", key });
  assert.equal(decks.orchestra, "Shop");
  assert.ok(told > 0, "pressed on the deck: the window is told");
  decks.setOrchestra(undefined);
  assert.deepEqual([shown(), readSaved(JSON.parse(readFileSync(join(dir, "deck.json"), "utf8"))).orchestra], [["a", "b", "c"], undefined]);
});

test("an orchestra that has nothing live left stays until the key is pressed; its next feature is there at once", () => {
  const r = rig(world([feature("a", { line: "Shop" }), feature("b", { line: "Home" })]), "plus-xl");
  r.tap("All");
  r.set(world([feature("a", { line: "Shop" })]));
  assert.equal(r.decks.orchestra, "Home");
  assert.ok(!r.last().keys.some((k) => k.face.t === "feature"));
  r.set(world([feature("a", { line: "Shop" }), feature("n", { line: "Home" })]));
  assert.equal(words(r.last().keys[0] as DeckKey), "n");
  r.set(world([feature("a", { line: "Shop" })]));
  r.tap("Home");
  assert.equal(r.decks.orchestra, "Shop");
  r.tap("Shop");
  assert.deepEqual((r.last().keys[r.keyOf("All")].face as { sub?: string }).sub, "orchestra");
});

test("Next and the counts are the shown orchestra's, without what is parked", () => {
  const fs = [feature("a", { line: "Shop", wants: true, state: "needs" }), feature("b", { line: "Home", wants: true, state: "needs" }), feature("c", { line: "Shop", wants: true, state: "needs" })];
  const w = { orchestras: ["Home", "Shop"], orchestra: "Shop", parked: ["c"] };
  assert.deepEqual(wanting(world(fs, null, w)).map((f) => f.id), ["a"]);
  assert.deepEqual(hiddenWants(world(fs, null, w)).map((f) => f.id), ["b"]);
  assert.deepEqual(parkedHere(world(fs, null, w)).map((f) => f.id), ["c"]);
  assert.deepEqual(parkedHere(world(fs, null, { ...w, orchestra: "Home" })), []);
});

test("the parking lot: its key says how many are there and wait, shows them, and gives them back", () => {
  const fs = [feature("a"), feature("b", { wants: true, state: "needs" })];
  const r = rig(world(fs, { feature: "b" }), "plus-xl");
  const lot = () => r.last().keys[r.keyOf("Parking lot")].face as { sub?: string; badge?: string; hot?: string; dim?: true; on?: true };
  assert.equal(lot().dim, true);
  r.tap("Park");
  assert.deepEqual([lot().sub, lot().badge, lot().hot], ["1 parked", "1", "badge"]);
  assert.ok(!r.last().keys.some((k) => k.face.t === "feature"  && k.face.label === "b"), "hidden from the deck");
  assert.equal(r.last().dials[0].badge, undefined, "and Next does not go there");
  r.tap("Parking lot");
  assert.equal(lot().on, true);
  assert.equal(r.last().ground, pageGround("off"));
  const k = r.keyOf("b");
  r.down(k);
  r.pass(HOLD_MS);
  r.up(k);
  assert.deepEqual(r.decks.slots, ["a", "b"], "held, it has a key again");
  r.tap("Parking lot");
  assert.equal(r.last().ground, "#000000");
});

test("more features than keys: the dial moves them all to the side, its press goes back", () => {
  const fs = Array.from({ length: 31 }, (_, i) => feature(`f${i}`));
  const r = rig(world(fs), "plus-xl");
  // Three whole rows for features.
  const everywhere = Object.fromEntries(Object.entries(inUse(deckModel("plus-xl")).everywhere).filter(([k]) => Number(k) >= 27));
  r.decks.setSetups({ list: [{ id: "s", name: "S", model: "plus-xl", everywhere }], use: { "plus-xl": "s" } });
  const row = (n: number) => r.last().keys.slice(n * 9, n * 9 + 9).map((k) => (k.face.t === "feature" ? k.face.label : ""));
  const f = (...n: number[]) => n.map((i) => (i < 0 ? "" : `f${i}`));
  const turn = (by: number) => r.decks.input("d", { t: "dial", dial: 2, by });
  assert.deepEqual(row(0), f(0, 1, 2, 3, 4, 5, 6, 7, 8));
  assert.equal(r.last().dials[2].sub, "4 →");
  turn(1);
  assert.deepEqual([row(0), row(1), row(2)], [f(1, 2, 3, 4, 5, 6, 7, 8, 27), f(10, 11, 12, 13, 14, 15, 16, 17, -1), f(19, 20, 21, 22, 23, 24, 25, 26, -1)]);
  assert.equal(r.last().dials[2].sub, "← 3  ·  3 →");
  turn(5);
  turn(5);
  assert.deepEqual(row(0), f(4, 5, 6, 7, 8, 27, 28, 29, 30), "no further than the last one");
  // A press on what is seen opens that one; put down, it goes where it is seen.
  r.decks.input("d", { t: "drag", from: 5, to: 9 + 8 });
  assert.equal(row(1)[8], "f27");
  r.decks.input("d", { t: "dialDown", dial: 2 });
  r.decks.input("d", { t: "dialUp", dial: 2 });
  assert.deepEqual(row(0), f(0, 1, 2, 3, 4, 5, 6, 7, 8));
  // Turned to a page that is mostly empty, the first step to the side fills the keys again.
  r.decks.input("d", { t: "dial", dial: 5, by: 1 });
  assert.deepEqual(row(0).slice(0, 4), f(-1, 28, 29, 30));
  turn(-1);
  assert.deepEqual(row(0), f(4, 5, 6, 7, 8, -1, 28, 29, 30));
});

test("sideways where the last row has keys for screens too: every feature can be reached", () => {
  const fs = Array.from({ length: 31 }, (_, i) => feature(`f${i}`));
  const r = rig(world(fs), "plus-xl");
  const seen = new Set<string>();
  const look = () => r.last().keys.forEach((k) => k.face.t === "feature" && seen.add(k.face.label));
  look();
  assert.deepEqual(r.last().keys.slice(22, 27).map(words), ["Planning", "Playbill", "Auditions", "Coda", "Tuning"]);
  assert.equal(r.last().dials[2].sub, "9 →");
  for (let i = 0; i < 20; i++) {
    r.decks.input("d", { t: "dial", dial: 2, by: 1 });
    look();
    assert.deepEqual(r.last().keys.slice(22, 27).map(words), ["Planning", "Playbill", "Auditions", "Coda", "Tuning"]);
  }
  assert.equal(seen.size, 31);
  assert.match(r.last().dials[2].sub ?? "", /^← \d+$/, "nothing more to the right");
});

/** Home with these on its first keys, and nothing on the rest but what is on every page. */
const homeWith = (ids: string): DeckSetup => setup({ everywhere: { 35: { id: "more" } }, pages: { home: { keys: Array.from({ length: 36 }, (_, i) => { const id = ids.split(" ")[i]; return id ? { id } : null; }) } } });
const calls = { state: "needs", wants: true } as const;
const atWork = { state: "working", busy: true } as const;

test("a feature is on one key of a page: as one that wants you, else as one at work, else in its place", () => {
  const w = world([feature("a"), feature("b", { ...calls, busy: true }), feature("c", atWork), feature("d"), feature("e", calls), feature("f", atWork)]);
  const slots = ["a", "b", "c", "d", null, "e", "f"];
  const on = (ids: string, n = 12) => deckNow(w, slots, HOME, plusXl, homeWith(ids)).keys.slice(0, n).map(words);
  // The others close up, the place the user left empty stays.
  assert.deepEqual(on("wants wants wants working working working feature feature feature feature"), ["b", "e", "", "c", "f", "", "a", "d", "", "", "", ""]);
  // What such a key has no room for is on the next kind: nothing that calls is lost.
  assert.deepEqual(on("wants working feature feature feature feature feature feature", 8), ["b", "c", "a", "d", "", "e", "f", ""]);
  assert.deepEqual(on("wants working working working", 4), ["b", "c", "f", ""]);
  assert.deepEqual(on("working working working", 3), ["b", "c", "f"]);
  // Without such keys every feature is in its own place.
  assert.deepEqual(on("feature feature feature feature feature feature feature", 7), ["a", "b", "c", "d", "", "e", "f"]);
  // One without a place of its own, too.
  const loose = deckNow(w, ["a"], HOME, plusXl, homeWith("wants working offdeck offdeck offdeck offdeck")).keys.slice(0, 6).map(words);
  assert.deepEqual(loose, ["b", "c", "d", "e", "f", ""]);
});

test("a feature shown elsewhere keeps its place: moving goes by the places, and it comes back to its own", () => {
  const quiet = [feature("a"), feature("b"), feature("c"), feature("d")];
  const r = rig(world(quiet), "plus-xl");
  r.decks.setSetups({ list: [homeWith("wants feature feature feature feature feature feature")], use: { "plus-xl": "s" } });
  const row = () => r.last().keys.slice(0, 7).map(words);
  assert.deepEqual(row(), ["", "a", "b", "c", "d", "", ""]);
  r.set(world([quiet[0], feature("b", calls), quiet[2], quiet[3]]));
  assert.deepEqual(row(), ["b", "a", "c", "d", "", "", ""]);
  // c is in the third place, d in the fourth, whatever keys they are on now.
  r.decks.input("d", { t: "drag", from: 2, to: 3 });
  assert.deepEqual(r.decks.slots, ["a", "b", "d", "c"]);
  r.down(1);
  r.pass(HOLD_MS);
  r.up(1);
  r.tap(4);
  assert.deepEqual(r.decks.slots, [null, "b", "d", "c", "a"], "the first free place after them all");
  assert.deepEqual(row(), ["b", "", "d", "c", "a", "", ""]);
  r.set(world(quiet));
  assert.deepEqual(row(), ["", "", "b", "d", "c", "a", ""]);
});

test("pages and the way to the side count only what has no other key", () => {
  const fs = Array.from({ length: 6 }, (_, i) => feature(`f${i}`, i < 2 ? calls : {}));
  const slots = fs.map((f) => f.id);
  const own = homeWith("wants wants feature feature feature feature");
  const now = deckNow(world(fs), slots, HOME, plusXl, own);
  assert.deepEqual([now.keys.slice(0, 6).map(words), now.pages, now.dials[2].face.dim], [["f0", "f1", "f2", "f3", "f4", "f5"], 1, true]);
  assert.equal(deckNow(world(slots.map((id) => feature(id))), slots, HOME, plusXl, own).pages, 2);
});

test("with room for all of them the sideways dial does nothing", () => {
  const r = rig(world([feature("a")]), "plus-xl");
  assert.equal(r.last().dials[2].dim, true);
  const n = r.frames.length;
  r.decks.input("d", { t: "dial", dial: 2, by: 3 });
  assert.equal(r.frames.length, n);
});

const news = (id: string, o: Partial<InfoBlock> = {}): InfoBlock => ({ id, script: `${id}.1m.sh`, label: id, value: "1", wide: 2, ...o });

test("a plan's limit on a key: its colour and words say how it ends at this pace", () => {
  const key = (used: number, resets?: number) => {
    const w = world([], null, { usage: () => ({ limits: [{ id: "five_hour", label: "5 hours", used, ...(resets ? { resets } : {}) }] }) });
    const f = deckNow(w, [], HOME, plusXl, homeWith("quota")).keys[0].face;
    return f.t === "info" ? [f.value, f.tone, f.sub?.replace(/(at|out|until) .*/, "$1")] : [];
  };
  const half = Date.now() + 2.5 * 3_600_000;
  assert.deepEqual([key(20, half), key(45, half), key(60, half), key(100, half)], [["20 %", "ok", "→ 40 % at"], ["45 %", "warn", "→ 90 % at"], ["60 %", "bad", "runs out"], ["100 %", "bad", "used up, until"]]);
  assert.deepEqual([key(20), key(80)], [["20 %", undefined, "used"], ["80 %", "warn", "used"]], "without its end: by what is used");
});

test("the touch-screen's key goes through what it can show, and its badge counts what is wrong out of sight", () => {
  const info = [news("a", { wide: 8, url: "https://example.com/a" }), news("b", { wide: 6, tone: "bad" }), news("c", { orchestra: "Shop" })];
  const r = rig(world([feature("a", { busy: true })], { screen: "board" }, { info, usage: () => ({ limits: [{ id: "five_hour", label: "5 hours", used: 92 }] }) }), "plus-xl");
  const key = () => r.last().keys.map((k) => k.face).find((f) => f.t === "control" && f.sub?.startsWith("strip")) as { label: string; sub: string; badge?: string };
  const faces = () => r.last().strip.map((p) => (p.face.t === "info" ? `${p.face.label}=${p.face.value}` : p.face.t));
  assert.deepEqual([key().label, key().sub, key().badge], ["Dials", "strip 1 / 4", "1"]);
  r.tap("Dials");
  assert.deepEqual([key().label, faces().slice(0, 4)], ["Superconductor", ["Agents at work=1", "Waiting for you=0", "Claude, 5 hours=92 %", "Claude, the week=–"]]);
  r.tap("Superconductor");
  assert.deepEqual([key().label, key().badge, faces()], ["Scripts 1", "1", ["a=1", "read"]]);
  r.decks.input("d", { t: "strip", at: 0.1 });
  assert.deepEqual(r.done, [{ do: "url", url: "https://example.com/a" }]);
  r.decks.input("d", { t: "swipe", by: 1 });
  assert.deepEqual([key().label, key().badge, faces()], ["Scripts 2", undefined, ["b=1", "c=1", "read"]]);
  r.decks.input("d", { t: "strip", at: 0.1 });
  assert.deepEqual(r.done.at(-1), { do: "info", script: "b.1m.sh" });
  // The view is kept while its blocks change, and gone when there are too few of them.
  r.set({ ...r.state.w, info: info.slice(0, 1) });
  assert.equal(key().label, "Dials");
  r.set({ ...r.state.w, info });
  assert.equal(key().label, "Scripts 2");
  const k = r.keyOf("Scripts 2");
  r.down(k);
  r.pass(HOLD_MS);
  r.up(k);
  assert.equal(key().label, "Dials", "held, the dials again");
});

test("whatever the strip shows, what is asked is read on it while it is answered", () => {
  const f = [feature("a", { state: "needs", ask: { chat: "c1", id: "p1", kind: "permission", tool: "Bash", text: "git push", whole: true } })];
  const r = rig(world(f, { feature: "a" }), "plus-xl");
  r.tap("Dials");
  assert.equal(r.last().strip[0].face.t, "info");
  r.tap("Answer");
  assert.ok(r.last().strip.some((p) => p.face.t === "read" && p.face.text === "Bash: git push"));
  r.keyOf("Allow");
});

test("a setup's own views: parts of half a dial, kept when saved, blank where nothing is", () => {
  const parts = [{ item: item("script", { block: "a" }), wide: 1 }, { item: item("quota", { which: "seven_day" }), wide: 3 }];
  const own = readSetup(setup({ views: [{ id: "v", name: "Mine", parts }, { id: "s", name: "All", auto: true }, { id: "v", name: "Twice", parts: [] }] }));
  assert.deepEqual(own?.views, [{ id: "v", name: "Mine", parts }, { id: "s", name: "All", auto: true }]);
  const w = world([], null, { info: [news("a")] });
  const now = deckNow(w, [], HOME, plusXl, own, "v");
  assert.deepEqual([now.views, now.strip.map((p) => p.wide)], [["dials", "v", "s"], [1, 3, 8]]);
  assert.equal(deckNow(w, [], HOME, plusXl, own, "gone").stripView, "dials");
  assert.deepEqual(deckNow(w, [], HOME, plusXl, setup({ views: [] })).views, ["dials"]);
  assert.equal(readSetup(setup({ model: "xl", views: [] }))?.views, undefined, "a deck without a strip has none");
  // Editing the one that lays itself out fixes it as it is.
  const s = setViewParts(setup(), "scripts", [{ item: item("script", { block: "a" }), wide: 6 }], w);
  assert.deepEqual(s.views?.map((v) => [v.id, v.auto ?? false]), [["app", false], ["scripts", false]]);
  assert.deepEqual(stripViews(inUse(plusXl, s), w)[1].parts.map((p) => p.wide), [6, 6]);
  assert.deepEqual(removeView(addView(s, "n", "New"), "app").views?.map((v) => v.id), ["scripts", "n"]);
});

test("a deck.json of before there were orchestras is read as it was", () => {
  const was = readSaved({ settings: { model: "xl" }, slots: ["a"], off: ["b"] });
  assert.deepEqual([was.slots, was.off, was.orchestra, was.places, was.strips], [["a"], ["b"], undefined, [], {}]);
  assert.deepEqual(readSaved({ places: [["Shop", ["a", 3]], "x", [1, []]], strips: { xl: "app", huge: "x", mini: 4 }, orchestra: "" }).places, [["Shop", ["a", null]]]);
  assert.deepEqual(readSaved({ strips: { xl: "app", huge: "x", mini: 4 } }).strips, { xl: "app" });
});

// ---- The way back, programs, and how orchestras look ----

test("the first dial goes into the most urgent feature, and back to where the deck was", () => {
  const fs = Array.from({ length: 31 }, (_, i) => feature(`f${i}`, i === 2 ? { wants: true, state: "needs" } : {}));
  const r = rig(world(fs), "plus-xl");
  const first = () => r.last().keys.slice(0, 9).map(words);
  const press = () => {
    r.decks.input("d", { t: "dialDown", dial: 0 });
    r.decks.input("d", { t: "dialUp", dial: 0 });
  };
  r.decks.input("d", { t: "dial", dial: 2, by: 1 });
  const was = first();
  assert.equal(was[0], "f1", "moved to the side");
  press();
  assert.deepEqual(r.done, [{ do: "open", id: "f2" }]);
  assert.equal(r.last().ground, pageGround("feature"));
  r.set(world(fs, { feature: "f2" }));
  assert.equal(r.last().dials[0].sub, "press: back");
  assert.equal(r.last().dials[0].badge, "1", "it still says who waits");
  // On to the next one from here: the way back is the same.
  r.decks.input("d", { t: "dial", dial: 0, by: 1 });
  r.set(world(fs, { feature: "f3" }));
  assert.equal(r.last().ground, pageGround("feature"));
  press();
  assert.deepEqual(first(), was, "as it was, also to the side");
  assert.equal(r.done.length, 2, "going back opens nothing");
  // The lit key goes the same way.
  r.tap("f3");
  r.tap("f3");
  assert.deepEqual(first(), was);
});

test("a feature opened from the parking lot leads back there; answered, the deck is where it was before", () => {
  const fs = [feature("a"), feature("b", { ask: question, state: "needs", wants: true })];
  const r = rig(world(fs, { feature: "b" }), "plus-xl");
  r.tap("Park");
  r.tap("Parking lot");
  r.tap("b");
  assert.equal(r.last().ground, pageGround("feature"));
  r.tap("Answer");
  r.pass(ASK_SHOWN_MS);
  r.tap("Red");
  assert.equal(r.last().ground, pageGround("off"));
});

test("Run tab leads a step further in: a key per program, to start and stop it", () => {
  const w = world([feature("a", { run: { running: 1, total: 3 }, programs }), feature("b")], { feature: "a" });
  const r = rig(w, "plus-xl");
  r.tap("a");
  r.tap("Run tab");
  assert.deepEqual(r.done, [{ do: "window", command: "deckTab:run", show: true }], "the window shows them too");
  assert.equal(r.last().ground, pageGround("programs"));
  const face = (l: string) => r.last().keys[r.keyOf(l)].face as { sub?: string; on?: true; badge?: string };
  assert.deepEqual(["shop", "orders", "stock"].map((l) => [face(l).sub, face(l).on, face(l).badge]), [["running", true, undefined], ["api", undefined, undefined], ["ended (2)", undefined, "!"]]);
  r.done.length = 0;
  for (const l of ["shop", "orders", "stock"]) r.tap(l);
  assert.deepEqual(r.done, [
    { do: "program", id: "a", repo: "shop", script: "run.sh", on: false },
    { do: "program", id: "a", repo: "api", script: "run_orders.sh", on: true },
    { do: "program", id: "a", repo: "api", script: "run_stock.sh", on: true },
  ]);
  r.set(world([feature("a", { programs: [{ ...programs[0], state: "stopping" }] })], { feature: "a" }));
  assert.equal(face("shop").sub, "stopping…");
  r.done.length = 0;
  r.tap("shop");
  assert.deepEqual(r.done, [], "told already");
  const back = () => {
    r.decks.input("d", { t: "dialDown", dial: 0 });
    r.decks.input("d", { t: "dialUp", dial: 0 });
  };
  back();
  assert.equal(r.last().ground, pageGround("feature"), "a step out");
  back();
  assert.equal(r.last().ground, pageGround("home"));
  // Another feature with nothing to run: its own page.
  assert.equal(deckNow(world([feature("b")], { feature: "b" }), ["b"], { page: "programs", at: 0 }, plusXl).view.page, "feature");
});

test("small decks page through a feature's programs", () => {
  const many = Array.from({ length: 12 }, (_, i): DeckProgram => ({ repo: "api", script: `run_${i}.sh`, label: `p${i}`, state: "stopped" }));
  for (const m of DECK_MODELS) {
    const w = world([feature("a", { programs: many })], { feature: "a" });
    const seen = new Set<string>();
    let pages = 1;
    for (let at = 0; at < pages; at++) {
      const now = deckNow(w, ["a"], { page: "programs", at }, m);
      pages = now.pages;
      for (const k of now.keys) if (k.tap?.do === "program") seen.add(k.tap.script);
    }
    assert.equal(seen.size, 12, m.id);
  }
});

test("each orchestra has its own instrument and tint, and keeps them", () => {
  const fs = [feature("a", { line: "Shop" }), feature("b", { line: "Home" })];
  const r = rig(world(fs, { feature: "a" }), "plus-xl");
  const key = () => r.last().keys.map((k) => k.face).find((f) => f.t === "control" && f.sub === "orchestra") as { label: string; icon: string; tint?: string };
  assert.deepEqual([key().icon, key().tint, r.last().ground], ["clef-treble", undefined, "#000000"], "all of them: none in particular");
  r.tap("All");
  const home = { ...key(), ground: r.last().ground };
  r.tap("Home");
  const shop = { ...key(), ground: r.last().ground };
  assert.notEqual(home.icon, shop.icon);
  assert.equal(new Set([home.ground, shop.ground, "#000000"]).size, 3);
  r.tap("a");
  assert.notEqual(r.last().ground, pageGround("feature"), "a feature's page too");
  // The same after a restart, and when others come before them.
  const { looks } = readSaved(JSON.parse(readFileSync(join(dir, "deck.json"), "utf8"))).settings;
  assert.deepEqual(withLooks(looks, ["Aaa", "Home", "Shop"]).slice(0, 2), looks);
  r.decks.set({ looks: changeLook(looks, "Shop", { instrument: home.icon.slice(2), tint: "none" }) });
  assert.deepEqual([key().icon, r.last().ground], [home.icon, pageGround("feature")]);
  assert.equal(r.decks.settings.looks.find((l) => l.name === "Home")?.instrument, shop.icon.slice(2), "they changed places");
});

test("instruments: all different while there are enough; what is saved wrongly is left out", () => {
  const names = INSTRUMENTS.map((_, i) => `o${i}`);
  const looks = withLooks([], names);
  assert.equal(new Set(looks.map((l) => l.instrument)).size, INSTRUMENTS.length);
  assert.equal(withLooks(looks, names), looks);
  assert.equal(withLooks(looks, ["more"]).length, names.length + 1);
  assert.deepEqual(readLooks([looks[0], looks[0], { name: "x", instrument: "kazoo", tint: "teal" }, null, 3]), [looks[0]]);
  for (const t of TINTS) for (const page of ["home", "feature", "programs"]) assert.match(pageGround(page, t.color), /^#[0-9a-f]{6}$/);
  assert.equal(pageGround("answer", TINTS[0].color), pageGround("answer"), "a page with a colour of its own keeps it");
});

// ---- Auditions and Tuning, when their count goes up ----

const MIN = 60_000;

test("a count that goes up is news, one first seen or read again after a failure is not", () => {
  const first = seeTallies({}, { auditions: { all: 3 }, tuning: { shop: 5, api: 1 } }, 1000);
  assert.deepEqual(freshNow(first, 1000), {}, "the first look");
  assert.equal(seeTallies(first, { auditions: { all: 3 }, tuning: { shop: 5, api: 1 } }, 2000), first, "the same object when nothing changed");
  // The shop's alerts could not be read, then could again.
  const gone = seeTallies(first, { tuning: { api: 1 } }, 2000);
  assert.deepEqual(freshNow(seeTallies(gone, { tuning: { shop: 5, api: 1 } }, 3000), 3000), {});
  // One repo's goes up while another's goes down.
  const up = seeTallies(first, { tuning: { shop: 3, api: 2 } }, 4000);
  assert.equal(freshNow(up, 4000).tuning?.by, 1);
  assert.equal(freshNow(up, 4000).auditions, undefined);
  // More of it: from the beginning again, and all that is new is counted.
  const more = seeTallies(up, { tuning: { shop: 5 } }, 4000 + 60 * MIN);
  assert.deepEqual([more.tuning?.up?.by, freshNow(more, 4000 + 60 * MIN).tuning?.glow.level], [3, 1]);
  // Fewer: still news, never more of it than there is; none left: over.
  assert.equal(seeTallies(more, { tuning: { shop: 1, api: 0 } }, 4000 + 61 * MIN).tuning?.up?.by, 1);
  assert.equal(seeTallies(more, { tuning: { shop: 0, api: 0 } }, 4000 + 61 * MIN).tuning?.up, undefined);
  assert.deepEqual(readSeen(JSON.parse(JSON.stringify(more))), more);
  assert.deepEqual(readSeen({ auditions: { from: { all: "x" }, up: { at: 1 } }, tuning: 4, board: {} }), { auditions: { from: {} } });
});

test("the colour is whole and blinks for three minutes, and is gone after 15 minutes for auditions, an hour for planning, 4 hours for tuning", () => {
  for (const [s, ms] of [["auditions", 15 * MIN], ["planning", 60 * MIN], ["tuning", 240 * MIN]] as const) {
    const seen = seeTallies(seeTallies({}, { [s]: { a: 1 } }, 0), { [s]: { a: 2 } }, 0);
    const at = (t: number) => freshNow(seen, t)[s]?.glow;
    assert.deepEqual(at(0), { color: FADES[s].color, level: 1, blink: FULL_MS });
    assert.equal(at(FULL_MS - 1)?.level, 1);
    assert.deepEqual(at(FULL_MS), { color: FADES[s].color, level: 1 }, "no more blinking");
    const half = at((ms + FULL_MS) / 2)?.level ?? 0;
    assert.ok(Math.abs(half - 0.5) < 0.05, `${s}: half way ${half}`);
    let was = 1;
    for (let t = 0; t < ms; t += MIN / 2) {
      const l = at(t)?.level ?? 0;
      assert.ok(l > 0 && l <= was, `${s} at ${t}`);
      was = l;
    }
    assert.equal(at(ms), undefined);
  }
});

test("the keys for Auditions and Tuning: their count, news in colour on every page, remembered over a restart", () => {
  const w = (auditions: number, tuning: number, o: Partial<DeckReport> = {}) => world([feature("a")], { feature: "a", counts: { auditions, tuning }, tallies: { auditions: { all: auditions }, tuning: { shop: tuning } }, ...o });
  const r = rig(w(0, 4), "plus-xl");
  const key = (label: string) => named(r.last().keys as DeckKey[], label).face as { badge?: string; sub?: string; on?: true; glow?: { level: number; blink?: number } };
  assert.deepEqual([key("Auditions").badge, key("Tuning").badge, key("Tuning").glow], [undefined, "4", undefined]);
  r.set(w(2, 4));
  assert.deepEqual([key("Auditions").badge, key("Auditions").sub, key("Auditions").glow?.level], ["2", "2 new", 1]);
  assert.equal(key("Tuning").glow, undefined);
  r.tap("a");
  assert.equal(key("Auditions").glow?.level, 1, "on a feature's page too");
  r.tap("Auditions");
  assert.deepEqual(r.done.at(-1), { do: "window", command: "deckScreen:auditions", show: true });
  r.set(w(2, 4, { screen: "auditions" }));
  assert.deepEqual([key("Auditions").on, key("Auditions").glow], [true, undefined], "lit while its screen is shown");
  r.set(w(2, 5));
  r.pass(16 * MIN);
  r.decks.refresh();
  assert.deepEqual([key("Auditions").badge, key("Auditions").glow, key("Auditions").sub], ["2", undefined, undefined]);
  // Another start: what was news still is, for as long as was left; what came meanwhile is news now.
  const again = new Decks(join(dir, "deck.json"), { world: () => w(3, 5), run: () => {} });
  const frames: DeckFrame[] = [];
  again.attach("d", "plus-xl", (f) => frames.push(f));
  r.last().keys = frames.at(-1)?.keys ?? [];
  assert.equal(key("Auditions").glow?.level, 1);
  assert.ok((key("Tuning").glow?.level ?? 0) > 0.9);
  assert.equal(key("Tuning").glow?.blink, undefined);
});

test("what goes up while the screen is locked is news once it is unlocked; a peer's counts never are", () => {
  const w = (n: number, o: Partial<DeckReport> = {}) => world([feature("a")], { screen: "board", counts: { auditions: n }, tallies: { auditions: { all: n } }, ...o });
  const r = rig(w(1), "plus-xl");
  const glow = () => (named(r.last().keys as DeckKey[], "Auditions").face as { glow?: { level: number } }).glow;
  r.decks.lock(true);
  r.set(w(2));
  r.pass(60 * MIN);
  r.decks.lock(false);
  assert.equal(glow()?.level, 1);
  r.pass(16 * MIN);
  r.set(w(9, { peer: true }));
  assert.equal(glow(), undefined);
  r.set(w(2));
  assert.equal(glow(), undefined);
});

test("More leaves out the screens that have a key on every page", () => {
  const at = (m: DeckModelId) => {
    const now = deckNow(world([]), [], { page: "more", at: 0 }, deckModel(m));
    return now.keys.filter((k) => words(k) === "Tuning").length;
  };
  assert.deepEqual([at("plus-xl"), at("xl")], [1, 1]);
});

test("a feature's page keeps its rows where the last one has fewer free keys", () => {
  const now = deckNow(world([feature("a")], { feature: "a" }), ["a"], { page: "feature", at: 0 }, deckModel("plus-xl"));
  const row = (n: number) => now.keys.slice(n * 9, n * 9 + 9).map(words);
  assert.deepEqual(row(0), ["a", "Chat", "Plan", "To do", "Artifacts", "Run tab", "PRs", "Jira", ""]);
  assert.deepEqual(row(1), ["shop", "", "", "", "", "", "Merge", "Terminal", "Stop agent"]);
  assert.deepEqual(row(2), ["Autopilot", "Fight", "Fix CI", "Ask Copilot", "Planning", "Playbill", "Auditions", "Coda", "Tuning"]);
  assert.equal(now.pages, 1);
});

test("Pause all asks once more, then lights up as Resume all, where one press is enough; held down it pauses what was resumed", () => {
  const w = world([feature("a", { busy: true, state: "working" })], {}, { agents: 2 });
  const r = rig(w);
  r.tap("More");
  const key = () => named(r.last().keys as DeckKey[], "Pause all");
  assert.equal((key().face as { sub?: string }).sub, "2 at work");
  const at = r.keyOf("Pause all");
  r.tap(at);
  assert.deepEqual(r.done, []);
  assert.equal(words(r.last().keys[at] as DeckKey), "Pause all? Press again");
  r.pass(400);
  r.tap(at);
  assert.deepEqual(r.done, [{ do: "pause", on: true }]);
  r.set(world([feature("a", { held: true })], {}, { agents: 0, pause: { stopped: 1, going: 1 } }));
  const on = named(r.last().keys as DeckKey[], "Resume all").face as { on?: true; sub?: string };
  assert.deepEqual([on.on, on.sub], [true, "1 paused"]);
  r.pass(1000);
  r.tap("Resume all");
  assert.deepEqual(r.done.at(-1), { do: "pause", on: false });
  r.pass(1000);
  r.down(at);
  r.pass(1000);
  r.up(at);
  assert.deepEqual(r.done.at(-1), { do: "pause", on: true });
});

test("a paused feature keeps its place among those at work, marked, and its page resumes it alone", () => {
  const f = feature("a", { held: true });
  const keys = deckNow(world([f, feature("b")], { feature: "a" }, { pause: { stopped: 1, going: 0 } }), ["a", "b"], { page: "feature", at: 0 }, deckModel("xl")).keys;
  assert.deepEqual(named(keys, "Resume").tap, { do: "resume", id: "a" });
  const own: DeckSetup = { id: "x", name: "Own", model: "xl", pages: { home: { name: "", keys: [item("working"), item("feature"), item("feature")] } } };
  const home = deckNow(world([feature("b"), f], {}), ["b", "a"], HOME, deckModel("xl"), own).keys;
  assert.deepEqual(home.slice(0, 3).map(words), ["a", "b", ""]);
  assert.equal((home[0].face as { held?: true }).held, true);
});
