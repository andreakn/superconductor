// The size glyph on a feature's left-pane row: a wish shows 🧞 instead of the sketch's 🎵.
import assert from "node:assert/strict";
import { test } from "node:test";
import { featureTheme, sizeGlyph } from "../src/shared/types.ts";

test("a wish sketch shows the genie", () => assert.equal(sizeGlyph({ size: "sketch", wish: { number: 31 } }), "🧞"));
test("a plain sketch keeps the note", () => assert.equal(sizeGlyph({ size: "sketch" }), "🎵"));
test("a symphony shows the score", () => assert.equal(sizeGlyph({ size: "symphony" }), "🎼"));
test("a piece shows nothing", () => {
  assert.equal(sizeGlyph({ size: "piece" }), undefined);
  assert.equal(sizeGlyph({}), undefined);
  assert.equal(sizeGlyph({ wish: { number: 31 } }), undefined);
});
test("movements make a symphony even with a wish", () => assert.equal(sizeGlyph({ size: "sketch", platforms: [{}], wish: { number: 31 } }), "🎼"));

// A wish's colours: the genie's purple accent class; everything else keeps the red.
test("a wish wears the wish theme", () => {
  assert.equal(featureTheme({ wish: { number: 64 } }), "wish-theme");
  assert.equal(featureTheme({ wish: { number: 64, repo: "andreakn/superconductor" } }), "wish-theme");
});
test("a feature without a wish has no theme class", () => {
  assert.equal(featureTheme({}), "");
  assert.equal(featureTheme({ wish: undefined }), "");
});
