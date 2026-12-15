// Release stages as text, for the settings: one "name = pattern" per line.
import type { ReleaseStage, Running, RunningVersion } from "./types.ts";

/** "release = *_v*" lines → stages; blank lines and # comments are skipped. */
export function parseStages(text: string): ReleaseStage[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .flatMap((l) => {
      const m = l.match(/^([^=]+?)\s*=\s*(\S+)$/);
      return m ? [{ name: m[1], pattern: m[2] }] : [];
    });
}

export const formatStages = (stages: ReleaseStage[] | undefined) => (stages ?? []).map((s) => `${s.name} = ${s.pattern}`).join("\n");

/** An example to start from: a release tag, then tags marking deploys to test and prod. */
export const EXAMPLE_STAGES = "release = *_v*\ntest = *_TEST_v*\nprod = *_PROD_v*";

/** The running versions that matter: of the chosen components (all when none are chosen). */
export function relevantVersions(running: Running | undefined, components?: string[]): RunningVersion[] {
  const all = running?.versions ?? [];
  return components?.length ? all.filter((v) => !v.component || components.includes(v.component)) : all;
}

/** True when running.sh could not tell everything (it failed, or timed out): what it, or the deployments, report is then last-known data, not confirmed. */
export const isUncertain = (running: Running | undefined): boolean => Boolean(running?.error);

type ProgressRepo = { name: string; stages?: string[]; release?: { stage: string; tags: string[] }[]; running?: Running; components?: string[] };

/**
 * How far a feature has shipped, per stage (an environment): of the repos
 * tracked for it, how many have it. A repo whose running.sh reports the
 * environment (or its GitHub deployments) has it when every component that
 * matters runs a release with the change; other repos have it once tagged. `pending`: tagged, but not
 * running yet (an approval, pods that do not start). Stages in the order the
 * repos list them, then environments only running.sh knows.
 */
export function deployProgress(repos: ProgressRepo[]) {
  const names: string[] = [];
  for (const r of repos) for (const s of r.stages ?? []) if (!names.includes(s)) names.push(s);
  // A pre-merge build says nothing about the merged change: it neither counts nor adds a stage.
  const counted = (r: ProgressRepo) => relevantVersions(r.running, r.components).filter((v) => !v.preMerge);
  for (const r of repos) for (const v of counted(r)) if (!names.includes(v.env)) names.push(v.env);
  return names.map((stage) => {
    const states = repos.flatMap((r): { name: string; tagged: boolean; running?: boolean; uncertain?: boolean; done: boolean }[] => {
      const live = counted(r).filter((v) => v.env === stage);
      if (!r.stages?.includes(stage) && !live.length) return [];
      const tagged = Boolean(r.release?.some((x) => x.stage === stage && x.tags.length > 0));
      let running = live.length ? live.every((v) => v.contains === true) : undefined;
      // A tracked component nothing is known of in this environment: unknown, not deployed (nor "not deployed").
      if (running === true && r.components?.length && !live.some((v) => v.component === "") && r.components.some((c) => !live.some((v) => v.component === c))) running = undefined;
      // A failed running.sh confirms nothing: the stage is neither "running" nor done (a tag alone does not say it runs).
      if (live.length && isUncertain(r.running)) return [{ name: r.name, tagged, uncertain: true, done: false }];
      return [{ name: r.name, tagged, ...(running !== undefined ? { running } : {}), done: running ?? tagged }];
    });
    return {
      stage,
      total: states.length,
      done: states.filter((s) => s.done).length,
      pending: states.filter((s) => s.running === false && s.tagged).length,
      repos: states,
    };
  });
}

/**
 * The stages someone has reached, with each one's place among all of them
 * (`index`, so a stage keeps its colour when an earlier one is hidden): a
 * stage shows once one of its repos is there or tagged for it (a deploy
 * started). None reached: nothing to show.
 */
export function reachedStages<P extends { repos: { done: boolean; tagged: boolean }[] }>(progress: P[]): (P & { index: number })[] {
  return progress.map((p, index) => ({ ...p, index })).filter((p) => p.repos.some((r) => r.done || r.tagged));
}

/** An emoji for a stage, by its name: 🚀 production, 🧪 a test environment, 🏷 a release (or anything else). */
/** What a stage is, by its name: production, a test environment, or a release (anything else). */
export function stageKind(stage: string): "prod" | "test" | "release" {
  if (/prod|live/i.test(stage) && !/preprod/i.test(stage)) return "prod";
  if (/test|stag|qa|uat|dev|preprod/i.test(stage)) return "test";
  return "release";
}

/** An emoji for a stage: 🎭 on stage (production), 🎧 in rehearsal (a test environment), 🎼 recorded (a release, or anything else). */
export function stageEmoji(stage: string): string {
  return { prod: "🎭", test: "🎧", release: "🎼" }[stageKind(stage)];
}

/** What reaching a stage means, in words: "premiered in prod", "in rehearsal in test", "recorded (release)". */
export function stageReached(stage: string): string {
  return { prod: `premiered in ${stage}`, test: `in rehearsal in ${stage}`, release: `recorded (${stage})` }[stageKind(stage)];
}

/**
 * How far one repo's change has got: the furthest stage it has reached (by
 * tags, or by what runs where it has a running.sh), and a line per stage for
 * a tooltip ("test ✓", "prod – tagged, not running yet").
 */
export function repoDeploy(repo: ProgressRepo): { reached?: string; lines: string[] } {
  const progress = deployProgress([repo]);
  let reached: string | undefined;
  const lines = progress.map((p) => {
    const r = p.repos[0];
    if (r?.done) reached = p.stage;
    const tags = repo.release?.find((x) => x.stage === p.stage)?.tags ?? [];
    const state = r?.uncertain ? "? could not confirm what runs here" : r?.done ? "✓" : r?.tagged && r.running === false ? "– tagged, not running yet" : "–";
    return `${stageEmoji(p.stage)} ${p.stage} ${state}${tags.length ? ` (${tags.join(", ")})` : ""}`;
  });
  return { ...(reached ? { reached } : {}), lines };
}

/**
 * Whether a tag is on the ignore list: itself, or a stage tag derived from an ignored root
 * (cla_v49.4 ignored also rules out cla_TEST_v49.4 and cla_PROD_v49.4).
 */
export function isIgnoredTag(tag: string, ignore: readonly string[]): boolean {
  if (!ignore.length) return false;
  if (ignore.includes(tag)) return true;
  const m = /^(.+)_(?:TEST|PROD|STAGING|QA)_v(.+)$/i.exec(tag);
  return Boolean(m) && ignore.includes(`${m![1]}_v${m![2]}`);
}
