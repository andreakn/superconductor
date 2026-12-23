// A feature at a glance: per repo what its agent reported, its local git
// state, its PR (one GraphQL call per feature) and its Jira subtask (one search
// per feature). GitHub and Jira answers are cached 60 s.
import type { Feature, FeatureJira, FeatureOverview, FeatureRepo, JiraStatus, ReleaseStage, ReleaseStrategy, RepoComponents, Running, RunningVersion, StageRelease } from "../../shared/types.ts";
import { stageKind } from "../../shared/stages.ts";
import { readDocs } from "./docs.ts";
import { isAncestor, refExists, shortBranch } from "./git.ts";
import { releasesOf } from "./releases.ts";
import { resolveRunning } from "./running.ts";
import { type Components, deployedVersions, envTagVersions, withDeployments } from "./components.ts";
import { trackedComponents } from "../../shared/components.ts";
import { git } from "./run.ts";
import { type GitHub, remoteBranch } from "./github.ts";
import type { Jira } from "./jira.ts";
import { type PrDetailsCache, slugOf } from "./prdetails.ts";

export type OverviewDeps = {
  github: GitHub;
  prs: PrDetailsCache;
  /** The Jira client of a line (its own, or the general one). */
  jira: (line?: string) => Jira | null;
  jiraOf: (featureId: string) => FeatureJira;
  /** Called when a worktree is on another branch than the one recorded (switched by an agent or by hand). */
  onBranch?: (featureId: string, repo: string, branch: string) => void;
  /** A repo's release tag stages (none: releases are not tracked). */
  stagesFor?: (repo: string) => ReleaseStage[];
  /** How a repo's releases are made (its config, else the repo's own). */
  strategyFor?: (r: FeatureRepo) => ReleaseStrategy | undefined;
  /** What a repo's .devtools/running.sh reports (null: it has none). Cached by the caller. */
  running?: (source: string, fresh: boolean, feature?: { worktree: string; baseRef: string }) => Promise<Running | null>;
  /** A repo's components (tags, deployments, workflows) and its GitHub deployments. */
  components?: Components;
};

const jiraCache = new Map<string, { at: number; value: Promise<Record<string, JiraStatus>> }>();
/** Issues whose status was just changed from here, until when Jira's search (which lags behind a move) is not trusted on them. */
const jiraJustMoved = new Map<string, number>();
const SEARCH_LAG_MS = 60_000;
/** An issue's status was changed from here: what was read before is dropped, and for a while it is read by itself. */
export function jiraMoved(key: string, now = Date.now()): void {
  jiraCache.clear();
  for (const [k, until] of jiraJustMoved) if (until <= now) jiraJustMoved.delete(k);
  jiraJustMoved.set(key, now + SEARCH_LAG_MS);
}

function jiraStatuses(j: Jira, keys: string[], fresh: boolean, line = ""): Promise<Record<string, JiraStatus>> {
  // Per line too: two lines' Jira sites can have the same keys.
  const key = `${line}:${[...keys].sort().join(",")}`;
  const hit = jiraCache.get(key);
  if (hit && !fresh && Date.now() - hit.at < 60_000) return hit.value;
  const lagging = keys.filter((k) => (jiraJustMoved.get(k) ?? 0) > Date.now());
  if (lagging.length) {
    // Not kept. An issue that cannot be read by itself shows as the search has it.
    const own = Promise.all(lagging.map((k) => j.statusNow(k).catch(() => null)));
    return Promise.all([j.statuses(keys), own]).then(([all, now]) => ({ ...all, ...Object.fromEntries(now.flatMap((s) => (s ? [[s.key, s]] : []))) }));
  }
  const value = j.statuses(keys);
  jiraCache.set(key, { at: Date.now(), value });
  value.catch(() => jiraCache.delete(key));
  return value;
}

