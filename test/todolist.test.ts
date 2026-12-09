// The personal Todo list: the tree helpers and how it is kept on disk.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { TodoListStore } from "../src/main/core/todolist.ts";
import {
  addNode,
  checkedInOn,
  countOpen,
  EMPTY_TODOLIST,
  findNode,
  folderChoices,
  isDay,
  localDay,
  markBecame,
  moveNode,
  normalize,
  parentOf,
  removeNode,
  renameNode,
  toggleCheckIn,
  toggleCollapsed,
  toggleDone,
  visibleTodos,
  todoLog,
  type TodoList,
} from "../src/shared/todolist.ts";

const T = "2026-01-01T00:00:00.000Z";
const build = (): TodoList => {
  let l: TodoList = EMPTY_TODOLIST;
  l = addNode(l, null, "folder", "Work", "work", T);
  l = addNode(l, "work", "folder", "Deep", "deep", T);
  l = addNode(l, "deep", "item", "Nested", "nested", T);
  l = addNode(l, "work", "item", "Write report", "report", T);
  l = addNode(l, null, "item", "Buy milk", "milk", T);
  return l;
};
const D1 = "2026-11-19";
const D2 = "2026-11-20";
const titles = (l: TodoList, id: string | null) => (id === null ? l.nodes : findNode(l.nodes, id)!.children!).map((n) => n.id);

test("add: at the end of a folder or the top level; blank titles and non-folder parents are refused", () => {
  const l = build();
  assert.deepEqual(titles(l, null), ["work", "milk"]);
  assert.deepEqual(titles(l, "work"), ["deep", "report"]);
  assert.equal(addNode(l, null, "item", "   ", "x", T), l);
  assert.equal(addNode(l, "milk", "item", "x", "x", T), l, "an item holds nothing");
  assert.equal(addNode(l, "gone", "item", "x", "x", T), l);
  assert.deepEqual(findNode(l.nodes, "milk"), { id: "milk", kind: "item", title: "Buy milk", createdAt: T, done: false });
});

test("rename and remove", () => {
  const l = build();
  assert.equal(findNode(renameNode(l, "report", "  Write the report ").nodes, "report")?.title, "Write the report");
  assert.equal(renameNode(l, "report", " "), l);
  const r = removeNode(l, "work");
  assert.deepEqual(titles(r, null), ["milk"]);
  assert.equal(findNode(r.nodes, "nested"), undefined, "a folder takes its contents with it");
  assert.equal(findNode(l.nodes, "nested")?.title, "Nested", "the input is untouched");
});

test("toggle: check, uncheck, and unchecking forgets what the item became", () => {
  let l = toggleDone(build(), "milk", D1);
  assert.equal(findNode(l.nodes, "milk")?.done, true);
  assert.equal(findNode(l.nodes, "milk")?.doneOn, D1, "done on the given day");
  l = markBecame(l, "report", "wish", D1, "https://example.com/1");
  assert.deepEqual(
    { d: findNode(l.nodes, "report")?.done, k: findNode(l.nodes, "report")?.becameKind, r: findNode(l.nodes, "report")?.becameRef, o: findNode(l.nodes, "report")?.doneOn },
    { d: true, k: "wish", r: "https://example.com/1", o: D1 },
  );
  // Became on a later day while done already: keeps the day it was done.
  assert.equal(findNode(markBecame(l, "milk", "chat", D2, "c1").nodes, "milk")?.doneOn, D1);
  l = toggleDone(l, "report", D2);
  assert.equal(findNode(l.nodes, "report")?.done, false);
  assert.equal(findNode(l.nodes, "report")?.becameKind, undefined);
  assert.equal("doneOn" in findNode(l.nodes, "report")!, false, "unchecking clears the day");
  assert.equal(findNode(toggleDone(l, "work", D1).nodes, "work")?.done, undefined, "folders have no check");
  assert.equal(findNode(toggleCollapsed(l, "work").nodes, "work")?.collapsed, true);
});

