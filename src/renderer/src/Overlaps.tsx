// Live features that change the same files in a repo as this one (core/overlaps.ts): a chip on the Board row and
// in the feature header, the files on hover. Main refreshes them on its own pass and says when they change.
import { useEffect, useState } from "react";
import type { FileOverlap } from "../../shared/types.ts";
import { nameLabel } from "../../shared/songs.ts";
import { repoLabel } from "./labels.ts";

const api = window.superconductor;

let all: Record<string, FileOverlap[]> = {};
const listeners = new Set<() => void>();
let started = false;
const set = (next: Record<string, FileOverlap[]>) => {
  all = next ?? {};
  for (const l of listeners) l();
};
function start(): void {
  if (started) return;
  started = true;
  api.onOverlapsChanged(set);
  void api.overlaps().then(set, () => {});
}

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

/** The feature's overlaps with other live features, kept up to date. */
export function useOverlaps(featureId: string): OverlapWith[] {
  const [, bump] = useState(0);
  useEffect(() => {
    start();
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return overlapsWith(all[featureId] ?? []);
}

const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;
const who = (w: OverlapWith) => `${nameLabel(w.song)}${w.title ? ` (${w.title})` : ""}`;
const listing = (w: OverlapWith) => w.byRepo.map((r) => `${repoLabel(r.repo)}: ${r.files.join(", ")}`).join("\n");

/** The hover text: each other feature and, per repo, the files both change. */
export function overlapTitle(ws: OverlapWith[]): string {
  return ["Other live features change the same files; whoever merges second resolves the conflicts.", ...ws.map((w) => `${who(w)}\n${listing(w)}`)].join("\n\n");
}

/**
 * The chips: one per other feature (`open`: clicking one opens that feature), or with `compact` and several,
 * one "shares files with N features".
 */
export function OverlapChips({ featureId, compact, open }: { featureId: string; compact?: boolean; open?: (featureId: string) => void }) {
  const ws = useOverlaps(featureId);
  if (!ws.length) return null;
  if (compact && ws.length > 1)
    return (
      <span className="chip overlap-chip" title={overlapTitle(ws)}>
        shares files with {ws.length} features
      </span>
    );
  return (
    <>
      {ws.map((w) => (
        <span
          key={w.featureId}
          className={`chip overlap-chip${open ? " clickable" : ""}`}
          title={overlapTitle([w]) + (open ? "\n\nClick to open it." : "")}
          onClick={
            open
              ? (e) => {
                  e.stopPropagation();
                  open(w.featureId);
                }
              : undefined
          }
        >
          shares {files(w.count)} with {nameLabel(w.song)}
        </span>
      ))}
    </>
  );
}
