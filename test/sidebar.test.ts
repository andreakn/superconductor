// The sidebar's folders: fitting the layout to the features there are, and moving things around.
import assert from "node:assert/strict";
import { test } from "node:test";
import { byStatus, countIn, featureOrder, move, normalize, placeInFolder, sectionsShown, statusOf, sumIn } from "../src/shared/sidebar.ts";
import type { Feature, Sidebar } from "../src/shared/types.ts";

const f = (id: string) => ({ id }) as Feature;
const base: Sidebar = {
  folders: [{ id: "work", name: "Work" }, { id: "abc", name: "ABC" }],
  children: { root: ["d:work", "f:a"], work: ["d:abc", "f:b"], abc: ["f:c", "f:gone"] },
  collapsed: ["abc", "deleted-folder"],
};

test("the saved layout fits the features there are: ended ones drop out, new ones join the top level", () => {
  const sb = normalize(base, [f("a"), f("b"), f("c"), f("new")]);
  assert.deepEqual(sb.children, { root: ["d:work", "f:a", "f:new"], work: ["d:abc", "f:b"], abc: ["f:c"] });
  assert.deepEqual(sb.collapsed, ["abc"]);
  assert.deepEqual(featureOrder(sb, [f("a"), f("b"), f("c"), f("new")]), ["c", "b", "a", "new"], "depth first, in the order shown");
  assert.deepEqual(normalize({ folders: [], children: {}, collapsed: [] }, [f("x"), f("y")]).children, { root: ["f:x", "f:y"] });
});

test("moving: before, after, into a folder, to the end", () => {
  const sb = normalize(base, [f("a"), f("b"), f("c")]);
  assert.deepEqual(move(sb, "f:a", { key: "f:b", where: "before" }).children, { root: ["d:work"], work: ["d:abc", "f:a", "f:b"], abc: ["f:c"] });
  assert.deepEqual(move(sb, "f:c", { key: "d:work", where: "after" }).children.root, ["d:work", "f:c", "f:a"]);
  const into = move(sb, "f:a", { key: "d:abc", where: "inside" });
  assert.deepEqual(into.children.abc, ["f:c", "f:a"]);
  assert.deepEqual(into.collapsed, [], "dropping into a closed folder opens it");
  assert.deepEqual(move(sb, "d:abc", { key: "root", where: "end" }).children, { root: ["d:work", "f:a", "d:abc"], work: ["f:b"], abc: ["f:c"] });
});

test("a folder cannot go inside itself or its own subfolder", () => {
  const sb = normalize(base, [f("a"), f("b"), f("c")]);
  assert.equal(move(sb, "d:work", { key: "d:abc", where: "inside" }), sb);
  assert.equal(move(sb, "d:work", { key: "d:work", where: "inside" }), sb);
  assert.equal(move(sb, "d:work", { key: "f:c", where: "before" }), sb, "f:c lives inside work/abc");
});

test("making music in a folder puts the new feature at the end of that folder, and opens it", () => {
  const sb = placeInFolder(normalize(base, [f("a"), f("b"), f("c"), f("new")]), "new", "abc");
  assert.deepEqual(sb.children, { root: ["d:work", "f:a"], work: ["d:abc", "f:b"], abc: ["f:c", "f:new"] });
  assert.deepEqual(sb.collapsed, []);
  assert.deepEqual(placeInFolder(base, "new", "work").children.work, ["d:abc", "f:b", "f:new"], "not yet in the saved layout: it still lands there");
  assert.equal(placeInFolder(base, "new", "deleted-folder"), base, "a folder deleted meanwhile: left to the top level, as any new feature");
});

const st = (id: string, status?: Feature["status"]) => ({ id, status }) as Feature;

test("each status section shows the one folder tree with only its features, at the same path", () => {
  const features = [st("a"), st("b", "paused"), st("c"), st("d", "paused")];
  const sb = normalize(base, features); // root: work/abc, a; work: abc, b; abc: c
  const withD = move(sb, "f:d", { key: "d:abc", where: "inside" });
  assert.deepEqual(byStatus(withD, features, "active").children, { root: ["d:work", "f:a"], work: ["d:abc"], abc: ["f:c"] });
  assert.deepEqual(byStatus(withD, features, "paused").children, { root: ["d:work"], work: ["d:abc", "f:b"], abc: ["f:d"] });
  assert.deepEqual(byStatus(withD, features, "review").children, { root: [], work: [], abc: [] }, "folders holding only other statuses' features are hidden");
});