test("move: between folders, to an index, to the top level", () => {
  const l = build();
  assert.deepEqual(titles(moveNode(l, "milk", "work", 0), "work"), ["milk", "deep", "report"]);
  assert.deepEqual(titles(moveNode(l, "nested", null, 0), null), ["nested", "work", "milk"]);
  assert.deepEqual(titles(moveNode(l, "milk", "deep"), "deep"), ["nested", "milk"]);
  assert.deepEqual(titles(moveNode(l, "report", "work", 0), "work"), ["report", "deep"], "within the same folder");
  assert.equal(parentOf(l.nodes, "nested"), "deep");
  assert.equal(parentOf(l.nodes, "milk"), null);
  assert.equal(parentOf(l.nodes, "gone"), undefined);
});

test("move: a folder cannot go into itself or a descendant, nor an item hold anything", () => {
  const l = build();
  assert.equal(moveNode(l, "work", "work"), l);
  assert.equal(moveNode(l, "work", "deep"), l);
  assert.equal(moveNode(l, "milk", "report"), l, "report is an item");
  assert.equal(moveNode(l, "milk", "gone"), l);
  assert.equal(moveNode(l, "gone", null), l);
  assert.deepEqual(titles(moveNode(l, "deep", null), null), ["work", "milk", "deep"], "up a level is fine");
});

test("countOpen counts open items anywhere; folderChoices", () => {
  let l = build();
  assert.equal(countOpen(l.nodes), 3);
  l = toggleDone(toggleDone(l, "nested", D2), "milk", D2);
  assert.equal(countOpen(l.nodes), 1);
  assert.deepEqual(folderChoices(l.nodes), [{ id: "work", title: "Work", depth: 0 }, { id: "deep", title: "Deep", depth: 1 }]);
});

test("visibleTodos: a done item shows on its day only; open items and folders always", () => {
  let l = build();
  l = toggleDone(l, "milk", D2); // done today
  l = toggleDone(l, "nested", D1); // done yesterday
  const legacy: TodoList = { nodes: [{ id: "old", kind: "item", title: "Old", createdAt: T, done: true }, ...l.nodes] };
  const shown = visibleTodos(legacy.nodes, D2);
  assert.deepEqual(shown.map((n) => n.id), ["work", "milk"], "a legacy done item (no day) is hidden");
  assert.deepEqual(titles({ nodes: shown }, "work"), ["deep", "report"], "the open item stays");
  assert.deepEqual(titles({ nodes: shown }, "deep"), [], "yesterday's done item is hidden; its folder stays, emptied");
  assert.deepEqual(visibleTodos(legacy.nodes, "2026-11-21").map((n) => n.id), ["work"], "tomorrow, today's done item is gone too");
  const again = toggleDone(toggleDone(l, "nested", D2), "nested", D2); // unchecked, then checked again today
  assert.equal(findNode(again.nodes, "nested")?.doneOn, D2, "checked again: done on the new day");
  assert.deepEqual(titles({ nodes: visibleTodos(toggleDone(l, "nested", D2).nodes, "2026-11-21") }, "deep"), ["nested"], "unchecking brings it back");
});

test("normalize keeps doneOn only on done items with a real day; an old file with hideDone still loads", () => {
  const l = normalize(
    {
      hideDone: true,
      nodes: [
        { id: "a", kind: "item", title: "A", done: true, doneOn: D1 },
        { id: "b", kind: "item", title: "B", done: false, doneOn: D1 },
        { id: "c", kind: "item", title: "C", done: true, doneOn: "2026-02-30" },
        { id: "d", kind: "item", title: "D", done: true, doneOn: 5 },
      ],
    },
    T,
  );
  assert.deepEqual(l, { nodes: [
    { id: "a", kind: "item", title: "A", createdAt: T, done: true, doneOn: D1 },
    { id: "b", kind: "item", title: "B", createdAt: T, done: false },
    { id: "c", kind: "item", title: "C", createdAt: T, done: true },
    { id: "d", kind: "item", title: "D", createdAt: T, done: true },
  ] });
  assert.equal("hideDone" in l, false);
});

