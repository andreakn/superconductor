// Live features that change the same files in the same repo, before either rebases onto the other: each
// feature's file set in a repo is what its Changes view shows (committed since the merge base, staged,
// unstaged and untracked; a rename counts under both paths), and two features overlap in a repo when both
// have a worktree of the same main checkout and their sets meet. The window only asks for the open
// feature's changes, so this keeps its own pass over every live feature in every hall (see docs/DECISIONS.md).
import { resolve } from "node:path";
import type { WorkspaceChanges } from "../../shared/diff.ts";
import { type Feature, type FileOverlap, isChat } from "../../shared/types.ts";
import { changes } from "./diff.ts";

/** One feature's changed files in one of its repos. */
export type FileSet = { featureId: string; song: string; title?: string; repo: string; source: string; files: string[] };

/** A main checkout's path as a key: resolved, without a trailing separator, case-folded where the file system is. */
export function sourceKey(source: string, platform: NodeJS.Platform = process.platform): string {
  const p = resolve(source).replace(/[\\/]+$/, "");
  return platform === "win32" || platform === "darwin" ? p.toLowerCase() : p;
}

/** The paths a feature's changes touch: each file's path, and a renamed file's old path too. */
export function pathsOf(c: Pick<WorkspaceChanges, "files">): string[] {
  const out = new Set<string>();
  for (const f of c.files) {
    out.add(f.path);
    if (f.oldPath) out.add(f.oldPath);
  }
  return [...out].sort();
}

/** Each feature's overlaps with the others: the files both change in a repo of the same source. Never with itself. */
export function overlapsOf(sets: FileSet[]): Record<string, FileOverlap[]> {
  const bySource = new Map<string, FileSet[]>();
  for (const s of sets) {
    if (!s.files.length) continue;
    const k = sourceKey(s.source);
    bySource.set(k, [...(bySource.get(k) ?? []), s]);
  }
  const out: Record<string, FileOverlap[]> = {};
  for (const group of bySource.values()) {
    for (const a of group) {
      const mine = new Set(a.files);
      for (const b of group) {
        if (b.featureId === a.featureId) continue;
        const files = [...new Set(b.files.filter((p) => mine.has(p)))].sort();
        if (!files.length) continue;
        (out[a.featureId] ??= []).push({ repo: a.repo, other: { featureId: b.featureId, song: b.song, ...(b.title ? { title: b.title } : {}) }, files });
      }
    }
  }
  for (const list of Object.values(out)) list.sort((x, y) => x.repo.localeCompare(y.repo) || x.other.song.localeCompare(y.other.song));
  return out;
}

/** Features whose files count: live (not archived) features, not standalone chats. */
export const liveFeatures = (features: Feature[]): Feature[] => features.filter((f) => !f.archived && !isChat(f));

/**
 * The overlaps of every live feature, refreshed by a periodic pass (one repo at a time, so it never floods git).
 * A repo whose changes cannot be read keeps its last set; a feature or repo that is gone drops out.
 */
export class Overlaps {
  private sets = new Map<string, FileSet>();
  private result: Record<string, FileOverlap[]> = {};
  /** When the last pass ended (ms since the epoch; 0: never). */
  at = 0;
  private running = false;

  private readonly changesOf: (path: string, baseRef: string) => Promise<Pick<WorkspaceChanges, "files">>;

  constructor(changesOf: (path: string, baseRef: string) => Promise<Pick<WorkspaceChanges, "files">> = changes) {
    this.changesOf = changesOf;
  }

  /** Every feature's overlaps, by feature id, as of the last pass. */
  all(): Record<string, FileOverlap[]> {
    return this.result;
  }

  /** One feature's overlaps (optionally in one of its repos). */
  of(featureId: string, repo?: string): FileOverlap[] {
    return (this.result[featureId] ?? []).filter((o) => repo === undefined || o.repo === repo);
  }

  /** Reads every live feature's changes again; true when the overlaps differ from the last pass. */
  async refresh(features: Feature[]): Promise<boolean> {
    if (this.running) return false;
    this.running = true;
    try {
      const next = new Map<string, FileSet>();
      for (const f of liveFeatures(features)) {
        for (const r of f.repos) {
          const key = `${f.id}\0${r.name}`;
          let files: string[] | undefined;
          try {
            files = pathsOf(await this.changesOf(r.path, r.baseRef));
          } catch {
            files = this.sets.get(key)?.files;
          }
          if (files) next.set(key, { featureId: f.id, song: f.name, ...(f.title ? { title: f.title } : {}), repo: r.name, source: r.source, files });
        }
      }
      this.sets = next;
      const result = overlapsOf([...next.values()]);
      const changed = JSON.stringify(result) !== JSON.stringify(this.result);
      this.result = result;
      this.at = Date.now();
      return changed;
    } finally {
      this.running = false;
    }
  }
}
