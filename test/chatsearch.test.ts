// Find in a chat (Cmd+F): which shown items are searched, the matches in their text, and stepping through them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ChatItem, SHOW_ALL, visibleItems } from "../src/shared/chat.ts";
import { findInText, findMatches, findText, locate, nodeText, searchedKeys, step } from "../src/renderer/src/chatSearch.ts";
import { createElement, Fragment, memo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

test("matching ignores case and keeps the text's own offsets", () => {
  assert.deepEqual(findInText("Deploy the DEPLOY script, deploy!", "deploy"), [
    { start: 0, end: 6 },
    { start: 11, end: 17 },
    { start: 26, end: 32 },
  ]);
  assert.deepEqual(findInText("ÆØÅ æøå", "æøå"), [
    { start: 0, end: 3 },
    { start: 4, end: 7 },
  ]);
});

test("regex characters in the query are plain text", () => {
  assert.deepEqual(findInText("a.b axb (c)", "a.b"), [{ start: 0, end: 3 }]);
  assert.deepEqual(findInText("a.b axb (c)", "(c)"), [{ start: 8, end: 11 }]);
});

test("an empty or blank query matches nothing", () => {
  const sources = [{ id: "a", text: "some text  here" }];
  assert.deepEqual(findMatches(sources, ""), []);
  assert.deepEqual(findMatches(sources, "   "), []);
});

test("several matches in one item come out in order, items in transcript order", () => {
  const sources = [
    { id: "user:1", text: "fix the bug" },
    { id: "text:2", text: "Bug one, bug two" },
    { id: "text:3", text: "nothing" },
  ];
  assert.deepEqual(findMatches(sources, "BUG"), [
    { itemId: "user:1", start: 8, end: 11 },
    { itemId: "text:2", start: 0, end: 3 },
    { itemId: "text:2", start: 9, end: 12 },
  ]);
});

const items: ChatItem[] = [
  { kind: "user", id: "u1", text: "start" },
  { kind: "thinking", id: "th1", text: "hmm" },
  { kind: "tool", id: "t1", name: "Bash", input: { command: "ls" } },
  { kind: "text", id: "x1", text: "a note on the way" },
  { kind: "text", id: "x2", text: "the answer" },
  { kind: "permission", id: "p1", tool: "Bash", input: {} },
  { kind: "result", id: "r1", ok: true, durationMs: 1, turns: 1 },
  { kind: "error", id: "e1", text: "boom" },
];

test("tool, thinking and collapsed steps are skipped unless shown", () => {
  const quiet = { notes: false, thinking: false, tools: false };
  assert.deepEqual(searchedKeys(visibleItems(items, false, quiet)), ["user:u1", "text:x2", "error:e1"]);
  assert.deepEqual(searchedKeys(visibleItems(items, false, SHOW_ALL)), ["user:u1", "thinking:th1", "tool:t1", "text:x1", "text:x2", "error:e1"]);
  // A turn opened to show all its steps is searched in full.
  assert.deepEqual(searchedKeys(visibleItems(items, false, quiet, new Set(["user:u1"]))), ["user:u1", "thinking:th1", "tool:t1", "text:x1", "text:x2", "error:e1"]);
});

test("step wraps round in both directions", () => {
  assert.equal(step(0, 3, 1), 1);
  assert.equal(step(2, 3, 1), 0);
  assert.equal(step(0, 3, -1), 2);
  assert.equal(step(1, 3, -1), 0);
  assert.equal(step(0, 1, 1), 0);
  assert.equal(step(0, 0, 1), 0);
});

test("an offset into joined text nodes falls in the right node", () => {
  // "foo" + "bar" + "baz"
  const lengths = [3, 3, 3];
  assert.deepEqual(locate(lengths, 0, false), { piece: 0, at: 0 });
  assert.deepEqual(locate(lengths, 3, false), { piece: 1, at: 0 });
  assert.deepEqual(locate(lengths, 3, true), { piece: 0, at: 3 });
  assert.deepEqual(locate(lengths, 7, true), { piece: 2, at: 1 });
  assert.deepEqual(locate(lengths, 9, true), { piece: 2, at: 3 });
  // Empty text nodes are passed over.
  assert.deepEqual(locate([2, 0, 2], 2, false), { piece: 2, at: 0 });
});

// Find reads the text of items the virtualised transcript has not mounted from their element tree (findText).
test("findText: the marked element's text, through components and fragments", () => {
  const Chip = ({ name }: { name: string }) => createElement("button", null, "📎 ", name);
  const tree = createElement(
    "div",
    { className: "msg-user", "data-find": "user:1" },
    "Look at ",
    createElement(Fragment, null, createElement("b", null, "this"), " file"),
    createElement("div", null, createElement(Chip, { name: "a.png" })),
  );
  const wrapped = createElement(() => createElement("section", null, tree));
  assert.equal(findText(wrapped, "user:1"), "Look at this file📎 a.png");
  assert.equal(findText(wrapped, "user:2"), "");
});

test("findText: Markdown's rendered text, not its source", () => {
  const md = createElement("div", { "data-find": "text:1" }, createElement(Markdown, { remarkPlugins: [remarkGfm] }, "Looking at **turn 31**: `price` today.\n\n- read\n- edit"));
  const text = findText(md, "text:1");
  assert.ok(text.includes("Looking at turn 31: price today."), text);
  assert.ok(!text.includes("**") && !text.includes("`"), text);
  assert.deepEqual(findInText(text, "turn 31"), [{ start: 11, end: 18 }]);
});

test("nodeText: memo components, numbers, and nothing for booleans and null", () => {
  const M = memo(({ n }: { n: number }) => createElement("span", null, n, false, null, "!"));
  assert.equal(nodeText(createElement(M, { n: 7 })), "7!");
});