test("normalize drops malformed nodes and repeated ids, and keeps the rest", () => {
  const raw = {
    nodes: [
      { id: "a", kind: "folder", title: " A ", collapsed: true, children: [{ id: "b", kind: "item", title: "B", done: true, becameKind: "chat", becameRef: "f1" }, { id: "a", kind: "item", title: "dup" }, 7, null, { id: "c", kind: "item", title: "" }] },
      { id: "x", kind: "bogus", title: "X" },
      { kind: "item", title: "no id" },
      { id: "i", kind: "item", title: "I", done: false, becameKind: "wish", children: [{ id: "k", kind: "item", title: "K" }] },
      { id: "n", kind: "item", title: "N", done: true, becameKind: "nonsense" },
    ],
  };
  const l = normalize(raw, T);
  assert.deepEqual(l.nodes.map((n) => n.id), ["a", "i", "n"]);
  assert.deepEqual(findNode(l.nodes, "a"), { id: "a", kind: "folder", title: "A", createdAt: T, collapsed: true, children: [{ id: "b", kind: "item", title: "B", createdAt: T, done: true, becameKind: "chat", becameRef: "f1" }] });
  assert.deepEqual(findNode(l.nodes, "i"), { id: "i", kind: "item", title: "I", createdAt: T, done: false }, "an item has no children, and became only means something when done");
  assert.deepEqual(findNode(l.nodes, "n"), { id: "n", kind: "item", title: "N", createdAt: T, done: true });
  for (const junk of [null, undefined, 5, "x", [], { nodes: "no" }]) assert.deepEqual(normalize(junk, T), { nodes: [] });
});

