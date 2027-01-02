// Telling working chats of an overlap (shared/overlapcues.ts): each side once per file, nothing for paused
// features, news again once an overlap ends and comes back; and the agent that carries on a stopped chat.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CUE_MAX_FILES, cueKey, cueText, overlapCues, stillTold } from "../src/shared/overlapcues.ts";
import { otherAgent } from "../src/shared/quota.ts";
import type { FileOverlap } from "../src/shared/types.ts";

const side = (repo: string, otherId: string, files: string[], title?: string): FileOverlap => ({ repo, other: { featureId: otherId, song: `song-${otherId}`, ...(title ? { title } : {}) }, files });
const both = (files: string[]): Record<string, FileOverlap[]> => ({ a: [side("shop", "b", files, "Checkout")], b: [side("shop", "a", files)] });

test("each side of a new overlap is cued, with the files", () => {
  const cues = overlapCues(both(["src/cart.ts", "src/pay.ts"]), () => false, new Set());
  assert.deepEqual(cues.map((c) => [c.featureId, c.other.featureId, c.files]), [["a", "b", ["src/cart.ts", "src/pay.ts"]], ["b", "a", ["src/cart.ts", "src/pay.ts"]]]);
  assert.equal(cues[0].keys.length, 2);
});

test("no repeat for the same pair and files; a new file is news, and the cue names them all", () => {
  const told = new Set([cueKey("a", "shop", "b", "src/cart.ts"), cueKey("b", "shop", "a", "src/cart.ts")]);
  assert.deepEqual(overlapCues(both(["src/cart.ts"]), () => false, told), []);
  const cues = overlapCues(both(["src/cart.ts", "src/pay.ts"]), () => false, told);
  assert.deepEqual(cues.map((c) => [c.files, c.keys.length]), [[["src/cart.ts", "src/pay.ts"], 1], [["src/cart.ts", "src/pay.ts"], 1]]);
});

test("a paused feature is told nothing and told of by nobody", () => {
  assert.deepEqual(overlapCues(both(["x"]), (id) => id === "b", new Set()), []);
});

test("an overlap that ends and comes back is news again", () => {
  const told = new Set([cueKey("a", "shop", "b", "x"), cueKey("b", "shop", "a", "x"), cueKey("a", "shop", "c", "y")]);
  assert.deepEqual([...stillTold(both(["x"]), told)].sort(), [cueKey("a", "shop", "b", "x"), cueKey("b", "shop", "a", "x")].sort());
  assert.equal(stillTold({}, told).size, 0);
});

test("the cue names the other feature and at most so many files", () => {
  const files = Array.from({ length: CUE_MAX_FILES + 3 }, (_, i) => `f${i}.ts`);
  const text = cueText({ repo: "shop", other: { featureId: "b", song: "song-b", title: "Checkout" }, files });
  assert.match(text, /“Checkout” \(song-b\) is also changing these files in shop:/);
  assert.match(text, /- f0\.ts/);
  assert.doesNotMatch(text, new RegExp(`f${CUE_MAX_FILES}\\.ts`));
  assert.match(text, /and 3 more/);
  assert.match(cueText({ repo: "shop", other: { featureId: "b", song: "song-b" }, files: ["x"] }), /the feature song-b is/);
});

test("a stopped chat carries on with the other agent: Copilot for Claude, else Claude", () => {
  assert.equal(otherAgent("claude"), "copilot");
  assert.equal(otherAgent(undefined), "copilot");
  assert.equal(otherAgent("copilot"), "claude");
  assert.equal(otherAgent("acp:opencode"), "claude");
});
