// Back and forward through the window: the place the parts on screen make, and the history of places.
import assert from "node:assert/strict";
import { test } from "node:test";
import { composePlace, createNavigator, type Place, stepView } from "../src/renderer/src/viewHistory.ts";

const tick = () => new Promise((r) => setTimeout(r, 5));

test("a place is only what is on screen: a feature's tabs while it is shown, its chat while its chat tab is", () => {
  assert.equal(composePlace({}), null);
  const view = { feature: "f1", scope: "api", tab: "changes", file: "src/a.ts" };
  assert.deepEqual(composePlace({ app: { screen: "feature", feature: "f1" }, view, chat: { feature: "f1", chat: "c1" } }), {
    screen: "feature",
    feature: "f1",
    scope: "api",
    tab: "changes",
    file: "src/a.ts",
  });
  assert.deepEqual(composePlace({ app: { screen: "feature", feature: "f1" }, view: { feature: "f1", scope: "feature", tab: "chat" }, chat: { feature: "f1", chat: "c1" } }), {
    screen: "feature",
    feature: "f1",
    scope: "feature",
    tab: "chat",
    chat: "c1",
  });
  // The file is the Changes tab's only.
  assert.equal(composePlace({ app: { screen: "feature", feature: "f1" }, view: { ...view, tab: "commits" } })!.file, undefined);
  // Parts left from the feature shown before do not count.
  assert.deepEqual(composePlace({ app: { screen: "feature", feature: "f2" }, view, chat: { feature: "f1", chat: "c1" } }), { screen: "feature", feature: "f2" });
  // A standalone chat has no tabs.
  assert.deepEqual(composePlace({ app: { screen: "feature", feature: "s1" }, chat: { feature: "s1", chat: "c9" } }), { screen: "feature", feature: "s1", chat: "c9" });
  assert.deepEqual(composePlace({ app: { screen: "board", feature: "f1" }, view }), { screen: "board" });
  assert.deepEqual(composePlace({ app: { screen: "archived", detail: "2026/song" } }), { screen: "archived", detail: "2026/song" });
});

test("back and forward across features and screens; going somewhere new drops forward", async () => {
  const nav = createNavigator(0);
  const app = {};
  const restored: Place[] = [];
  nav.restorer((p) => restored.push(p));
  const show = async (screen: string, feature?: string) => {
    nav.tell("app", app, feature ? { screen, feature } : { screen });
    await tick();
  };
  await show("feature", "a");
  assert.equal(nav.snapshot(), "00");
  await show("feature", "b");
  await show("board");
  assert.equal(nav.snapshot(), "10");
  assert.ok(nav.go(-1));
  assert.deepEqual(restored.at(-1), { screen: "feature", feature: "b" });
  // The window shows it; once settled it is still one entry.
  await show("feature", "b");
  assert.equal(nav.history().entries.length, 3);
  assert.equal(nav.snapshot(), "11");
  assert.ok(nav.go(1));
  assert.deepEqual(restored.at(-1), { screen: "board" });
  await show("board");
  nav.go(-1);
  await show("feature", "b");
  nav.go(-1);
  await show("feature", "a");
  assert.equal(nav.snapshot(), "01");
  await show("coda");
  assert.deepEqual(
    nav.history().entries.map((e) => e.feature ?? e.screen),
    ["a", "coda"],
  );
  assert.equal(nav.snapshot(), "10");
});

test("a place not yet settled is recorded before going back, and places since gone are stepped over", async () => {
  const nav = createNavigator(1000);
  const app = {};
  nav.tell("app", app, { screen: "feature", feature: "a" });
  assert.equal(nav.go(-1), false);
  nav.tell("app", app, { screen: "feature", feature: "b" });
  // Back at once, before b settled: back is a, and forward is b.
  assert.ok(nav.go(-1));
  assert.deepEqual(
    nav.history().entries.map((e) => e.feature),
    ["a", "b"],
  );
  assert.equal(nav.history().index, 0);
  nav.setCheck((p) => p.feature !== "b");
  assert.equal(nav.snapshot(), "00");
  assert.equal(stepView(nav.history(), 1, (p) => p.feature !== "b"), null);
  assert.equal(nav.go(1), false);
});

test("only the part that told the chat can take it back (two chat areas, one hidden)", async () => {
  const nav = createNavigator(0);
  const shown = {};
  const hidden = {};
  nav.tell("app", {}, { screen: "feature", feature: "f" });
  nav.tell("chat", shown, { feature: "f", chat: "c1" });
  nav.retract("chat", hidden);
  await tick();
  assert.equal(nav.history().entries.at(-1)!.chat, "c1");
  nav.retract("chat", shown);
  await tick();
  assert.equal(nav.history().entries.at(-1)!.chat, undefined);
});

test("a place that only fills in what was not known yet (the chat, once loaded) takes the entry's place", async () => {
  const nav = createNavigator(0);
  const app = {};
  nav.tell("app", app, { screen: "coda" });
  await tick();
  nav.tell("app", app, { screen: "feature", feature: "f" });
  await tick();
  nav.tell("view", {}, { feature: "f", scope: "feature", tab: "chat" });
  await tick();
  nav.tell("chat", {}, { feature: "f", chat: "c1" });
  await tick();
  assert.deepEqual(
    nav.history().entries.map((e) => e.chat ?? e.screen),
    ["coda", "c1"],
  );
});
