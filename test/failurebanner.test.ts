// A failure in the red banner goes by itself: five minutes shown, a second of fade, then removed; closing it stops the clock.
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { expireFailure, FAILURE_FADE_MS, FAILURE_SHOWN_MS } from "../src/renderer/src/failureBanner.ts";

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => mock.timers.reset());

/** Starts a clock that notes what it does, in order. */
function clock() {
  const seen: string[] = [];
  const cancel = expireFailure(
    () => seen.push("fade"),
    () => seen.push("gone"),
  );
  return { seen, cancel };
}

test("five minutes shown, then a one second fade", () => {
  assert.equal(FAILURE_SHOWN_MS, 5 * 60 * 1000);
  assert.equal(FAILURE_FADE_MS, 1000);
});
test("nothing happens until the five minutes are up", () => {
  const { seen } = clock();
  mock.timers.tick(FAILURE_SHOWN_MS - 1);
  assert.deepEqual(seen, []);
});
test("the fade starts at five minutes", () => {
  const { seen } = clock();
  mock.timers.tick(FAILURE_SHOWN_MS);
  assert.deepEqual(seen, ["fade"]);
});
// The mock starts a timer made inside a tick from the end of that tick, so these tick up to the fade first, as a clock does.
test("the failure is gone one fade later, not before", () => {
  const { seen } = clock();
  mock.timers.tick(FAILURE_SHOWN_MS);
  mock.timers.tick(FAILURE_FADE_MS - 1);
  assert.deepEqual(seen, ["fade"]);
  mock.timers.tick(1);
  assert.deepEqual(seen, ["fade", "gone"]);
});
test("each happens once", () => {
  const { seen } = clock();
  mock.timers.tick(FAILURE_SHOWN_MS);
  mock.timers.tick(FAILURE_FADE_MS);
  mock.timers.tick(10 * FAILURE_SHOWN_MS);
  assert.deepEqual(seen, ["fade", "gone"]);
});
test("closed before five minutes: neither fires", () => {
  const { seen, cancel } = clock();
  mock.timers.tick(FAILURE_SHOWN_MS - 1);
  cancel();
  mock.timers.tick(10 * FAILURE_SHOWN_MS);
  assert.deepEqual(seen, []);
});
test("closed during the fade: it is not removed a second time", () => {
  const { seen, cancel } = clock();
  mock.timers.tick(FAILURE_SHOWN_MS);
  cancel();
  mock.timers.tick(10 * FAILURE_SHOWN_MS);
  assert.deepEqual(seen, ["fade"]);
});
test("closing from inside the fade callback stops the removal too", () => {
  const seen: string[] = [];
  let cancel = () => {};
  cancel = expireFailure(
    () => {
      seen.push("fade");
      cancel();
    },
    () => seen.push("gone"),
  );
  mock.timers.tick(FAILURE_SHOWN_MS);
  mock.timers.tick(10 * FAILURE_SHOWN_MS);
  assert.deepEqual(seen, ["fade"]);
});
test("a second failure has its own clock", () => {
  const first = clock();
  mock.timers.tick(FAILURE_SHOWN_MS - 1000);
  first.cancel(); // replaced by a new failure, as the window does
  const second = clock();
  mock.timers.tick(1000);
  assert.deepEqual(first.seen, []);
  assert.deepEqual(second.seen, []);
  mock.timers.tick(FAILURE_SHOWN_MS - 1000);
  assert.deepEqual(second.seen, ["fade"]);
});
