// A look's <html> dataset: ember and system add none; unknown ids fall back to them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lookDataset } from "../src/shared/look.ts";

test("lookDataset sets a scheme and a theme", () => {
  assert.deepEqual(lookDataset("ocean", "dark"), { scheme: "ocean", theme: "dark" });
});
test("ember and system clear their attributes", () => {
  assert.deepEqual(lookDataset("ember", "system"), { scheme: undefined, theme: undefined });
});
test("unknown values fall back to the defaults", () => {
  assert.deepEqual(lookDataset("nope", 7), { scheme: undefined, theme: undefined });
  assert.deepEqual(lookDataset(undefined, undefined), { scheme: undefined, theme: undefined });
});
