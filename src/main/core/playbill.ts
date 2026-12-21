// The Playbill (shared/playbill.ts): per repo, the version in each environment
// and the changes still on their way there. Read from the repo's main checkout:
// origin is fetched (tags too), the newest tag per stage and component says
// what was deployed, and what runs (running.sh, GitHub deployments) wins where
// the repo reports it. The changes are the main line's first-parent commits
// between two of those points, so a merged PR is one change.
import { existsSync } from "node:fs";
import { componentOfTag, isStale, stageVariantOf } from "../../shared/components.ts";
import {
  environmentStages,
  GAP_LIMIT,
  newestTags,
  parseLog,
  type PlaybillChange,
  type PlaybillComponent,
  type PlaybillFeature,
  type PlaybillGap,
  type PlaybillPoint,
  type PlaybillRepo,
  type PlaybillRun,
  pointTag,
  siblingTags,
  tagStage,
} from "../../shared/playbill.ts";
import { stageKind } from "../../shared/stages.ts";
import type { ReleaseStage, RepoEntry, Running, RunningVersion } from "../../shared/types.ts";
import { mainLineRef } from "./mainline.ts";
import { slugOf } from "./prdetails.ts";
import { git, gitLong } from "./run.ts";
import { resolveRunning } from "./running.ts";

export type PlaybillDeps = {
  stagesFor: (repo: string) => ReleaseStage[];
  /** What runs where (running.sh, then GitHub deployments); null: the repo does not say. */
  running?: (source: string) => Promise<Running | null>;
  /** Tags never counted (mistyped versions). */
  ignored?: (repo: string, source: string) => string[];
  /** The feature a change came from, when Superconductor knows it. */
  featureOf?: (repo: string, c: PlaybillChange) => PlaybillFeature | undefined;
  /** The Actions run a tag started on GitHub ("owner/name"); undefined: none (yet). */
  tagRun?: (slug: string, tag: string) => Promise<PlaybillRun | undefined>;
  /** Runs git (tests: a stub). */
  git?: (cwd: string, ...args: string[]) => Promise<string>;
};

const KEEP_MS = 2 * 60_000;
const FETCH_EVERY_MS = 5 * 60_000;
const AT_ONCE = 4;
const LOG_FORMAT = "--format=%H%x1f%an%x1f%aI%x1f%s%x1f%b%x1e";

/** Environments in the order a change travels: test-like ones, then releases, then production; otherwise as listed. */
const rank = (env: string) => ({ test: 0, release: 1, prod: 2 })[stageKind(env)];

export class Playbill {
  private d: PlaybillDeps;
  private git: (cwd: string, ...args: string[]) => Promise<string>;
  private kept = new Map<string, { at: number; value: Promise<PlaybillRepo> }>();
  private fetchedAt = new Map<string, number>();
  /** Finished runs per "slug tag": they no longer change, so GitHub is asked once. */
  private finishedRuns = new Map<string, PlaybillRun>();
  private running = 0;
  private waiting: (() => void)[] = [];

  constructor(d: PlaybillDeps) {
    this.d = d;
    // A fetch talks to origin at length: it gets the long timeout.
    this.git = d.git ?? ((cwd, ...args) => (args[0] === "fetch" ? gitLong : git)(cwd, ...args));
  }

  /** A repo's playbill: kept for two minutes; `fresh` fetches origin and reads it again. */
  repo(entry: RepoEntry, fresh = false): Promise<PlaybillRepo> {
    const hit = this.kept.get(entry.name);
    if (hit && !fresh && Date.now() - hit.at < KEEP_MS) return hit.value;
    const value = this.slot(() => this.read(entry, fresh)).catch(
      (e): PlaybillRepo => ({ repo: entry.name, components: [], error: (e as Error).message, checkedAt: new Date().toISOString() }),
    );
    this.kept.set(entry.name, { at: Date.now(), value });
    return value;
  }

