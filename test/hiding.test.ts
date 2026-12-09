// Archive/delete hide the item at once and bring it back, with the error, when the background work fails.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hide, retireReport, unhide, withoutHidden } from "../src/renderer/src/hiding.ts";

const items = [{ id: "a" }, { id: "b" }, { id: "c" }];

test("a hidden id is filtered out, the rest keep their order", () => {
  const ids = hide(new Set(), "b");
  assert.deepEqual(withoutHidden(items, ids), [{ id: "a" }, { id: "c" }]);
  assert.deepEqual(withoutHidden(items, new Set()), items);
});
test("hide and unhide return new sets", () => {
  const empty = new Set<string>();
  const one = hide(empty, "a");
  assert.equal(empty.size, 0);
  assert.deepEqual([...unhide(one, "a")], []);
  assert.deepEqual([...one], ["a"]);
  assert.deepEqual(withoutHidden(items, unhide(one, "a")), items);
});
test("ok: archive says where, with closed PRs", () => {
  const r = retireReport("Foo", "archive", { ok: true, value: { archivedTo: "/arch/foo", closedPrs: [3, 4], deletedBranches: [], warnings: [], merged: false } });
  assert.deepEqual(r, { unhide: false, notice: "Archived Foo to /arch/foo · closed PR #3, #4." });
});
test("ok: delete", () => {
  const r = retireReport("Foo", "delete", { ok: true, value: { closedPrs: [], deletedBranches: [], warnings: [], merged: false } });
  assert.deepEqual(r, { unhide: false, notice: "Deleted Foo." });
});
test("ok with warnings: stays gone, warnings shown as the error", () => {
  const r = retireReport("Foo", "delete", { ok: true, value: { closedPrs: [], deletedBranches: [], warnings: ["w1", "w2"], merged: false } });
  assert.deepEqual(r, { unhide: false, error: "Deleted Foo, but:\nw1\nw2" });
});
test("not ok: the item comes back with the error", () => {
  assert.deepEqual(retireReport("Foo", "archive", { ok: false, error: "PR #3 could not be closed" }), {
    unhide: true,
    error: "Could not archive Foo: PR #3 could not be closed",
  });
});
test("a rejected call brings it back too, without Electron's prefix", () => {
  const r = retireReport("Foo", "delete", { thrown: new Error("Error invoking remote method 'retireFeature': Error: boom") });
  assert.deepEqual(r, { unhide: true, error: "Could not delete Foo: boom" });
  assert.deepEqual(retireReport("Foo", "delete", { thrown: "plain" }), { unhide: true, error: "Could not delete Foo: plain" });
});
