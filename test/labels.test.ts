// Repo labels (labels.ts) tell their subscribers when they change, so memoised sidebar rows show a rename.
import assert from "node:assert/strict";
import { test } from "node:test";
import { onRepoLabels, repoLabel, setRepoLabels } from "../src/renderer/src/labels.ts";

test("a rename notifies; the same labels again (a config reload) do not", () => {
  let calls = 0;
  const off = onRepoLabels(() => calls++);
  setRepoLabels([{ name: "shop", label: "Shop" }, { name: "web" }]);
  assert.equal(calls, 1);
  assert.equal(repoLabel("shop"), "Shop");
  assert.equal(repoLabel("web"), "web");
  setRepoLabels([{ name: "web" }, { name: "shop", label: " Shop " }]);
  assert.equal(calls, 1, "same labels, other order and spacing: no news");
  setRepoLabels([{ name: "shop", label: "The shop" }, { name: "web" }]);
  assert.equal(calls, 2);
  assert.equal(repoLabel("shop"), "The shop");
  setRepoLabels([{ name: "shop", label: "The shop" }, { name: "web", label: "Web" }]);
  assert.equal(calls, 3, "a label added");
  setRepoLabels([{ name: "shop", label: "" }, { name: "web", label: "Web" }]);
  assert.equal(calls, 4, "a label cleared");
  assert.equal(repoLabel("shop"), "shop");
  off();
  setRepoLabels(undefined);
  assert.equal(calls, 4, "unsubscribed");
});
