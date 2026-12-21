// The pure side of Overlaps.tsx (no window access), so node --test can import it: a feature's overlaps grouped by
// the other feature, the chip's "X files shared with Y features" and what to call each other feature.
import type { FileOverlap } from "../../shared/types.ts";
import { nameLabel } from "../../shared/songs.ts";

/** One other feature and what both change, over all the repos they share. */
export type OverlapWith = { featureId: string; song: string; title?: string; count: number; byRepo: { repo: string; files: string[] }[] };

/** A feature's overlaps, one entry per other feature (most shared files first). */
export function overlapsWith(list: FileOverlap[]): OverlapWith[] {
  const by = new Map<string, OverlapWith>();
  for (const o of list) {
    const w = by.get(o.other.featureId) ?? { featureId: o.other.featureId, song: o.other.song, ...(o.other.title ? { title: o.other.title } : {}), count: 0, byRepo: [] };
    w.byRepo.push({ repo: o.repo, files: o.files });
    w.count += o.files.length;
    by.set(o.other.featureId, w);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.song.localeCompare(b.song));
}

/** How many distinct files (a file shared with two features counts once; the same path in two repos twice), with how many features. */
export function overlapSummary(ws: OverlapWith[]): { files: number; features: number } {
  const files = new Set<string>();
  for (const w of ws) for (const r of w.byRepo) for (const f of r.files) files.add(`${r.repo}\0${f}`);
  return { files: files.size, features: ws.length };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The chip's text: "3 files shared with 2 features". */
export function overlapChipText(ws: OverlapWith[]): string {
  const s = overlapSummary(ws);
  return `${plural(s.files, "file")} shared with ${plural(s.features, "feature")}`;
}

/** What to call the other feature: its title, else its song's name. */
export const overlapLabel = (w: Pick<OverlapWith, "song" | "title">): string => w.title?.trim() || nameLabel(w.song);
