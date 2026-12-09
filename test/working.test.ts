// The sidebar tabs' working indicator: how many features (or chats) have an agent working.
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeWorking, workingCount, workingTitle } from "../src/shared/working.ts";

const running = (...ids: string[]) => (id: string) => ids.includes(id);

test("no chats: nothing is working", () => {
  assert.equal(workingCount(["a", "b"], [], running()), 0);
  assert.equal(workingCount([], [], running()), 0);
});

test("a running chat counts its feature", () => {
  const chats = [{ id: "c1", featureId: "a" }, { id: "c2", featureId: "b" }];
  assert.equal(workingCount(["a", "b"], chats, running("c1")), 1);
  assert.equal(workingCount(["a", "b"], chats, running()), 0);
  assert.equal(workingCount(["a", "b"], chats, running("c1", "c2")), 2);
});

test("two running chats in one feature count it once", () => {
  const chats = [{ id: "central", featureId: "a" }, { id: "repo", featureId: "a" }];
  assert.equal(workingCount(["a"], chats, running("central", "repo")), 1);
});

test("a running chat of a feature not in the list does not count", () => {
  const chats = [{ id: "c1", featureId: "archived" }, { id: "c2", featureId: "standalone" }];
  assert.equal(workingCount(["a"], chats, running("c1", "c2")), 0);
});

test("the tooltip says how many and that quitting stops them", () => {
  assert.equal(workingTitle(1, "feature"), "1 feature has an agent working: quitting stops it");
  assert.equal(workingTitle(3, "chat"), "3 chats have an agent working: quitting stops them");
  assert.equal(workingTitle(2, "wish"), "2 wishes have an agent working: quitting stops them");
});

// "⏳ Restarts when idle · N agents working": which chats those are.
const features = [
  { id: "m", name: "autumn-leaves", title: "Add the thing" },
  { id: "w", name: "blue-in-green", title: "A wish", wish: { repo: "r", number: 1, url: "u" } },
  { id: "s", name: "so-what", title: "Quick question", kind: "chat" },
  { id: "k", name: "naima", codaFor: { name: "all-blues", title: "Learnt from" } },
];
const chats = [
  { id: "m-central", featureId: "m" },
  { id: "m-api", featureId: "m", repo: "api" },
  { id: "m-lessons", featureId: "m", repo: "api", lessons: true as const },
  { id: "w-central", featureId: "w" },
  { id: "s-chat", featureId: "s" },
  { id: "k-chat", featureId: "k" },
  { id: "orphan", featureId: "gone" },
];
const state = { features, chats };
const ids = (...xs: string[]) => xs.map((chatId) => ({ chatId }));

test("a music feature's central chat and its repo chat", () => {
  const [central, repo] = describeWorking(ids("m-central", "m-api"), state);
  assert.equal(central.concept, "music");
  assert.equal(central.song, "Autumn Leaves");
  assert.equal(central.title, "Add the thing");
  assert.equal(central.chat, "central");
  assert.equal(central.featureId, "m");
  assert.equal(repo.chat, "api's chat");
  assert.equal(repo.repo, "api");
});

test("a wish, a standalone chat, a Coda run, a lessons chat", () => {
  const byId = Object.fromEntries(describeWorking(ids("w-central", "s-chat", "k-chat", "m-lessons"), state).map((w) => [w.chatId, w]));
  assert.equal(byId["w-central"].concept, "wish");
  assert.equal(byId["s-chat"].concept, "chat");
  assert.equal(byId["s-chat"].title, "Quick question");
  assert.equal(byId["k-chat"].concept, "coda");
  assert.equal(byId["k-chat"].song, "All Blues"); // the feature it learns from
  assert.equal(byId["k-chat"].title, "Learnt from");
  assert.equal(byId["m-lessons"].concept, "music");
  assert.equal(byId["m-lessons"].chat, "api lessons");
  assert.equal(byId["m-lessons"].lessons, true);
});

test("a chat whose feature (or itself) is gone is skipped; queued is kept", () => {
  const list = describeWorking([{ chatId: "orphan" }, { chatId: "nope" }, { chatId: "m-central", queued: true }], state);
  assert.deepEqual(list.map((w) => [w.chatId, w.queued]), [["m-central", true]]);
});

test("sorted by concept (music, wish, chat, coda), then song", () => {
  const more = { features: [...features, { id: "m2", name: "all-of-me" }], chats: [...chats, { id: "m2-central", featureId: "m2" }] };
  const list = describeWorking(ids("k-chat", "s-chat", "w-central", "m-central", "m2-central"), more);
  assert.deepEqual(list.map((w) => w.chatId), ["m2-central", "m-central", "w-central", "s-chat", "k-chat"]);
});
