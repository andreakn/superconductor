// The psychedelic skin is opt-in CSS: it must stay scoped to data-skin and honour reduced motion.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/renderer/src/styles.css", import.meta.url), "utf8");
const skin = css.slice(css.indexOf("Psychedelic rainbow skin"));

test("every psychedelic rule is scoped to the skin attribute", () => {
  const selectors = skin.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})+\s*\}/g, "").match(/[^{}]+(?=\{)/g) ?? [];
  for (const s of selectors) {
    const t = s.trim();
    if (!t || t.startsWith("@media")) continue;
    assert.match(t, /data-skin="psychedelic"/, t);
  }
});

test("the skin keeps layout alone and respects reduced motion", () => {
  assert.match(skin, /prefers-reduced-motion: reduce[\s\S]*animation: none/);
  assert.doesNotMatch(skin.replace(/\/\*[\s\S]*?\*\//g, ""), /pointer-events|(?<!-)\bpadding:|(?<!-)\bmargin:/);
});
