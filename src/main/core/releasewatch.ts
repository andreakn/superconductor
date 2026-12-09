// Watching features ship: every few minutes, how far each feature's merged
// repos have got through the release stages (release, test, prod…), for live
// features and for ended ones alike (an archived feature still ships later).
// When a whole feature reaches a stage, that is announced once.
import { type Feature, type FeatureOverview, type ReleaseStage, type Running, sizeOf, type StationVisit, type VisitRelease } from "../../shared/types.ts";
import { movementName } from "../../shared/movements.ts";
import { deployProgress, relevantVersions } from "../../shared/stages.ts";
import { releasesOf } from "./releases.ts";
import { resolveRunning } from "./running.ts";
import type { StateStore } from "./hallstores.ts";

/** `running`: repos' running.sh confirmed it runs there (else the repos are only known to be tagged). */
export type ReleaseNews = { featureId: string; station: string; title?: string; stage: string; repos: number; running?: boolean };

export type ReleaseWatchDeps = {
  store: StateStore;
  overview: (featureId: string) => Promise<FeatureOverview>;
  stagesFor: (repo: string) => ReleaseStage[];
  announce: (news: ReleaseNews) => void;
  /** What a repo's .devtools/running.sh reports now (null: it has none). */
  running?: (source: string) => Promise<Running | null>;
  /** Called with each live feature's overview, after its news is gathered (a feature that is done archives itself). */
  afterOverview?: (f: Feature, ov: FeatureOverview) => Promise<void>;
};

/** A feature's progress per stage, from repos that each know their stages and releases. */
const complete = (repos: Parameters<typeof deployProgress>[0]) =>
  deployProgress(repos)
    .filter((p) => p.total > 0 && p.done === p.total)
    .map((p) => ({ stage: p.stage, running: p.repos.some((r) => r.running === true) }));

/** What an ended feature's releases look like as overview repos. */
export const visitRepos = (v: StationVisit) =>
  (v.releases ?? []).map((r) => ({ name: r.repo, stages: r.stages, release: r.release, running: r.running, components: r.components }));

/** The merged repos of a feature, with what is needed to keep checking their tags after it has ended. */
export function visitReleases(ov: FeatureOverview, sources: Record<string, string>, stagesFor: (repo: string) => ReleaseStage[]): VisitRelease[] {
  return ov.repos.flatMap((r) => {
    const stages = stagesFor(r.name);
    if (!r.pr || r.pr.state !== "MERGED" || !r.pr.mergeCommit || (!stages.length && !r.running)) return [];
    return [
      {
        repo: r.name,
        source: sources[r.name],
        mergeCommit: r.pr.mergeCommit,
        stages: stages.map((s) => s.name),
        release: r.release ?? [],
        ...(r.running ? { running: r.running } : {}),
        ...(r.components ? { components: r.components } : {}),
      },
    ];
  });
}

export class ReleaseWatch {
  private d: ReleaseWatchDeps;
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(d: ReleaseWatchDeps) {
    this.d = d;
  }

