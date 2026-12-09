// Rubbing the genie's lamp: back-and-forth strokes, clicks and keys (src/shared/lamprub.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isRubbed, RUB_START, rubProgress, rubStep, type RubEvent, type RubState } from "../src/shared/lamprub.ts";

const run = (events: RubEvent[], from: RubState = RUB_START) => events.reduce(rubStep, from);
/** Pointer moves along xs, a few px apart, as a real pointer reports them. */
const path = (...xs: number[]): RubEvent[] => {
  const out: RubEvent[] = [{ type: "move", x: xs[0] }];
  for (let i = 1; i < xs.length; i++) {
    const [a, b] = [xs[i - 1], xs[i]];
    const step = b > a ? 4 : -4;
    for (let x = a + step; step > 0 ? x < b : x > b; x += step) out.push({ type: "move", x });
    out.push({ type: "move", x: b });
  }
  return out;
};

test("three strokes do not rub the lamp, four do", () => {
  const three = run(path(0, 40, 0, 40, 0));
  assert.equal(three.strokes, 3);
  assert.equal(isRubbed(three), false);
  const four = run(path(0, 40, 0, 40, 0, 40));
  assert.equal(four.strokes, 4);
  assert.equal(isRubbed(four), true);
});

test("small jitters under the threshold do not count", () => {
  const jitter = run(path(0, 8, 0, 8, 0, 8, 0, 8, 0, 8, 0, 8, 0));
  assert.equal(jitter.strokes, 0);
  // Wobbles of a px or two back do not turn a stroke either.
  const wobbly = run([0, 20, 18, 40, 39, 60].map((x) => ({ type: "move", x })));
  assert.equal(wobbly.strokes, 0);
});

test("one long drag does not count", () => {
  assert.equal(run(path(0, 400)).strokes, 0);
  assert.equal(run(path(400, 0)).strokes, 0);
  // There and back is one stroke, far from rubbed.
  assert.equal(run(path(0, 400, 0)).strokes, 1);
});

test("leaving the lamp starts the stroke over, keeping the strokes made", () => {
  const before = run(path(0, 40, 0, 40));
  const after = run([{ type: "leave" }, ...path(0, 40)], before);
  assert.equal(after.strokes, 2);
  assert.equal(run(path(40, 0), after).strokes, 3);
});

test("a click or a key press is one stroke each", () => {
  const once = rubStep(RUB_START, { type: "press" });
  assert.equal(once.strokes, 1);
  const presses = run(Array.from({ length: 4 }, () => ({ type: "press" }) as const));
  assert.equal(isRubbed(presses), true);
  // Mixed with rubbing.
  assert.equal(run([{ type: "press" }, ...path(0, 40, 0, 40, 0)]).strokes, 4);
});

test("progress runs from 0 to 1 and stays there", () => {
  assert.equal(rubProgress(RUB_START), 0);
  assert.equal(rubProgress(run([{ type: "press" }, { type: "press" }])), 0.5);
  const lots = run(Array.from({ length: 20 }, () => ({ type: "press" }) as const));
  assert.equal(rubProgress(lots), 1);
  for (const s of [0, 1, 2, 3, 4, 5, 100]) {
    const p = rubProgress({ ...RUB_START, strokes: s });
    assert.ok(p >= 0 && p <= 1);
  }
});
