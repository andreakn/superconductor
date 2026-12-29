import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleWorld } from "../src/renderer/src/deck/sample.ts";
import { DECK_MODELS, deckModel, HOME } from "../src/shared/deck.ts";
import { addPage, itemAt, removePage, setDial, setEverywhere, setKey, setOwn, setParts, swapKeys } from "../src/shared/deckedit.ts";
import { DECK_ENTRIES } from "../src/shared/deckitems.ts";
import { deckNow, ownPages } from "../src/shared/deckpages.ts";
import { BUILTIN_PAGES, type DeckSetup, hasOwn, inUse, item, readSetup, resizePart, SITUATIONS } from "../src/shared/decksetup.ts";

const w = sampleWorld("home", "always");
const slots = w.features.map((f) => f.id);
const mine = (model: DeckSetup["model"] = "plus-xl"): DeckSetup => ({ id: "s", name: "Mine", model });
const xl = deckModel("plus-xl");
/** What is saved is what was made: main reads each setup before it keeps it. */
const kept = (s: DeckSetup) => assert.deepEqual(readSetup(JSON.parse(JSON.stringify(s))), s);

test("changing a key makes that page the user's own, and nothing else", () => {
  const s = setKey(mine(), "home", 3, item("wish"), w);
  assert.deepEqual(Object.keys(s), ["id", "name", "model", "pages"]);
  assert.deepEqual(Object.keys(s.pages ?? {}), ["home"]);
  assert.equal(itemAt(s, "plus-xl", "home", 3, w)?.id, "wish");
  assert.equal(itemAt(s, "plus-xl", "home", 2, w)?.id, "feature");
  // The features close up around it: the fourth is on the fifth key.
  const face = deckNow(w, slots, HOME, xl, s).keys[4].face;
  assert.equal(face.t === "feature" && face.label, w.features[3].label);
  kept(s);
});

test("a key that is the same everywhere is changed everywhere, and cleared everywhere", () => {
  const last = xl.cols * xl.rows - 1;
  const s = setKey(mine(), "home", last, item("brightness"), w);
  assert.equal(s.pages, undefined);
  for (const p of BUILTIN_PAGES) assert.equal(itemAt(s, "plus-xl", p.id, last, w)?.id, "brightness");
  const gone = setKey(s, "home", last, null, w);
  assert.equal(inUse(xl, gone).everywhere[last], undefined);
  assert.equal(itemAt(gone, "plus-xl", "home", last, w), null);
  kept(gone);
});

test("everywhere on and off keeps what is on the key", () => {
  const on = setEverywhere(setKey(mine(), "home", 0, item("talk"), w), "home", 0, true, w);
  assert.equal(itemAt(on, "plus-xl", "more", 0, w)?.id, "talk");
  const off = setEverywhere(on, "home", 0, false, w);
  assert.equal(itemAt(off, "plus-xl", "home", 0, w)?.id, "talk");
  assert.equal(inUse(xl, off).everywhere[0], undefined);
});

test("two keys change places, also one that is on every page", () => {
  const last = xl.cols * xl.rows - 1;
  const was = itemAt(undefined, "plus-xl", "home", last, w);
  const s = swapKeys(setKey(mine(), "home", 0, item("talk"), w), "home", 0, last, w);
  assert.deepEqual(itemAt(s, "plus-xl", "home", 0, w), was);
  assert.equal(itemAt(s, "plus-xl", "home", last, w)?.id, "talk");
  assert.equal(inUse(xl, s).everywhere[last]?.id, "talk");
});

test("a dial or part changed in a situation is changed there alone", () => {
  const off = setOwn(mine(), "changes", false);
  assert.equal(hasOwn(xl, off, "changes"), false);
  assert.deepEqual(inUse(xl, off).dials("changes"), inUse(xl, off).dials("always"));
  const s = setDial(off, "changes", 1, { turn: item("file") });
  assert.equal(hasOwn(xl, s, "changes"), true);
  assert.equal(inUse(xl, s).dials("always")[1].turn?.id, "brightness");
  assert.equal(inUse(xl, s).dials("changes")[1].turn?.id, "file");
  assert.equal(inUse(xl, s).dials("changes")[0].turn?.id, "features");
  const parts = resizePart([{ item: item("feed"), wide: 1 }, ...inUse(xl, off).strip("always").slice(1)], 0, 3, 6);
  const t = setParts(off, "changes", parts);
  assert.equal(hasOwn(xl, t, "changes"), true);
  assert.deepEqual(inUse(xl, t).strip("changes").map((p) => p.wide), [3, 1, 1, 1]);
  assert.equal(inUse(xl, t).strip("always").length, 6);
  kept(t);
});

test("a page that goes takes the keys to it with it; one of the app's is the standard again", () => {
  let s = addPage(mine(), "p-1", "Release");
  s = setKey(s, "home", 0, item("page", { page: "p-1" }), w);
  s = setEverywhere(s, "home", 0, true, w);
  s = setKey(s, "p-1", 5, item("merge"), w);
  const gone = removePage(s, "p-1");
  assert.equal(itemAt(gone, "plus-xl", "home", 0, w), null);
  assert.equal(gone.pages?.["p-1"], undefined);
  assert.equal(removePage(setKey(mine(), "home", 0, null, w), "home").pages, undefined);
  // The second half of a small deck's page goes with the first.
  const small = setKey(mine("mini"), "more", 0, item("talk"), w);
  assert.ok(Object.keys(small.pages ?? {}).length > 1);
  assert.equal(removePage(small, "more").pages, undefined);
});

test("the preview's world gives every entry something to draw, on every model, page and situation", () => {
  const shows = new Set<string>();
  for (const m of DECK_MODELS)
    for (const p of BUILTIN_PAGES)
      for (const s of SITUATIONS) {
        const world = sampleWorld(p.id, s.id);
        const now = deckNow(world, slots, { ...HOME, page: p.id }, m);
        assert.equal(now.keys.length, m.cols * m.rows);
        assert.equal(now.view.page, p.id);
        if (s.id === "changes" && p.id === "home") assert.equal(now.situation, "changes");
      }
  for (const e of DECK_ENTRIES.filter((e) => e.key)) {
    const world = sampleWorld(e.group === "Answering" ? "answer" : "home", "always");
    const page = e.group === "Answering" ? "answer" : "home";
    const own = setKey(mine(), page, 0, item(e.id), world);
    const face = deckNow(world, slots.slice(0, -1), { ...HOME, page }, xl, own).keys[0].face;
    if (face.t !== "blank") shows.add(e.id);
  }
  // "Turn the page" has nothing to do where there is one page: the configurator draws it dim.
  assert.deepEqual(DECK_ENTRIES.filter((e) => e.key && !shows.has(e.id)).map((e) => e.id), ["turn"]);
});

test("on the large decks a page begins as it was: making it the user's own moves nothing", () => {
  for (const model of ["xl", "plus-xl"] as const)
    for (const p of BUILTIN_PAGES) {
      const world = sampleWorld(p.id, "always");
      const some = world.features.slice(0, -1).map((f) => f.id);
      const view = { ...HOME, page: p.id };
      const m = deckModel(model);
      const faces = (own?: DeckSetup) => deckNow(world, some, view, m, own).keys.map((k) => k.face);
      assert.deepEqual(faces({ ...mine(model), pages: ownPages(p.id, m, undefined, world) }), faces(), `${model} ${p.id}`);
    }
});