export async function featureOverview(f: Feature, d: OverviewDeps, fresh = false): Promise<FeatureOverview> {
  const docs = readDocs(f.folder, f.repos.map((r) => r.name));
  const reported: Record<string, (typeof docs.log)[number]> = {};
  for (const e of docs.log) if (e.status) reported[e.from] = e;
  const errors: string[] = [];

  const live = !f.archived;
  const [locals, slugs] = await Promise.all([
    Promise.all(f.repos.map((r) => (live ? d.github.branchStatus(r.path, r.baseRef).catch(() => null) : null))),
    Promise.all(f.repos.map((r) => slugOf(r.source))),
  ]);
  // PRs are looked up by the branch checked out now, not the one Superconductor made the worktree with,
  // and by the name it was pushed under (a remote name with the Jira key in it, say).
  const branches = f.repos.map((r, i) => locals[i]?.head ?? r.branch);
  f.repos.forEach((r, i) => branches[i] !== r.branch && d.onBranch?.(f.id, r.name, branches[i]));
  const heads = f.repos.map((_, i) => remoteBranch(locals[i]?.upstream) ?? branches[i]);
  const queries = f.repos.flatMap((r, i) => (slugs[i] ? [{ repo: r.name, slug: slugs[i]!, branch: heads[i] }] : []));
  const prs = await d.prs.get(queries, fresh).catch((e: Error) => ({ prs: {}, error: e.message }) as { prs: Record<string, never>; error?: string });
  if (prs.error) errors.push(`GitHub: ${prs.error}`);

  const links = d.jiraOf(f.id);
  const keys = [links.task, ...Object.values(links.subtasks)].filter(Boolean) as string[];
  let statuses: Record<string, JiraStatus> = {};
  const j = keys.length ? d.jira(f.line) : null;
  if (j) statuses = await jiraStatuses(j, keys, fresh, f.line).catch((e: Error) => (errors.push(e.message), {}));
  const jiraFor = (key?: string) => (key ? (statuses[key] ?? { key }) : undefined);

  // Merged PRs: the lowest release tags carrying the merge commit (read from the main checkout's tags).
  const releases = await Promise.all(
    f.repos.map(async (r) => {
      const pr = prs.prs[r.name];
      const stages = d.stagesFor?.(r.name) ?? [];
      if (!pr || pr.state !== "MERGED" || !pr.mergeCommit || !stages.length) return undefined;
      return releasesOf(r.source, pr.mergeCommit, stages).catch(() => undefined);
    }),
  );

  // What runs where: running.sh, else the newest successful GitHub deployment per component and
  // environment; and the repo's components, with the suggestion from the changed files.
  const live_ = await Promise.all(
    f.repos.map(async (r, i): Promise<{ running?: Running; info?: RepoComponents }> => {
      const [report, deployments] = await Promise.all([
        d.running?.(r.source, fresh, { worktree: r.path, baseRef: r.baseRef }).catch(() => null) ?? null,
        live && d.components ? d.components.deployments(r.source, fresh) : Promise.resolve([]),
      ]);
      const pr = prs.prs[r.name];
      const merge = pr?.state === "MERGED" ? pr.mergeCommit : undefined;
      const monikers = [...new Set((report?.versions ?? []).map((v) => v.component).filter(Boolean))];
      const found = live && d.components ? await d.components.discover(r, monikers, deployments, fresh, merge).catch(() => null) : null;
      const envTags = found && Object.keys(found.envTags).length ? envTagVersions(await d.components!.tags(r.source), found.envTags) : [];
      // Before the merge, a build of the branch (a tag cut from it, a deployment of the branch itself) shows as a pre-merge build.
      const head = live && !merge && (locals[i]?.aheadBase ?? 0) > 0 ? await git(r.path, "rev-parse", "HEAD").catch(() => "") : "";
      const branchDeploys: RunningVersion[] = [];
      if (head) {
        const seen = new Set<string>();
        for (const x of [...deployments].sort((a, b) => b.at.localeCompare(a.at))) {
          if (x.ref !== heads[i] || seen.has(x.env) || !["SUCCESS", "ACTIVE", "INACTIVE"].includes(x.state)) continue;
          seen.add(x.env);
          const contains = await git(r.source, "merge-base", "--is-ancestor", head, x.commit).then(
            () => true,
            () => false,
          );
          branchDeploys.push({ component: "", env: x.env, version: `${x.ref}@${x.commit.slice(0, 7)}`, commit: x.commit, contains, source: "deployment", at: x.at, preMerge: true });
        }
      }
      // The branch's own deployments are its pre-merge builds above, not what the component runs.
      const merged = withDeployments(report, [...deployedVersions(head ? deployments.filter((x) => x.ref !== heads[i]) : deployments), ...envTags]);
      let running: Running | undefined;
      if (merged) {
        let versions = await resolveRunning(r.source, merged.versions, merge ?? (head || undefined)).catch(() => merged.versions);
        if (!merge && head) versions = versions.map((v) => (v.contains === undefined ? v : { ...v, preMerge: true as const }));
        running = { versions: [...versions, ...branchDeploys], ...(merged.error ? { error: merged.error } : {}) };
      }
      let info: RepoComponents | undefined;
      if (found) {
        const { envTags: _e, ...rest } = found;
        const several = found.all.length > 1;
        info = { ...rest, ...trackedComponents(f.components?.[r.name], f.componentsBy?.[r.name], several ? found.suggested : []) };
      }
      return { ...(running ? { running } : {}), ...(info ? { info } : {}) };
    }),
  );
  const running = live_.map((x) => x.running);
  const tracked = (i: number) => {
    const info = live_[i].info;
    const list = info ? info.tracked : f.components?.[f.repos[i].name];
    return list?.length ? list : undefined;
  };

  // Started from a tag, PRs into a branch other than the default: whether the work is in the default
  // branch yet (refs as the branch status's fetch left them). Once the PR merged, its merge commit must
  // be there; before, the target itself. A target gone from origin has nothing left to merge back.
  const mergedBack = await Promise.all(
    f.repos.map(async (r): Promise<boolean | undefined> => {
      const t = r.fromTag;
      if (!live || !t || shortBranch(t.defaultBase) === t.target) return undefined;
      const pr = prs.prs[r.name];
      if (pr?.state === "MERGED" && pr.mergeCommit) return isAncestor(r.source, pr.mergeCommit, t.defaultBase);
      if (!(await refExists(r.source, `refs/remotes/origin/${t.target}`))) return true;
      return isAncestor(r.source, `origin/${t.target}`, t.defaultBase);
    }),
  );

  // Repos where every merge is a release: merged means released and in test (the stages up to the first test-like one).
  const strategies = f.repos.map((r) => d.strategyFor?.(r));
  const merged = (i: number) => {
    const pr = prs.prs[f.repos[i].name];
    return pr?.state === "MERGED" ? pr : undefined;
  };
  const stageNames = (i: number) => {
    const names = (d.stagesFor?.(f.repos[i].name) ?? []).map((s) => s.name);
    return names.length ? names : strategies[i] === "merge" ? ["test"] : [];
  };
  const releaseOf = (i: number): StageRelease[] | undefined => {
    const tagged = releases[i];
    const pr = merged(i);
    if (strategies[i] !== "merge" || !pr) return tagged;
    const names = stageNames(i);
    const upTo = names.findIndex((n) => stageKind(n) === "test");
    const byMerge = new Set(names.slice(0, upTo >= 0 ? upTo + 1 : 1));
    return names.map((stage) => {
      const tags = tagged?.find((x) => x.stage === stage)?.tags ?? [];
      return { stage, tags: tags.length || !byMerge.has(stage) ? tags : [`merged #${pr.number}`] };
    });
  };

  return {
    id: f.id,
    progress: docs.progress,
    todosOpen: docs.todos.filter((t) => !t.done).length,
    task: jiraFor(links.task),
    repos: f.repos.map((r, i) => {
      const b = locals[i];
      return {
        name: r.name,
        branch: branches[i],
        reported: reported[r.name],
        local: b ? { uncommitted: b.uncommitted, ahead: b.ahead, aheadBase: b.aheadBase ?? 0, behindBase: b.behindBase, pushed: Boolean(b.upstream), ...(b.upstream ? { upstream: remoteBranch(b.upstream) ?? b.upstream } : {}) } : undefined,
        pr: slugs[i] ? (r.name in prs.prs ? prs.prs[r.name] : undefined) : undefined,
        jira: jiraFor(links.subtasks[r.name]),
        ...(releaseOf(i) ? { release: releaseOf(i) } : {}),
        ...(stageNames(i).length ? { stages: stageNames(i) } : {}),
        ...(strategies[i] ? { strategy: strategies[i] } : {}),
        ...(running[i] ? { running: running[i] } : {}),
        ...(tracked(i) ? { components: tracked(i) } : {}),
        ...(live_[i].info ? { componentInfo: live_[i].info } : {}),
        ...(mergedBack[i] !== undefined ? { mergedBack: mergedBack[i] } : {}),
      };
    }),
    errors,
  };
}
