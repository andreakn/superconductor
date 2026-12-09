// The user's to-do list: todo.md, written by agents (AddTodo) and ticked in Superconductor.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Comments } from "../src/main/core/comments.ts";
import { addTodo, readDocs, removeTodo, setTodo } from "../src/main/core/docs.ts";
import { superconductorHandlers } from "../src/main/core/mcp.ts";
import { Store } from "../src/main/core/store.ts";
import { findTodo, formatTodo, parseTodos } from "../src/shared/todos.ts";
import type { Feature } from "../src/shared/types.ts";

const dir = mkdtempSync(join(tmpdir(), "superconductor-todo-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("todo.md: items with a repo, who asked, and indented markdown details (code blocks too)", () => {
  const md = [
    "# To do",
    "",
    "- [ ] [orders] Run the orders migration on test <!-- from: orders -->",
    "  The new column must exist before the deploy.",
    "",
    "  ```sh",
    "  npm run migrate -- --env test",
    "  ```",
    "- [x] Set the PAYMENT_KEY secret <!-- from: feature -->",
    "- [ ] Ask ops for access",
    "Not an item.",
  ].join("\n");
  assert.deepEqual(parseTodos(md), [
    { line: 2, done: false, title: "Run the orders migration on test", repo: "orders", from: "orders", details: "The new column must exist before the deploy.\n\n```sh\nnpm run migrate -- --env test\n```" },
    { line: 8, done: true, title: "Set the PAYMENT_KEY secret", from: "feature" },
    { line: 9, done: false, title: "Ask ops for access" },
  ]);
  const one = { title: "Grant  the\nrole", details: "Run:\n```\naz role assign\n```", repo: "api", from: "api" };
  assert.deepEqual(parseTodos(formatTodo(one))[0], { line: 0, done: false, title: "Grant the role", repo: "api", from: "api", details: one.details }, "written and read back the same");
});