test("changing a feature's status moves it to the other section at the same folder path", () => {
  const sb = normalize(base, [st("a"), st("b"), st("c")]);
  const after = [st("a"), st("b"), st("c", "paused")];
  assert.deepEqual(byStatus(sb, after, "paused").children, { root: ["d:work"], work: ["d:abc"], abc: ["f:c"] });
  assert.deepEqual(byStatus(sb, after, "active").children, { root: ["d:work", "f:a"], work: ["f:b"], abc: [] }, "abc, now without an active feature, leaves the active section");
});

test("folders with no features at all show in every section", () => {
  const sb = normalize({ ...base, folders: [...base.folders, { id: "new", name: "New" }], children: { ...base.children, root: ["d:new", ...base.children.root], new: [] } }, [st("a"), st("b"), st("c")]);
  assert.deepEqual(byStatus(sb, [st("a"), st("b"), st("c")], "done").children.root, ["d:new"]);
  assert.deepEqual(byStatus(sb, [st("a"), st("b"), st("c")], "active").children.root, ["d:new", "d:work", "f:a"]);
});

test("sections: Active always, the others only when they hold a feature, in status order", () => {
  assert.deepEqual(sectionsShown([]), ["active"]);
  assert.deepEqual(sectionsShown([st("a", "paused"), st("b", "planning")]), ["planning", "active", "paused"]);
  assert.deepEqual(sectionsShown([st("a", "done"), st("b", "waiting"), st("c", "review")]), ["active", "review", "waiting", "done"]);
  assert.equal(statusOf(st("x")), "active");
});

test("a waiting feature gets its own section, after review", () => {
  const features = [st("a"), st("b", "waiting"), st("c", "review")];
  // b sits in the Work folder of the shared layout, so the waiting section shows that folder holding only b.
  assert.deepEqual(byStatus(normalize(base, features), features, "waiting").children, { root: ["d:work"], work: ["f:b"], abc: [] });
  assert.deepEqual(featureOrder(normalize(base, features), features), ["a", "c", "b"]);
});

test("next/previous feature goes section by section, depth first within each", () => {
  const features = [st("a"), st("b", "planning"), st("c"), st("d", "paused")];
  assert.deepEqual(featureOrder(normalize(base, features), features), ["b", "c", "a", "d"]);
});

test("a status section's open/closed state is kept", () => {
  assert.deepEqual(normalize({ ...base, collapsed: ["abc", "status:paused", "gone"] }, [st("a")]).collapsed, ["abc", "status:paused"]);
});

test("counting what runs inside a folder: through nested subfolders, within one status's section", () => {
  const features = [f("a"), f("b"), { id: "c", status: "paused" } as Feature, f("d")];
  const sb = normalize({ ...base, folders: [...base.folders, { id: "empty", name: "Empty" }], children: { ...base.children, abc: ["f:c", "f:d"], empty: [] } }, features);
  const working = new Set(["b", "c", "d"]);
  const all = (id: string) => working.has(id);
  assert.equal(countIn(sb, "work", all), 3, "b in work, c and d in its subfolder abc");
  assert.equal(countIn(sb, "abc", all), 2);
  assert.equal(countIn(sb, "root", all), 3);
  const active = byStatus(sb, features, "active");
  assert.equal(countIn(active, "work", all), 2, "c is paused: not in the Active section's view");
  assert.equal(countIn(active, "root", all), 2);
  assert.equal(countIn(byStatus(sb, features, "paused"), "root", all), 1);
  assert.equal(countIn(sb, "empty", () => true), 0, "an empty folder");
  assert.equal(countIn(sb, "no-such-folder", () => true), 0);
  assert.equal(sumIn(active, "root", (id) => (id === "d" ? 2 : 1)), 4, "a, b, and d's 2");
});

test("the orchestra filter: a folder with only other orchestras' features is left out, and keeps them", () => {
  const features = [st("a"), st("b"), st("c", "paused")];
  const folders: Sidebar = { folders: [{ id: "x", name: "X" }, { id: "y", name: "Y" }, { id: "new", name: "New" }], children: { root: ["d:x", "d:y", "d:new"], x: ["f:a"], y: ["f:b", "f:c"], new: [] }, collapsed: [] };
  const sb = normalize(folders, features);
  const view = byStatus(sb, features, "active", (x) => x.id === "a");
  assert.deepEqual(view.children, { root: ["d:x", "d:new"], x: ["f:a"], y: [], new: [] }, "one without any features still shows");
  // What is saved from a filtered tree is the whole layout.
  assert.deepEqual(move(sb, "f:a", { key: "d:new", where: "inside" }).children.y, ["f:b", "f:c"]);
});