test("saved on disk and read back; a missing or corrupt file is an empty list", () => {
  const dir = mkdtempSync(join(tmpdir(), "todolist-"));
  try {
    const file = join(dir, "sub", "todolist.json");
    const store = new TodoListStore(file);
    assert.deepEqual(store.load(), { nodes: [] }, "missing");
    store.update(() => build());
    assert.ok(!existsSync(`${file}.tmp`), "the temp file was moved over");
    const again = new TodoListStore(file).load();
    assert.deepEqual(again, build());
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), again);
    store.update((l) => toggleDone(l, "milk", D2));
    assert.equal(findNode(new TodoListStore(file).get().nodes, "milk")?.done, true);
    assert.equal(findNode(new TodoListStore(file).get().nodes, "milk")?.doneOn, D2, "doneOn round-trips");
    // The window's list is normalized on the way in.
    store.update(() => ({ nodes: [{ id: "q", kind: "item", title: "ok" }, { id: "q", kind: "item", title: "dup" }] }) as unknown as TodoList);
    assert.deepEqual(new TodoListStore(file).get().nodes.map((n) => n.title), ["ok"]);
    writeFileSync(file, "{ not json");
    assert.deepEqual(new TodoListStore(file).load(), { nodes: [] }, "corrupt");
    assert.deepEqual(new TodoListStore(file).get(), { nodes: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("check in: adds the day once, sorted; again the same day takes it back; folders have none", () => {
  let l = build();
  l = toggleCheckIn(l, "milk", "2026-11-20");
  l = toggleCheckIn(l, "milk", "2026-11-18");
  assert.deepEqual(findNode(l.nodes, "milk")?.checkIns, ["2026-11-18", "2026-11-20"]);
  assert.ok(checkedInOn(findNode(l.nodes, "milk")!, "2026-11-20"));
  l = toggleCheckIn(l, "milk", "2026-11-20");
  assert.deepEqual(findNode(l.nodes, "milk")?.checkIns, ["2026-11-18"], "the second click the same day undoes it");
  l = toggleCheckIn(l, "milk", "2026-11-18");
  assert.equal("checkIns" in findNode(l.nodes, "milk")!, false, "none left: no field");
  assert.equal(toggleCheckIn(l, "milk", "not a day"), l);
  assert.equal(toggleCheckIn(l, "milk", "2026-02-30"), l, "not a real day");
  l = toggleCheckIn(l, "work", "2026-11-20");
  assert.equal(findNode(l.nodes, "work")?.checkIns, undefined, "a folder cannot be checked in");
  // A done item can still be checked in (you worked on it the day you finished it).
  l = toggleCheckIn(toggleDone(l, "report", D2), "report", "2026-11-20");
  assert.deepEqual(findNode(l.nodes, "report")?.checkIns, ["2026-11-20"]);
  assert.ok(isDay("2024-02-29") && !isDay("2023-02-29") && !isDay("2026-1-01"));
  assert.equal(localDay(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("normalize keeps good check-ins (sorted, once) and drops bad ones; folders never keep them; old files load as they were", () => {
  const l = normalize(
    {
      nodes: [
        { id: "f", kind: "folder", title: "F", checkIns: ["2026-11-20"], children: [{ id: "a", kind: "item", title: "A", checkIns: ["2026-11-20", "junk", 5, "2026-11-19", "2026-11-20", "2026-13-01"] }] },
        { id: "b", kind: "item", title: "B", checkIns: "2026-11-20" },
        { id: "c", kind: "item", title: "C", checkIns: [] },
      ],
    },
    T,
  );
  assert.equal(findNode(l.nodes, "f")?.checkIns, undefined);
  assert.deepEqual(findNode(l.nodes, "a")?.checkIns, ["2026-11-19", "2026-11-20"]);
  assert.equal("checkIns" in findNode(l.nodes, "b")!, false);
  assert.equal("checkIns" in findNode(l.nodes, "c")!, false);
  // A file from before check-ins reads exactly as it did.
  const old = { nodes: [{ id: "m", kind: "item", title: "Milk", createdAt: T, done: false }] };
  assert.deepEqual(normalize(old, T), old);
});

test("todoLog: per day in the range, the items checked in, with their folders", () => {
  let l = build();
  for (const [id, d] of [["nested", "2026-11-18"], ["milk", "2026-11-18"], ["milk", "2026-11-20"], ["report", "2026-11-25"]] as const) l = toggleCheckIn(l, id, d);
  const log = todoLog(l.nodes, "2026-11-18", "2026-11-20");
  assert.deepEqual([...log.keys()].sort(), ["2026-11-18", "2026-11-20"]);
  assert.deepEqual(log.get("2026-11-18"), [
    { id: "nested", title: "Nested", path: ["Work", "Deep"], done: false, checkedIn: true, finished: false },
    { id: "milk", title: "Buy milk", path: [], done: false, checkedIn: true, finished: false },
  ]);
  assert.deepEqual([...todoLog(l.nodes, "2026-11-20", "2026-11-20").keys()], ["2026-11-20"], "one day");
  assert.equal(todoLog(l.nodes, "2026-11-21", "2026-11-24").size, 0, "nothing in the range");
  assert.deepEqual([...todoLog(l.nodes, "2026-11-25", "2026-11-25").keys()], ["2026-11-25"], "the range's end is in it");
});

test("todoLog: a done item shows on its doneOn day, once even when also checked in that day", () => {
  let l = build();
  l = toggleDone(toggleCheckIn(l, "milk", D2), "milk", D2);
  l = toggleDone(l, "report", D1);
  const log = todoLog(l.nodes, D1, D2);
  assert.deepEqual(log.get(D1), [{ id: "report", title: "Write report", path: ["Work"], done: true, checkedIn: false, finished: true }]);
  assert.deepEqual(log.get(D2), [{ id: "milk", title: "Buy milk", path: [], done: true, checkedIn: true, finished: true }], "one entry for check-in and done");
  assert.equal(todoLog(l.nodes, "2026-11-21", "2026-11-22").size, 0);
  const legacy = todoLog([{ id: "o", kind: "item", title: "O", createdAt: T, done: true }], D1, D2);
  assert.equal(legacy.size, 0, "a legacy done item has no day");
});