test("adding and ticking keeps the file readable, and the docs count what is open", () => {
  const a = addTodo(dir, { title: "Run the migration on test", details: "```sh\nnpm run migrate\n```", repo: "orders", from: "orders" });
  addTodo(dir, { title: "Set the secret", from: "feature" });
  assert.match(readFileSync(join(dir, "todo.md"), "utf8"), /^# To do\n\nSteps for you to do by hand\. Tick them in Superconductor when done\.\n\n- \[ \] \[orders\] Run the migration/);
  assert.equal(readDocs(dir, []).todos.length, 2);
  const t = setTodo(dir, a.line, true);
  assert.equal(t.done, true);
  assert.deepEqual(readDocs(dir, []).todos.map((x) => x.done), [true, false]);
  assert.throws(() => setTodo(dir, 0, true), /not a to-do/);
  assert.throws(() => addTodo(dir, { title: "  " }), /needs a title/);
});

test("AddTodo: from the repo chat it is about that repo; unknown repos are refused", () => {
  const folder = mkdtempSync(join(dir, "f-"));
  const feature = { id: "f", name: "oslo", folder, createdAt: "", archived: false, port: 41000, repos: [{ name: "orders", source: folder, path: folder, branch: "b", baseRef: "main", setup: "none" }] } as Feature;
  const chat = { id: "c", featureId: "f", repo: "orders", title: "orders", model: "default", effort: "high", mode: "default", createdAt: "" } as never;
  const h = superconductorHandlers(() => feature, new Comments(new Store(join(folder, "s.json"))), undefined, { chat: () => chat });
  assert.match(h.addTodo({ title: "Run the migration on test", details: "```sh\nnpm run migrate\n```" }), /Added to the user's to-do list \(1 open\): Run the migration on test/);
  assert.deepEqual(readDocs(folder, []).todos[0], { line: 4, done: false, title: "Run the migration on test", repo: "orders", from: "orders", details: "```sh\nnpm run migrate\n```" });
  assert.match(h.addTodo({ title: "x", repo: "nope" }), /No repo "nope"/);
});

const three = [
  "# To do",
  "",
  "- [ ] [orders] Run the orders migration on test <!-- from: orders -->",
  "  Before the deploy.",
  "- [ ] Set the PAYMENT_KEY secret on test <!-- from: feature -->",
  "  In the vault:",
  "",
  "  ```sh",
  "  az keyvault secret set --name PAYMENT_KEY",
  "  ```",
  "",
  "- [x] Ask ops for access to prod",
  "",
].join("\n");

test("removeTodo: only that item and its details go; the others stay byte for byte", () => {
  const folder = mkdtempSync(join(dir, "rm-"));
  writeFileSync(join(folder, "todo.md"), three);
  const before = parseTodos(three);
  const gone = removeTodo(folder, 4);
  assert.equal(gone.title, "Set the PAYMENT_KEY secret on test");
  const now = readFileSync(join(folder, "todo.md"), "utf8");
  assert.equal(now, ["# To do", "", "- [ ] [orders] Run the orders migration on test <!-- from: orders -->", "  Before the deploy.", "", "- [x] Ask ops for access to prod", ""].join("\n"));
  assert.deepEqual(parseTodos(now), [before[0], { ...before[2], line: 5 }]);
  assert.throws(() => removeTodo(folder, 0), /not a to-do/);
  assert.throws(() => removeTodo(folder, 3), /not a to-do/);
});

test("findTodo: exact title first, else a unique part; otherwise the candidates", () => {
  const todos = parseTodos(three);
  assert.equal((findTodo(todos, "  run THE orders   migration on test ") as { line: number }).line, 2);
  assert.equal((findTodo(todos, "[orders] Run the orders migration on test") as { line: number }).line, 2);
  assert.equal((findTodo(todos, "payment_key") as { line: number }).line, 4);
  assert.match((findTodo(todos, "on test") as { error: string }).error, /matches 2 to-dos: "\[orders\] Run the orders migration on test", "Set the PAYMENT_KEY secret on test"/);
  assert.ok("error" in findTodo(todos, "ops", { openOnly: true }), "a done one is not open");
  assert.equal((findTodo(todos, "ops") as { line: number }).line, 11);
});

test("CompleteTodo and RemoveTodo: change one to-do, log who and why; ambiguous or unknown change nothing", () => {
  const folder = mkdtempSync(join(dir, "h-"));
  const file = join(folder, "todo.md");
  writeFileSync(file, three);
  const feature = { id: "f", name: "oslo", folder, createdAt: "", archived: false, port: 41000, repos: [{ name: "orders", source: folder, path: folder, branch: "b", baseRef: "main", setup: "none" }] } as Feature;
  const chat = { id: "c", featureId: "f", repo: "orders", title: "orders", model: "default", effort: "high", mode: "default", createdAt: "" } as never;
  const h = superconductorHandlers(() => feature, new Comments(new Store(join(folder, "s.json"))), undefined, { chat: () => chat });
  const log = () => readFileSync(join(folder, "log.md"), "utf8");

  for (const [todo, re] of [["on test", /matches 2 open to-dos: "\[orders\] Run the orders migration on test", "Set the PAYMENT_KEY secret on test"/], ["deploy to prod", /No open to-do matches "deploy to prod".*"\[orders\] Run the orders migration on test"/], ["Ask ops for access to prod", /No open to-do matches/]] as const) {
    assert.match(h.completeTodo({ todo, reason: "x" }), re);
    assert.equal(readFileSync(file, "utf8"), three, "unchanged");
  }
  assert.match(h.removeTodo({ todo: "nothing like it", reason: "x" }), /No to-do matches .*"Ask ops for access to prod"/);
  assert.match(h.completeTodo({ todo: "payment", reason: " " }), /Say why/);
  assert.equal(readFileSync(file, "utf8"), three, "unchanged");

  assert.match(h.completeTodo({ todo: "Run the orders migration on test", reason: "I ran it; the column is there" }), /Ticked off the user's to-do list \(1 open\): Run the orders migration on test/);
  assert.equal(readFileSync(file, "utf8"), three.replace("- [ ] [orders] Run", "- [x] [orders] Run"));
  assert.match(log(), /· orders\n\nDone \(by agent\): \[orders\] Run the orders migration on test — I ran it; the column is there\n/);

  assert.match(h.completeTodo({ todo: "payment_key", reason: "Set by the deploy pipeline" }), /\(0 open\): Set the PAYMENT_KEY secret on test/);
  assert.match(log(), /Done \(by agent\): Set the PAYMENT_KEY secret on test — Set by the deploy pipeline/);

  assert.match(h.removeTodo({ todo: "access to prod", reason: "We no longer deploy to prod from here" }), /Removed from the user's to-do list \(0 open\): Ask ops for access to prod/);
  assert.deepEqual(readDocs(folder, []).todos.map((t) => t.title), ["Run the orders migration on test", "Set the PAYMENT_KEY secret on test"]);
  assert.match(log(), /· orders\n\nRemoved \(outdated\): Ask ops for access to prod — We no longer deploy to prod from here\n/);
});
