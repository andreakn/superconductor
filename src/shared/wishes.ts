// The sidebar's wish tally: how many open wishes are not handled, in triage, underway and in QA
// (plus those that need the user). Pure, shared by the window and the tests.
import type { Wish, WishStage } from "./types.ts";

export type WishTally = { new: number; triage: number; underway: number; qa: number; needsHuman: number };

/** Which bucket each stage counts in; merged wishes are done and not counted. */
const BUCKET: Record<WishStage, keyof WishTally | null> = {
  new: "new",
  triaging: "triage",
  planned: "underway",
  implementing: "underway",
  verifying: "qa",
  pr: "qa",
  "needs-human": "needsHuman",
  merged: null,
};

/** The four buckets shown, in order, with the words the tooltip uses. */
export const TALLY_BUCKETS = [
  ["new", "not handled"],
  ["triage", "in triage"],
  ["underway", "underway"],
  ["qa", "in QA"],
] as const;

export function wishTally(wishes: Pick<Wish, "stage">[]): WishTally {
  const t: WishTally = { new: 0, triage: 0, underway: 0, qa: 0, needsHuman: 0 };
  for (const w of wishes) {
    const b = BUCKET[w.stage];
    if (b) t[b]++;
  }
  return t;
}

/** "3 not handled · 1 in triage · 2 underway · 1 in QA" (and "· 1 needs you" when any do). */
export function tallyText(t: WishTally): string {
  const parts = TALLY_BUCKETS.map(([k, words]) => `${t[k]} ${words}`);
  if (t.needsHuman > 0) parts.push(`${t.needsHuman} need${t.needsHuman === 1 ? "s" : ""} you`);
  return parts.join(" · ");
}
