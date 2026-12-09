// A feature's blurb: the prompts it is made from, the one-shot question, and the answer cleaned into a title.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BLURB_MAX, blurbPrompt, cleanBlurb, promptsInBudget, promptsOf } from "../src/main/core/blurb.ts";
import type { ChatEvent } from "../src/shared/chat.ts";

const user = (text: string, by?: "you" | "superconductor"): ChatEvent => ({ t: "user", id: text, text, at: "2026-12-02T10:00:00Z", ...(by ? { by } : {}) });

test("promptsOf: the user's own messages, not Superconductor's cues or other events", () => {
  const events: ChatEvent[] = [user("Make the sidebar quieter", "you"), user("Autopilot: fix CI", "superconductor"), user("  older message without by  "), user("   ", "you"), { t: "text", id: "a", text: "Sure" } as ChatEvent];
  assert.deepEqual(promptsOf(events), ["Make the sidebar quieter", "older message without by"]);
});

test("promptsInBudget: all of them when they fit; else the first three and the latest that fit", () => {
  assert.deepEqual(promptsInBudget(["a", "b"]), ["a", "b"]);
  const many = Array.from({ length: 20 }, (_, i) => `${i}`.padEnd(1400, "."));
  const kept = promptsInBudget(many);
  assert.deepEqual(kept.slice(0, 3), many.slice(0, 3));
  assert.match(kept[3], /^\(\d+ more messages left out\)$/);
  assert.equal(kept.at(-1), many.at(-1));
  assert.ok(kept.join("").length <= 12_100);
  assert.ok(promptsInBudget(["y".repeat(5000)])[0].length < 1600, "one long prompt is clipped");
});

test("blurbPrompt: asks for a short title, with the title now, the Jira summary and every message", () => {
  const p = blurbPrompt({ title: "I want the blurb in the left pane…", jiraTask: { key: "SHOP-1", summary: "Sidebar blurbs" } }, ["first", "second"]);
  assert.match(p, /2-6 words, at most 48 characters/);
  assert.match(p, /Its title now: I want the blurb/);
  assert.match(p, /Its Jira task: Sidebar blurbs/);
  assert.match(p, /--- message 1\nfirst\n--- message 2\nsecond$/);
  assert.doesNotMatch(blurbPrompt({}, ["x"]), /Its title now|Its Jira task/);
});

test("cleanBlurb: the first line, without quotes, markdown, a label or a period; capped", () => {
  assert.equal(cleanBlurb('\n  "Sidebar rows lead with the blurb."  \nBecause…'), "Sidebar rows lead with the blurb");
  assert.equal(cleanBlurb("**Title: Quieter song names**"), "Quieter song names");
  assert.equal(cleanBlurb("## `Update blurb menu`"), "Update blurb menu");
  assert.equal(cleanBlurb("  \n "), undefined);
  assert.equal(cleanBlurb('""'), undefined);
  const long = cleanBlurb("word ".repeat(30))!;
  assert.equal(long.length, BLURB_MAX);
  assert.ok(long.endsWith("…"));
});
