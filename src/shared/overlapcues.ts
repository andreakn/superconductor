// Telling a working chat that another feature changes the same files (docs/DECISIONS.md 421): the Board and the
// feature header tell the user (core/overlaps.ts); this tells the agents, once, so the second one to touch a file
// knows while it works. Pure: main finds the working chat, sends the cue, logs it and keeps what was told.
import type { FileOverlap } from "./types.ts";

/** One side of an overlap to tell: this feature's chat in `repo`, about `other`, the files not told before. */
export type OverlapCue = { featureId: string; repo: string; other: FileOverlap["other"]; files: string[]; keys: string[] };

/** At most this many files are named in a cue; the rest are counted. */
export const CUE_MAX_FILES = 15;

/** What was told, one key per side, other feature and file. */
export const cueKey = (featureId: string, repo: string, otherId: string, file: string): string => `${featureId}\u0000${repo}\u0000${otherId}\u0000${file}`;

/**
 * The cues the overlaps call for: each side of each overlap with files its chat was not told of yet. A paused feature
 * is told nothing and is told of by nobody: its work waits, so the overlap is news when it carries on.
 * `told`: the keys of what was told (see cueKey).
 */
export function overlapCues(all: Record<string, FileOverlap[]>, paused: (featureId: string) => boolean, told: ReadonlySet<string>): OverlapCue[] {
  const out: OverlapCue[] = [];
  for (const [featureId, list] of Object.entries(all)) {
    if (paused(featureId)) continue;
    for (const o of list) {
      if (paused(o.other.featureId)) continue;
      const fresh = o.files.filter((f) => !told.has(cueKey(featureId, o.repo, o.other.featureId, f)));
      if (!fresh.length) continue;
      out.push({ featureId, repo: o.repo, other: o.other, files: o.files, keys: fresh.map((f) => cueKey(featureId, o.repo, o.other.featureId, f)) });
    }
  }
  return out;
}

/** What was told that still overlaps: an overlap that ends and comes back is news again. */
export function stillTold(all: Record<string, FileOverlap[]>, told: ReadonlySet<string>): Set<string> {
  const now = new Set<string>();
  for (const [featureId, list] of Object.entries(all)) for (const o of list) for (const f of o.files) now.add(cueKey(featureId, o.repo, o.other.featureId, f));
  return new Set([...told].filter((k) => now.has(k)));
}

/** The cue's text, for the agent. */
export function cueText(c: Pick<OverlapCue, "repo" | "other" | "files">): string {
  const name = c.other.title ? `“${c.other.title}” (${c.other.song})` : c.other.song;
  const shown = c.files.slice(0, CUE_MAX_FILES).map((f) => `- ${f}`);
  const more = c.files.length > CUE_MAX_FILES ? [`- and ${c.files.length - CUE_MAX_FILES} more`] : [];
  return [
    `Heads-up from Superconductor: the feature ${name} is also changing these files in ${c.repo}:`,
    ...shown,
    ...more,
    "Keep your changes to them to what your task needs, and expect to rebase onto that feature if it merges first. No need to stop or to answer this; say so if it changes your plan.",
  ].join("\n");
}