  /** At most a few repos read at once (each fetches from origin). */
  private async slot<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= AT_ONCE) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.running++;
    try {
      return await work();
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }

  /** Whether a stage (not the main line) has `ref`'s commit: is it, or comes after it. */
  private async inAnyStage(source: string, ref: string, points: PlaybillPoint[]): Promise<boolean> {
    for (const p of points) {
      if (p.kind === "main" || !p.ref) continue;
      if (p.ref === ref) return true;
      const has = await this.git(source, "merge-base", "--is-ancestor", ref, p.ref).then(
        () => true,
        () => false,
      );
      if (has) return true;
    }
    return false;
  }

  /**
   * Each shown tag's Actions run, so its chip opens the release or deploy rather than the tag: the tag's own run, else
   * the first of its release tags' (`candidates`) that has one.
   */
  private async attachRuns(slug: string, components: PlaybillComponent[], candidates: (tag: string) => string[]): Promise<void> {
    const lookup = this.d.tagRun;
    if (!lookup) return;
    const asked = new Map<string, Promise<PlaybillRun | undefined>>();
    const runOf = (tag: string) => {
      const key = `${slug} ${tag}`;
      const done = this.finishedRuns.get(key);
      if (done) return Promise.resolve(done);
      let p = asked.get(tag);
      if (!p) {
        p = lookup(slug, tag)
          .then((r) => {
            if (r?.status === "completed") this.finishedRuns.set(key, r);
            return r;
          })
          .catch(() => undefined);
        asked.set(tag, p);
      }
      return p;
    };
    const firstRun = async (tag: string | undefined) => {
      for (const t of tag ? candidates(tag) : []) {
        const run = await runOf(t);
        if (run) return run;
      }
      return undefined;
    };
    await Promise.all(
      components.flatMap((c) => [
        ...c.points.map(async (p) => {
          const run = await firstRun(pointTag(p));
          if (run) p.run = run;
        }),
        (async () => {
          const run = await firstRun(c.release?.tag);
          if (run && c.release) c.release.run = run;
        })(),
      ]),
    );
  }

  private async read(entry: RepoEntry, fresh: boolean): Promise<PlaybillRepo> {
    const source = entry.path;
    const checkedAt = new Date().toISOString();
    if (!existsSync(source)) return { repo: entry.name, components: [], error: `Its main checkout is not there (${source}).`, checkedAt };
    if (fresh || Date.now() - (this.fetchedAt.get(source) ?? 0) > FETCH_EVERY_MS) {
      this.fetchedAt.set(source, Date.now());
      // A tag that moved on origin makes the fetch fail after it fetched the rest: read what came.
      await this.git(source, "fetch", "--quiet", "--tags", "origin").catch(() => "");
    }
    const stages = this.d.stagesFor(entry.name);
    const mainLine = mainLineRef(source) ?? undefined;
    const slug = (await slugOf(source).catch(() => null)) ?? undefined;
    const base = { repo: entry.name, ...(slug ? { slug } : {}), ...(mainLine ? { mainLine } : {}), checkedAt };

    const tagLines = (await this.git(source, "for-each-ref", "--sort=-v:refname", "--format=%(refname:lstrip=2)%09%(creatordate:iso-strict)", "refs/tags").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split("\t") as [string, string]);
    const tagAt = new Map(tagLines);
    let ignore: string[] = [];
    try {
      ignore = this.d.ignored?.(entry.name, source) ?? [];
    } catch {
      // An unreadable ignore file: count every tag rather than show nothing.
    }
    const newest = newestTags(
      tagLines.map(([t]) => t),
      stages,
      ignore,
    );

    // What runs, where the repo says: its components mapped onto the tags' (cda_v1.457 deployed to test → cda).
    const report = await this.d.running?.(source).catch(() => null);
    const versions: RunningVersion[] = report?.versions.length ? await resolveRunning(source, report.versions).catch(() => report.versions) : [];
    const tagComponents = [...newest.keys()];
    const componentOf = (v: RunningVersion) => {
      const raw = v.tag ? (tagStage(v.tag, stages)?.component ?? componentOfTag(v.tag)) : undefined;
      // A deployment of cma_PROD,_v1.1 is cma's, not a second component's.
      const fromTag = raw === undefined ? undefined : (stageVariantOf(raw, new Set(tagComponents)) ?? raw);
      if (fromTag !== undefined && tagComponents.includes(fromTag)) return fromTag;
      if (tagComponents.includes(v.component)) return v.component;
      if (tagComponents.length === 1) return tagComponents[0];
      return fromTag ?? v.component;
    };
    const live = versions.filter((v) => !v.preMerge).map((v) => ({ v, component: componentOf(v) }));

    const envs = environmentStages(stages);
    for (const { v } of live) if (!envs.includes(v.env)) envs.push(v.env);
    const ordered = envs.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map((x) => x.e);
    const releaseStages = stages.map((s) => s.name).filter((s) => !ordered.includes(s));

    const names = [...new Set([...tagComponents, ...live.map((x) => x.component)])];
    if (!names.length) {
      const note = !stages.length
        ? "No release stages are set for it: set them in Configure (e.g. test = *_TEST_v*), or give it a running.sh."
        : `None of its tags match its release stages (${stages.map((s) => `${s.name} = ${s.pattern}`).join(", ")}).`;
      return { ...base, components: [], note };
    }

    const mainAt = mainLine ? await this.git(source, "log", "-1", "--format=%cI", mainLine).catch(() => "") : "";
    const mainSha = mainLine ? await this.git(source, "rev-parse", "--short", mainLine).catch(() => "") : "";
    const gapsSeen = new Map<string, Promise<Omit<PlaybillGap, "from" | "to">>>();
    const gap = (fromRef: string, toRef: string) => {
      const key = `${toRef}..${fromRef}`;
      let p = gapsSeen.get(key);
      if (!p) {
        p = (async () => {
          const [count, log] = await Promise.all([
            this.git(source, "rev-list", "--count", "--first-parent", key),
            this.git(source, "log", "--first-parent", `-n${GAP_LIMIT}`, LOG_FORMAT, key),
          ]);
          const changes = parseLog(log).map((c) => {
            const feature = this.d.featureOf?.(entry.name, c);
            return feature ? { ...c, feature } : c;
          });
          return { changes, total: Number(count) || changes.length };
        })();
        gapsSeen.set(key, p);
      }
      return p;
    };

    const components = await Promise.all(
      names.map(async (name): Promise<PlaybillComponent> => {
        const tags = newest.get(name);
        const points: PlaybillPoint[] = [
          { stage: "", kind: "main", ...(mainLine ? { version: mainSha || mainLine, ref: mainLine, from: "main" as const } : {}), ...(mainAt ? { at: mainAt } : {}) },
        ];
        for (const env of ordered) {
          const kind = stageKind(env);
          const run = live.find((x) => x.component === name && x.v.env === env)?.v;
          const ref = run ? (run.tag ?? run.commit) : undefined;
          if (run && ref) {
            points.push({ stage: env, kind, version: run.version, ref, from: "running", ...(run.at ?? tagAt.get(ref) ? { at: run.at ?? tagAt.get(ref) } : {}), ...(run.next ? { next: { version: run.next.version, state: run.next.state } } : {}) });
            continue;
          }
          const tag = tags?.get(env);
          points.push(tag ? { stage: env, kind, version: tag, ref: tag, from: "tag", ...(tagAt.get(tag) ? { at: tagAt.get(tag) } : {}) } : { stage: env, kind });
        }
        const releaseTag = releaseStages.map((s) => tags?.get(s)).find(Boolean);
        const gaps: PlaybillGap[] = [];
        for (let i = 1; i < points.length; i++) {
          const [a, b] = [points[i - 1], points[i]];
          const ends = { from: a.stage, to: b.stage };
          if (!a.ref || !b.ref) {
            const missing = !a.ref ? (a.stage ? `nothing found in ${a.stage}` : "no main line on origin") : `nothing found in ${b.stage}`;
            gaps.push({ ...ends, changes: [], total: 0, unknown: missing });
            continue;
          }
          try {
            gaps.push({ ...ends, ...(await gap(a.ref, b.ref)) });
          } catch (e) {
            gaps.push({ ...ends, changes: [], total: 0, unknown: (e as Error).message.split("\n")[0] });
          }
        }
        // The release is on stage once a stage has its commit: the same tag, a stage tag on its commit
        // (idp_TEST_v1.217 on idp_v1.217's), or anything after it.
        const releaseDeployed = releaseTag ? await this.inAnyStage(source, releaseTag, points) : false;
        const lastAt = [...(tags?.values() ?? [])].map((t) => tagAt.get(t) ?? "").sort().at(-1);
        return {
          name,
          points,
          ...(releaseTag ? { release: { tag: releaseTag, ...(tagAt.get(releaseTag) ? { at: tagAt.get(releaseTag) } : {}), ...(releaseDeployed ? { deployed: true as const } : {}) } } : {}),
          gaps,
          ...(isStale(lastAt || undefined) && !live.some((x) => x.component === name) ? { stale: true as const } : {}),
        };
      }),
    );
    if (slug) await this.attachRuns(slug, components, (tag) => [tag, ...siblingTags(tag, stages, releaseStages).filter((t) => tagAt.has(t))]);
    // Live components first, legacy prefixes last.
    components.sort((a, b) => Number(Boolean(a.stale)) - Number(Boolean(b.stale)));
    return { ...base, components };
  }
}
