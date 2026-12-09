// Stacked tab rows: greedy fill, and the active tab's row last.
import assert from "node:assert/strict";
import { test } from "node:test";
import { stackRows } from "../src/shared/tabrows.ts";

test("everything fits: one row, in order", () => {
  assert.deepEqual(stackRows([50, 50, 50], 4, 400, 0), [[0, 1, 2]]);
  assert.deepEqual(stackRows([50, 50, 50], 4, 400, 2), [[0, 1, 2]]);
});

test("wraps at the exact boundary, counting the gaps", () => {
  // 3 × 50 + 2 gaps of 4 = 158 fits exactly in 158, not in 157.
  assert.deepEqual(stackRows([50, 50, 50], 4, 158, 2), [[0, 1, 2]]);
  assert.deepEqual(stackRows([50, 50, 50], 4, 157, 2), [[0, 1], [2]]);
});

test("the active tab's row goes last; the other rows keep their order", () => {
  const w = [50, 50, 50, 50, 50, 50];
  assert.deepEqual(stackRows(w, 0, 100, 5), [[0, 1], [2, 3], [4, 5]]);
  assert.deepEqual(stackRows(w, 0, 100, 0), [[2, 3], [4, 5], [0, 1]]);
  assert.deepEqual(stackRows(w, 0, 100, 3), [[0, 1], [4, 5], [2, 3]]);
});

test("the active tab in the last row changes nothing", () => {
  assert.deepEqual(stackRows([60, 60, 60], 4, 130, 2), [[0, 1], [2]]);
});

test("tabs keep their order inside a row when the row moves", () => {
  assert.deepEqual(stackRows([30, 30, 30, 30], 0, 60, 1), [[2, 3], [0, 1]]);
});

test("a tab wider than the container gets a row of its own", () => {
  assert.deepEqual(stackRows([50, 300, 50], 4, 200, 2), [[0], [1], [2]]);
  assert.deepEqual(stackRows([50, 300, 50], 4, 200, 0), [[1], [2], [0]]);
});

test("no tabs, or no room measured yet: a single row", () => {
  assert.deepEqual(stackRows([], 4, 200, 0), [[]]);
  assert.deepEqual(stackRows([50, 50], 4, 0, 1), [[0, 1]]);
  assert.deepEqual(stackRows([50, 50], 4, -5, 1), [[0, 1]]);
});

test("an active index outside the list leaves the rows as filled", () => {
  assert.deepEqual(stackRows([50, 50, 50], 0, 100, -1), [[0, 1], [2]]);
});
