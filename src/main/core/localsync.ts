// Local files kept in step with the main checkout, both ways. Every few minutes
// each live feature's local files (core/localfiles.ts) are compared with its
// repos' main checkouts against the baseline of their last sync; what is out
// of step is kept on the feature's repo (FeatureRepo.localDrift), where the
// window offers it: take the main checkout's copy, send the feature's back to
// the main checkout (the other features are then offered it in turn), or
// leave it as it is. Each main checkout is scanned once per look, however many
// features share it. Electron-free.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import type { Feature, FeatureRepo, LocalDrift, Result } from "../../shared/types.ts";
import type { StateStore } from "./hallstores.ts";
import { findLocalFiles, hashFile, keptPair, localDrift, localPair } from "./localfiles.ts";

export type LocalSyncDeps = {
  store: StateStore;
  /** The local-file patterns of a repo (from the settings and its own .devtools/config.json). */
  patterns: (repoName: string, root: string) => string[];
};

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (e: unknown): Result<never> => ({ ok: false, error: e instanceof Error ? e.message : String(e) });
const nativePath = (root: string, rel: string) => join(root, rel.split("/").join(sep));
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

  /** Looks at every live feature's repos (or only those `which` picks), and keeps what is out of step on them. */
  async check(which?: (f: Feature, r: FeatureRepo) => boolean): Promise<void> {
    const periodic = !which;
    if (periodic && this.busy) return;
    if (periodic) {
      this.busy = true;
      this.last = Date.now();
    }
    try {
      const scans = new Map<string, Promise<string[]>>();
      const filesIn = (repoName: string, source: string) => {
        if (!scans.has(source)) scans.set(source, findLocalFiles(source, this.d.patterns(repoName, source)).catch(() => []));
        return scans.get(source)!;
      };
      for (const f of this.d.store.get().features) {
        if (f.archived) continue;
        for (const r of f.repos) {
          if ((which && !which(f, r)) || !existsSync(r.path) || !existsSync(r.source)) continue;
          const files = await filesIn(r.name, r.source);
          this.refresh(f.id, r.name, (cur) => localDrift(cur.source, cur.path, files, cur.localBase, cur.localKept));
        }
      }
    } finally {
      if (periodic) this.busy = false;
    }
  }

  /**
   * Takes the main checkout's copies into the feature, sends the feature's into the main checkout, or
   * leaves them as they are (until either side changes again). Only files out of step now.
   */
  async sync(featureId: string, repoName: string, paths: string[], how: "take" | "send" | "keep"): Promise<Result<void>> {
    const f = this.d.store.get().features.find((x) => x.id === featureId);
    const r = f?.repos.find((x) => x.name === repoName);
    if (!f || !r || f.archived) return fail("Unknown or archived feature.");
    const drift = new Map((r.localDrift ?? []).map((d) => [d.path, d.change]));
    const unknown = paths.filter((p) => !drift.has(p));
    if (unknown.length) return fail(`Not out of step with the main checkout: ${unknown.join(", ")}`);
    if (how === "send") {
      const absent = paths.filter((p) => drift.get(p) === "new");
      if (absent.length) return fail(`Not in the feature: ${absent.join(", ")}`);
    }
    try {
      const base = { ...r.localBase };
      const kept = { ...r.localKept };
      for (const p of paths) {
        if (how === "keep") {
          kept[p] = keptPair(r.source, r.path, p);
          continue;
        }
        const [from, to] = how === "take" ? [r.source, r.path] : [r.path, r.source];
        const dest = nativePath(to, p);
        mkdirSync(dirname(dest), { recursive: true });
        copyFileSync(nativePath(from, p), dest);
        const h = hashFile(dest);
        if (h) base[p] = h;
        delete kept[p];
      }
      this.patchRepo(featureId, repoName, (x) => ({ ...x, localBase: base, localKept: kept, localDrift: (x.localDrift ?? []).filter((d) => !paths.includes(d.path)) }));
      // Sent: every feature on the same main checkout is offered it now, not at the next look.
      await this.check((ff, rr) => (how === "send" ? rr.source === r.source : ff.id === featureId && rr.name === repoName));
      return ok(undefined);
    } catch (e) {
      return fail(e);
    }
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
    if (!r) return;
    const { drift, base } = look(r);
    // A choice to leave a file as it is lasts while both copies stay as they were then.
    const kept = Object.fromEntries(Object.entries(r.localKept ?? {}).filter(([p, pair]) => keptPair(r.source, r.path, p) === pair));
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