  /** First look after a short while (the app has just started), then every `everyMs`. */
  start(everyMs = 5 * 60_000, firstMs = 30_000): void {
    setTimeout(() => void this.check(), firstMs).unref?.();
    this.timer = setInterval(() => void this.check(), everyMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async check(): Promise<ReleaseNews[]> {
    if (this.busy) return [];
    this.busy = true;
    try {
      const s = this.d.store.get();
      const found: { key: string; news: ReleaseNews }[] = [];
      // Live features: their overview already reads the tags.
      const seen: [Feature, FeatureOverview][] = [];
      for (const f of s.features.filter((x) => !x.archived)) {
        const ov = await this.d.overview(f.id).catch(() => null);
        if (!ov) continue;
        seen.push([f, ov]);
        // A sketch is not followed: no news of its releases.
        if (sizeOf(f) === "sketch") continue;
        for (const { stage, running } of complete(ov.repos)) {
          const repos = deployProgress(ov.repos).find((p) => p.stage === stage)?.total ?? 0;
          found.push({ key: `${f.id}:${stage}`, news: { featureId: f.id, station: f.name, ...(f.title ? { title: f.title } : {}), stage, repos, ...(running ? { running } : {}) } });
        }
      }
      // Live features' earlier platforms (not superseded) still on their way: read their tags again.
      for (const f of s.features.filter((x) => !x.archived && x.platforms?.some((p) => !p.superseded && p.releases?.length))) {
        const next = await Promise.all(f.platforms!.map(async (p) => (p.superseded || !p.releases?.length ? p : { ...p, releases: await this.refreshReleases(p.releases) })));
        const changed = next.some((p, i) => p.releases !== f.platforms![i].releases);
        if (changed) this.d.store.update((x) => ({ ...x, features: x.features.map((y) => (y.id === f.id ? { ...y, platforms: next } : y)) }));
        for (const p of next.filter((x) => !x.superseded && x.releases?.length)) {
          const repos = visitRepos({ releases: p.releases } as StationVisit);
          for (const { stage, running } of complete(repos)) {
            const total = deployProgress(repos).find((x) => x.stage === stage)?.total ?? 0;
            const title = movementName(p.n, p.goal);
            found.push({ key: `${f.id}:p${p.n}:${stage}`, news: { featureId: f.id, station: f.name, title, stage, repos: total, ...(running ? { running } : {}) } });
          }
        }
      }
      // Ended features still on their way: read their tags again.
      const visits = await Promise.all(s.visits.map((v) => this.refresh(v)));
      if (visits.some((v, i) => v !== s.visits[i])) this.d.store.update((x) => ({ ...x, visits: x.visits.map((v) => visits.find((n) => n.featureId === v.featureId) ?? v) }));
      for (const v of visits) {
        for (const { stage, running } of complete(visitRepos(v))) {
          const repos = deployProgress(visitRepos(v)).find((p) => p.stage === stage)?.total ?? 0;
          found.push({ key: `${v.featureId}:${stage}`, news: { featureId: v.featureId, station: v.station, ...(v.title ? { title: v.title } : {}), stage, repos, ...(running ? { running } : {}) } });
        }
      }
      // Announce what is new; the first time ever, only remember (no flood for what shipped long ago).
      const known = this.d.store.get().releaseNews;
      const fresh = found.filter((x) => !known?.includes(x.key));
      if (fresh.length || !known) this.d.store.update((x) => ({ ...x, releaseNews: [...(x.releaseNews ?? []), ...fresh.map((n) => n.key)] }));
      if (known) for (const x of fresh) this.d.announce(x.news);
      // Then the features that are done archive themselves (after their news, so "premiered" is said first).
      for (const [f, ov] of seen) await this.d.afterOverview?.(f, ov).catch(() => {});
      return known ? fresh.map((x) => x.news) : [];
    } finally {
      this.busy = false;
    }
  }

  /** An ended feature with its tags (and what runs) read again, unless it has got everywhere already. */
  private async refresh(v: StationVisit): Promise<StationVisit> {
    const rs = v.releases ?? [];
    const next = await this.refreshReleases(rs);
    return next === rs ? v : { ...v, releases: next };
  }

  /** Merged repos' tags (and what runs) read again; the same array when nothing changed or all have got everywhere. */
  private async refreshReleases(rs: VisitRelease[]): Promise<VisitRelease[]> {
    const tagsPending = (r: VisitRelease) => r.stages.some((stage) => !r.release.some((x) => x.stage === stage && x.tags.length));
    const runPending = (r: VisitRelease) => Boolean(r.running && (r.running.error || relevantVersions(r.running, r.components).some((x) => !x.contains)));
    if (!rs.some((r) => tagsPending(r) || runPending(r))) return rs;
    const next = await Promise.all(
      rs.map(async (r) => {
        let out = r;
        if (tagsPending(r)) {
          const stages = this.d.stagesFor(r.repo).filter((s) => r.stages.includes(s.name));
          const release = await releasesOf(r.source, r.mergeCommit, stages).catch(() => r.release);
          if (JSON.stringify(release) !== JSON.stringify(r.release)) out = { ...out, release };
        }
        if (runPending(r) && this.d.running) {
          const report = await this.d.running(r.source).catch(() => null);
          if (report) {
            const versions = await resolveRunning(r.source, report.versions, r.mergeCommit).catch(() => report.versions);
            const running = { versions, ...(report.error ? { error: report.error } : {}) };
            if (JSON.stringify(running) !== JSON.stringify(r.running)) out = { ...out, running };
          }
        }
        return out;
      }),
    );
    return next.every((r, i) => r === rs[i]) ? rs : next;
  }
}

