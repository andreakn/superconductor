// Local files kept in step with the main checkout, both ways. Every few minutes
// each live feature's local files (core/localfiles.ts) are compared with its
// repos' main checkouts against the baseline of their last sync; what is out
// of step is kept on the feature's repo (FeatureRepo.localDrift), where the
// window offers it: take the main checkout's copy, send the feature's back to
// the main checkout (the other features are then offered it in turn), or
// leave it as it is. A deletion on either side, and a file made only in the
// feature, are offered the same way; nothing is copied or deleted by itself.
// Each main checkout is scanned once per look, however many features share it;
// the worktrees one at a time, each at most every ten minutes. Electron-free.
import { constants, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import type { Feature, FeatureRepo, LocalDrift, Result } from "../../shared/types.ts";
import type { StateStore } from "./hallstores.ts";
import { behindLink, deleteLocalFile, findLocalFiles, gitIgnored, hashFile, keptPair, localDrift, localPair, onlyInFeature, selector } from "./localfiles.ts";

export type LocalSyncDeps = {
  store: StateStore;
  /** The local-file patterns of a repo (from the settings and its own .devtools/config.json). */
  patterns: (repoName: string, root: string) => string[];
  /** The clock and the scan of a checkout, for the tests. */
  now?: () => number;
  scan?: typeof findLocalFiles;
};

/** How long a worktree's list of local files serves the periodic looks before it is walked again. */
const WORKTREE_SCAN_MS = 10 * 60_000;

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (e: unknown): Result<never> => ({ ok: false, error: e instanceof Error ? e.message : String(e) });
const nativePath = (root: string, rel: string) => join(root, rel.split("/").join(sep));
const mine = (featureId: string, repoName: string) => (f: Feature, r: FeatureRepo) => f.id === featureId && r.name === repoName;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class LocalSync {
  private d: LocalSyncDeps;
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(d: LocalSyncDeps) {
    this.d = d;
  }

  /** First look after a short while (the app has just started), then every `everyMs`. */
  start(everyMs = 2 * 60_000, firstMs = 20_000): void {
    setTimeout(() => void this.check(), firstMs).unref?.();
    this.timer = setInterval(() => void this.check(), everyMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private last = 0;

  /** A look now, unless there was one in the last half minute (the window got focus). */
  soon(now = Date.now()): void {
    if (now - this.last < 30_000) return;
    void this.check();
  }

  /** Each worktree's local files as last scanned (null: that scan failed), by its path. */
  private worktrees = new Map<string, { at: number; files: string[] | null }>();
  /** The worktree scan running now, if any: the next one waits for it. */
  private walking: Promise<unknown> = Promise.resolve();

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }

  /** What the repo's patterns select in a checkout; null when the scan failed, which says nothing about its files. */
  private async scan(repoName: string, root: string): Promise<string[] | null> {
    try {
      return await (this.d.scan ?? findLocalFiles)(root, this.d.patterns(repoName, root));
    } catch {
      return null;
    }
  }

  /** A worktree's local files: walked now when `fresh`, else at most every ten minutes, and never two worktrees at once. */
  private worktreeFiles(r: FeatureRepo, fresh: boolean): Promise<string[] | null> {
    const next = this.walking.then(async () => {
      const last = this.worktrees.get(r.path);
      if (!fresh && last && this.now() - last.at < WORKTREE_SCAN_MS) return last.files;
      const at = this.now();
      const files = await this.scan(r.name, r.path);
      this.worktrees.set(r.path, { at, files });
      return files;
    });
    this.walking = next;
    return next;
  }

  /** Forgets the lists of worktrees no live feature has any more. */
  private forgetWorktrees(): void {
    const live = new Set(this.d.store.get().features.flatMap((f) => (f.archived ? [] : f.repos.map((r) => r.path))));
    for (const path of this.worktrees.keys()) if (!live.has(path)) this.worktrees.delete(path);
  }

  /**
   * Looks at every live feature's repos, and keeps what is out of step on them; with `which`, only at those
   * it picks, their worktrees scanned afresh. A repo where either side's scan fails keeps what it had.
   */
  async check(which?: (f: Feature, r: FeatureRepo) => boolean): Promise<void> {
    const periodic = !which;
    if (periodic && this.busy) return;
    if (periodic) {
      this.busy = true;
      this.last = Date.now();
    }
    try {
      const scans = new Map<string, Promise<string[] | null>>();
      const filesIn = (repoName: string, source: string) => {
        if (!scans.has(source)) scans.set(source, this.scan(repoName, source));
        return scans.get(source)!;
      };
      for (const f of this.d.store.get().features) {
        if (f.archived) continue;
        for (const r of f.repos) {
          if ((which && !which(f, r)) || !existsSync(r.path) || !existsSync(r.source)) continue;
          const files = await filesIn(r.name, r.source);
          const inWorktree = files && (await this.worktreeFiles(r, !periodic));
          if (!files || !inWorktree) continue;
          // The list may be minutes old: the rules, and what git ignores, are asked again.
          const selected = inWorktree.filter(selector(this.d.patterns(r.name, r.source)));
          const here = await onlyInFeature(r.source, r.path, selected).catch(() => null);
          if (!here) continue;
          this.refresh(f.id, r.name, (cur) => localDrift(cur.source, cur.path, files, cur.localBase, cur.localKept, here, cur.setup === "running"));
        }
      }
    } finally {
      this.forgetWorktrees();
      if (periodic) this.busy = false;
    }
  }

  /**
   * Takes the main checkout's copies into the feature, sends the feature's into the main checkout, or
   * leaves them as they are (until either side changes again). For a file deleted on one side, take and
   * send pass on the deletion or put the file back. Only files out of step now, and only while each still
   * is what it was offered as: else nothing is changed, and the offer is brought up to date.
   */
  async sync(featureId: string, repoName: string, paths: string[], how: "take" | "send" | "keep"): Promise<Result<void>> {
    const repo = () => {
      const f = this.d.store.get().features.find((x) => x.id === featureId);
      return f?.archived ? undefined : f?.repos.find((x) => x.name === repoName);
    };
    const r = repo();
    if (!r) return fail("Unknown or archived feature.");
    const offered = new Map((r.localDrift ?? []).map((d) => [d.path, d]));
    const unknown = paths.filter((p) => !offered.has(p));
    if (unknown.length) return fail(`Not out of step with the main checkout: ${unknown.join(", ")}`);
    if (how === "send") {
      const absent = paths.filter((p) => offered.get(p)!.change === "new");
      if (absent.length) return fail(`Not in the feature: ${absent.join(", ")}`);
    }
    if (how === "take") {
      const only = paths.filter((p) => offered.get(p)!.change === "feature-only");
      if (only.length) return fail(`Only in the feature, so there is nothing to take: ${only.join(", ")}`);
    }
    try {
      const changed = await this.changedSince(repo, paths, offered);
      if (changed.length) {
        await this.check(mine(featureId, repoName));
        return fail(`Changed since it was offered, so nothing was done: ${changed.join(", ")}. Look again and choose.`);
      }
      // Nothing is awaited from the look above to the last file: what was checked is what is acted on.
      const base: Record<string, string | undefined> = {};
      const kept: Record<string, string | undefined> = {};
      const done: string[] = [];
      let failed: unknown;
      try {
        for (const p of paths) {
          if (how === "keep") kept[p] = keptPair(r.source, r.path, p) ?? undefined;
          else {
            base[p] = passOn(r, p, offered.get(p)!.change, how);
            kept[p] = undefined;
          }
          done.push(p);
        }
      } catch (e) {
        failed = e;
      }
      this.patchRepo(featureId, repoName, (x) => ({
        ...x,
        localBase: merged(x.localBase, base),
        localKept: merged(x.localKept, kept),
        localDrift: (x.localDrift ?? []).filter((d) => !done.includes(d.path)),
      }));
      // Sent: every feature on the same main checkout is offered it now, not at the next look.
      await this.check(how === "send" ? (_f, rr) => rr.source === r.source : mine(featureId, repoName));
      return failed ? fail(failed) : ok(undefined);
    } catch (e) {
      return fail(e);
    }
  }

  /** Which of the paths are, on disk now, not what they were offered as. */
  private async changedSince(repo: () => FeatureRepo | undefined, paths: string[], offered: Map<string, LocalDrift>): Promise<string[]> {
    const r = repo();
    if (!r) return paths;
    const selected = paths.filter(selector(this.d.patterns(r.name, r.source))).filter((p) => !behindLink(r.source, p));
    const inMain = await gitIgnored(r.source, selected);
    const here = await onlyInFeature(r.source, r.path, selected);
    const cur = repo(); // as it is after the waiting
    if (!cur || !existsSync(cur.source) || !existsSync(cur.path)) return paths;
    const base = Object.fromEntries(Object.entries(cur.localBase ?? {}).filter(([p]) => paths.includes(p)));
    const { drift } = localDrift(cur.source, cur.path, [...inMain], base, {}, here, cur.setup === "running");
    const now = new Map(drift.map((d) => [d.path, d]));
    return paths.filter((p) => now.get(p)?.change !== offered.get(p)!.change || now.get(p)?.edited !== offered.get(p)!.edited);
  }

  /** Both copies of a file out of step, to show how they differ. */
  pair(featureId: string, repoName: string, path: string): Result<{ source: string | null; feature: string | null }> {
    const r = this.d.store.get().features.find((x) => x.id === featureId)?.repos.find((x) => x.name === repoName);
    if (!r?.localDrift?.some((d) => d.path === path)) return fail(`${path} is not out of step with the main checkout.`);
    return ok(localPair(r.source, r.path, path));
  }

  /** Stores a repo's fresh look (computed from its current entry), only when something changed. */
  private refresh(featureId: string, repoName: string, look: (r: FeatureRepo) => { drift: LocalDrift[]; base: Record<string, string> }): void {
    const f = this.d.store.get().features.find((x) => x.id === featureId);
    const r = f?.repos.find((x) => x.name === repoName);
    // Archived or taken away while it was scanned: files gone with the worktree were not deleted by anyone.
    if (!r || f?.archived || !existsSync(r.path) || !existsSync(r.source)) return;
    const { drift, base } = look(r);
    // A choice to leave a file as it is lasts while both copies stay as they were then.
    const kept = Object.fromEntries(Object.entries(r.localKept ?? {}).filter(([p, pair]) => (keptPair(r.source, r.path, p) ?? pair) === pair));
    const next = { localDrift: drift.length ? drift : undefined, localBase: Object.keys(base).length ? base : undefined, localKept: Object.keys(kept).length ? kept : undefined };
    if (same(next.localDrift, r.localDrift) && same(next.localBase, r.localBase) && same(next.localKept, r.localKept)) return;
    this.patchRepo(featureId, repoName, (x) => {
      const { localDrift: _d, localBase: _b, localKept: _k, ...rest } = x;
      return { ...rest, ...(next.localDrift ? { localDrift: next.localDrift } : {}), ...(next.localBase ? { localBase: next.localBase } : {}), ...(next.localKept ? { localKept: next.localKept } : {}) };
    });
  }

  private patchRepo(featureId: string, repoName: string, fn: (r: FeatureRepo) => FeatureRepo): void {
    this.d.store.update((s) => ({
      ...s,
      features: s.features.map((f) => (f.id === featureId ? { ...f, repos: f.repos.map((r) => (r.name === repoName ? fn(r) : r)) } : f)),
    }));
  }
}

/** The record with the changes laid over it (undefined: that entry goes). */
function merged(into: Record<string, string> | undefined, changes: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries({ ...into, ...changes }).filter((e): e is [string, string] => e[1] !== undefined));
}

/** Makes the other side's copy of a file as this one's: copied over, or deleted. Returns its new baseline (none once deleted). */
function passOn(r: FeatureRepo, rel: string, change: LocalDrift["change"], how: "take" | "send"): string | undefined {
  const [from, to] = how === "take" ? [r.source, r.path] : [r.path, r.source];
  if (change === (how === "take" ? "source-deleted" : "feature-deleted")) {
    deleteLocalFile(to, rel);
    return undefined;
  }
  const dest = nativePath(to, rel);
  mkdirSync(dirname(dest), { recursive: true });
  // Where no file should be, one that turned up after all is not overwritten.
  const absent = change === "new" || change === "source-deleted" || change === "feature-deleted" || change === "feature-only";
  copyFileSync(nativePath(from, rel), dest, absent ? constants.COPYFILE_EXCL : 0);
  return hashFile(dest) ?? undefined;
}
