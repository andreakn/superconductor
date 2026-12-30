import assert from "node:assert/strict";
import { test } from "node:test";
import { popoverAt } from "../src/renderer/src/popover.ts";

const win = { width: 1200, height: 800 };
const button = (left: number, top: number) => ({ left, top, bottom: top + 20 });

test("a popover hangs under its button, and stays inside the window at its right edge", () => {
  assert.deepEqual(popoverAt(button(300, 60), 560, win), { left: 300, width: 560, top: 86, maxHeight: 706 });
  assert.deepEqual(popoverAt(button(1150, 60), 560, win), { left: 632, width: 560, top: 86, maxHeight: 706 });
});

test("in a window narrower than it, it takes what there is; near the bottom it goes above", () => {
  assert.deepEqual(popoverAt(button(250, 60), 560, { width: 400, height: 800 }), { left: 8, width: 384, top: 86, maxHeight: 706 });
  assert.deepEqual(popoverAt(button(300, 700), 560, win), { left: 300, width: 560, bottom: 106, maxHeight: 686 });
});
