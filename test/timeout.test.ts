// withTimeout: a promise given up on after a while, its timer cleared when it settles first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TimeoutError, withTimeout } from "../src/main/core/timeout.ts";

test("a promise that settles in time is passed through", async () => {
  assert.equal(await withTimeout(Promise.resolve(7), 1000, "Seven"), 7);
  await assert.rejects(withTimeout(Promise.reject(new Error("no")), 1000, "No"), /^Error: no$/);
});

test("a promise that takes longer is rejected with a TimeoutError naming it", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 50, "This step"), (e) => e instanceof TimeoutError && e.message === "This step took more than 50 ms");
  await assert.rejects(withTimeout(new Promise(() => {}), 1000, "That"), /That took more than 1 second$/);
});

test("the timer is cleared once the promise settles, so it keeps nothing alive", async () => {
  const before = process.getActiveResourcesInfo().filter((r) => r === "Timeout").length;
  await withTimeout(Promise.resolve(), 60_000, "Quick");
  assert.equal(process.getActiveResourcesInfo().filter((r) => r === "Timeout").length, before);
});
