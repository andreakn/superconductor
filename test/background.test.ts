import assert from "node:assert/strict";
import { test } from "node:test";
import { hidesBackgroundWindow, raisesForSecondStart, startsInBackground } from "../src/main/core/background.ts";

test("a plain start comes to the front", () => {
  assert.equal(startsInBackground({}, ["electron", "."]), false);
  assert.equal(startsInBackground({ SUPERCONDUCTOR_BACKGROUND: "" }, []), false);
});

test("SUPERCONDUCTOR_BACKGROUND=1 or true starts in the background", () => {
  assert.equal(startsInBackground({ SUPERCONDUCTOR_BACKGROUND: "1" }, []), true);
  assert.equal(startsInBackground({ SUPERCONDUCTOR_BACKGROUND: "true" }, []), true);
});

test("--background starts in the background", () => {
  assert.equal(startsInBackground({}, ["electron", ".", "--background"]), true);
});

test("a throwaway SUPERCONDUCTOR_DATA starts in the background by default", () => {
  assert.equal(startsInBackground({ SUPERCONDUCTOR_DATA: "/tmp/x/data" }, []), true);
  assert.equal(startsInBackground({ SUPERCONDUCTOR_DATA: "" }, []), false);
});

test("SUPERCONDUCTOR_BACKGROUND=0 forces the old behaviour", () => {
  assert.equal(startsInBackground({ SUPERCONDUCTOR_DATA: "/tmp/x/data", SUPERCONDUCTOR_BACKGROUND: "0" }, []), false);
  assert.equal(startsInBackground({ SUPERCONDUCTOR_BACKGROUND: "0" }, ["--background"]), false);
  assert.equal(startsInBackground({ SUPERCONDUCTOR: "1", CLAUDECODE: "1", SUPERCONDUCTOR_BACKGROUND: "0" }, []), false);
});

test("a start from an agent's shell (Superconductor chat or Claude Code) starts in the background", () => {
  assert.equal(startsInBackground({ SUPERCONDUCTOR: "1" }, ["electron", "."]), true);
  assert.equal(startsInBackground({ CLAUDECODE: "1" }, ["electron", "."]), true);
  assert.equal(startsInBackground({ SUPERCONDUCTOR: "" }, ["electron", "."]), false);
});

test("the running instance raises its window only for a foreground second start", () => {
  assert.equal(raisesForSecondStart({ background: true }), false);
  assert.equal(raisesForSecondStart({ background: false }), true);
  // An older build passes nothing: it raises as before.
  assert.equal(raisesForSecondStart(undefined), true);
  assert.equal(raisesForSecondStart(null), true);
  assert.equal(raisesForSecondStart({}), true);
});

test("a background start keeps its window hidden on macOS only", () => {
  assert.equal(hidesBackgroundWindow("darwin"), true);
  assert.equal(hidesBackgroundWindow("win32"), false);
  assert.equal(hidesBackgroundWindow("linux"), false);
});
