// The sidebar's wish tally: how many open wishes are not handled, in triage, underway and in QA
// (plus those that need the user). Pure, shared by the window and the tests.
import type { Wish, WishCarrier, WishRun, WishStage } from "./types.ts";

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

type WishPlace = { repo: string; number: number; carrier?: WishCarrier };

/** A wish's key (WishRun.key): "<repo>#<number>" for an issue, "<repo>~<number>" for a Commission, so the two never meet. */
export const wishKey = (w: WishPlace): string => (w.carrier === "slack" ? `${w.repo}~${w.number}` : `${w.repo}#${w.number}`);

/** How far a run's start may precede its issue's creation (clock skew between GitHub and this machine) and still be that issue's run. */
const RUN_SKEW_MS = 60_000;

/**
 * Whether a stored run is of this wish. The key (repo#number) alone is not enough: a repo whose issues were
 * recreated (or whose numbers restarted) reuses numbers, and the old issue's run (merged long ago) would
 * make the new one look done. A run that started before its issue existed cannot be that issue's.
 * Without readable dates the key decides.
 */
export function runIsOf(run: Pick<WishRun, "key" | "startedAt">, w: WishPlace & { createdAt: string }): boolean {
  if (run.key !== wishKey(w)) return false;
  const started = Date.parse(run.startedAt);
  const created = Date.parse(w.createdAt);
  return !Number.isFinite(started) || !Number.isFinite(created) || started >= created - RUN_SKEW_MS;
}

/** The run of this wish among `runs`, if it has one (see runIsOf). */
export const runOfWish = <R extends Pick<WishRun, "key" | "startedAt">>(runs: readonly R[], w: WishPlace & { createdAt: string }): R | undefined => runs.find((r) => runIsOf(r, w));

/** The title of a wish's feature: "#12 Title" for an issue; a Commission's number means nothing to a person, so its title alone. */
export const wishFeatureTitle = (w: WishPlace & { title: string }): string => (w.carrier === "slack" ? w.title : `#${w.number} ${w.title}`);

/** What the PR message adds about the wish it works: an issue is closed by the PR; a Commission's thread is linked from it. */
export function wishPrLine(w: WishPlace & { url: string }): string {
  return w.carrier === "slack" ? `This is a Commission from Slack (${w.url}): link its thread in the PR description.` : `This is wish #${w.number}: put "Closes #${w.number}" in the PR description.`;
}

/** A wish as people read it: "web#12" for an issue, "web 💬" for a Commission (its ts means nothing to a person). */
export const wishName = (w: WishPlace): string => (w.carrier === "slack" ? `${w.repo} 💬` : `${w.repo}#${w.number}`);

/** Where an answer to a waiting wish is posted, in words. */
export const wishHome = (w: { carrier?: WishCarrier }): string => (w.carrier === "slack" ? "in its Slack thread" : "on the issue");

/**
 * The wishes this one waits for: every "Blocked by #N" in its body (any case; a list such as "Blocked by #12, #14"
 * or "blocked by #3 and #4"), issues of the same repo. Code (fenced or inline) and quoted lines are left out, and
 * so is another repo's issue (owner/repo#N). The Supervisor does not start it while any of them is open.
 */
export function blockersOf(body: string): number[] {
  const text = (body ?? "")
    .replace(/```[\s\S]*?(```|$)/g, "")
    .replace(/~~~[\s\S]*?(~~~|$)/g, "")
    .replace(/`[^`\n]*`/g, "")
    .split("\n")
    .filter((l) => !/^\s*>/.test(l))
    .join("\n");
  const out = new Set<number>();
  for (const m of text.matchAll(/\bblocked\s+by\s*:?\s*((?:(?:,|\band\b|&|\s)*#\d+\b)+)/gi)) for (const n of m[1].matchAll(/#(\d+)/g)) out.add(Number(n[1]));
  return [...out];
}
