// The left pane's tabs: when the Wishes tab is shown, and which tab a feature is listed in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anyAutoHandled, paneOf } from "../src/shared/panes.ts";
import type { RepoEntry } from "../src/shared/types.ts";

const repo = (r: Partial<RepoEntry>): RepoEntry => ({ name: "app", path: "/code/app", ...r });
const on = { mine: { unsupervised: { enabled: true } } };

test("the Wishes tab shows only when some repo's wishes are worked unsupervised", () => {
  assert.equal(anyAutoHandled([], on), false, "no repos");
  assert.equal(anyAutoHandled([repo({})], on), false, "a repo on no orchestra");
  assert.equal(anyAutoHandled([repo({ line: "mine" })], { mine: { unsupervised: { enabled: false } } }), false, "unsupervised off");
  assert.equal(anyAutoHandled([repo({ line: "mine" })], { mine: {} }), false, "unsupervised never set");
  assert.equal(anyAutoHandled([repo({ line: "gone" })], on), false, "an orchestra that is not there");
  assert.equal(anyAutoHandled([repo({ line: "mine", wishes: { off: true } })], on), false, "the repo's wishes turned off");
  assert.equal(anyAutoHandled([repo({ line: "mine" })], undefined), false, "no orchestras at all");
  assert.equal(anyAutoHandled([repo({ line: "mine" })], on), true);
  assert.equal(anyAutoHandled([repo({ line: "mine", wishes: { off: true } }), repo({ name: "web", line: "mine" })], on), true, "any one repo is enough");
});

test("a feature is listed in Chats, Wishes or Music", () => {
  const wish = { wish: { repo: "app", number: 7, url: "https://github.com/o/app/issues/7" } };
  assert.equal(paneOf({ kind: "chat" }, true), "chats");
  assert.equal(paneOf({ kind: "chat" }, false), "chats");
  assert.equal(paneOf(wish, true), "wishes");
  assert.equal(paneOf(wish, false), "features", "no Wishes tab: wishes stay in Music");
  assert.equal(paneOf({}, true), "features");
  assert.equal(paneOf({}, false), "features");
});

test("Coda runs and their chats are never listed", async () => {
  const { withoutCodaRuns } = await import("../src/shared/panes.ts");
  const s = { features: [{ id: "a" }, { id: "run", codaFor: {} }], chats: [{ featureId: "a" }, { featureId: "run" }] };
  assert.deepEqual(withoutCodaRuns(s), { features: [{ id: "a" }], chats: [{ featureId: "a" }] });
  const plain = { features: [{ id: "a" }], chats: [] };
  assert.equal(withoutCodaRuns(plain), plain, "unchanged state keeps its identity");
});
