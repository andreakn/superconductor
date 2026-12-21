// A repo's components, found in what it already has: release tags
// (<prefix>_v<number>), GitHub deployments (their ref is the tag), the tag
// filters of its release workflows (on.push.tags: 'cri_**') and the monikers
// its running.sh reports; plus an optional .devtools/components.json:
//
//   { "cri": ["CRI/**"], "301-1": { "paths": ["301-1/**"], "tags": { "test": "301-1_TEST_v", "prod": "301-1_PROD_v" } }, "*": ["shared/**"] }
//
// Which components a feature changes is suggested from its branch's changed
// files: the release workflows' on.push.paths (and the top folder they lie in),
// else the mapping file's paths; "*" marks shared code. GitHub deployments
// also say what is deployed where: the newest successful one per component
// and environment (shared/components.ts has the rules that need no git).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { areaOf, componentOfTag, componentOfTagFilter, componentOfWorkflow, isStale, rootComponents, stageVariantOf, suggestComponents } from "../../shared/components.ts";
import { stageKind } from "../../shared/stages.ts";
import type { ComponentSource, RepoComponent, RepoComponents, RunningVersion } from "../../shared/types.ts";
import { REPO_DIR } from "./config.ts";
import { mainLineRef, repoFile } from "./mainline.ts";
import { slugOf } from "./prdetails.ts";
import { git } from "./run.ts";

export const COMPONENTS_FILE = `${REPO_DIR}/components.json`;
const WORKFLOWS = ".github/workflows";

/**
 * A GitHub deployment: its environment, ref (a tag or branch), commit, when, and its latest status (SUCCESS, WAITING, FAILURE…).
 * `component`: for a deployment of a branch, the component the workflow that made it deploys (a tag's names its own).
 */
export type Deployment = { env: string; ref: string; commit: string; at: string; state: string; component?: string };

/** What .devtools/components.json says: each component's paths, shared paths ("*"), and per environment the tag prefix that marks a deploy. */
export type ComponentMapping = { areas: Record<string, string[]>; shared: string[]; envTags: Record<string, Record<string, string>> };

export function parseMapping(text: string): ComponentMapping | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: ComponentMapping = { areas: {}, shared: [], envTags: {} };
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    const paths = v && typeof v === "object" && !Array.isArray(v) ? strings((v as { paths?: unknown }).paths) : strings(v);
    if (name === "*") {
      out.shared.push(...paths);
      continue;
    }
    out.areas[name] = paths;
    const tags = v && typeof v === "object" && !Array.isArray(v) ? (v as { tags?: unknown }).tags : undefined;
    if (tags && typeof tags === "object" && !Array.isArray(tags)) {
      const envs = Object.fromEntries(Object.entries(tags as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && Boolean(e[1])));
      if (Object.keys(envs).length) out.envTags[name] = envs;
    }
  }
  return out;
}

/**
 * A workflow's push trigger: its tag filters and path filters. Just enough
 * YAML for `on: push: tags/paths` as block lists, flow lists or one value.
 */
export function parseWorkflowPush(text: string): { tags: string[]; paths: string[] } {
  const out = { tags: [] as string[], paths: [] as string[] };
  const stack: { indent: number; key: string }[] = [];
  const unquote = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, "$2");
  const add = (path: string[], items: string[]) => {
    if (path.length === 3 && path[0] === "on" && path[1] === "push" && (path[2] === "tags" || path[2] === "paths")) out[path[2]].push(...items.map(unquote).filter(Boolean));
  };
  const values = (v: string) => {
    const t = v.trim();
    if (!t) return [];
    if (t.startsWith("[")) return t.replace(/^\[|\]$/g, "").split(",");
    return [t];
  };
  for (const raw of text.split(/\r?\n/)) {
    const noComment = raw.replace(/(^|\s)#.*$/, "");
    if (!noComment.trim()) continue;
    const indent = noComment.length - noComment.trimStart().length;
    const line = noComment.trim();
    if (line.startsWith("- ") || line === "-") {
      // A list item may sit at its key's own indent (`paths:` then `- x` below it).
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
      add(
        stack.map((s) => s.key),
        [line.slice(1)],
      );
      continue;
    }
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const m = /^(['"]?)([^'":]+)\1\s*:(?:\s+(.*))?$/.exec(line);
    if (!m) continue;
    const key = m[2].trim() === "true" ? "on" : m[2].trim();
    stack.push({ indent, key });
    if (m[3]) add(
      stack.map((s) => s.key),
      values(m[3]),
    );
  }
  return out;
}

/**
 * The newest successful deployment per component and environment, with a newer one that has not succeeded (yet) as `next`.
 * Only test and prod environments say what runs: others (an `apps-registry` that records image pushes, say) are
 * left out, unless the repo has no test or prod environment at all (then its own names are all there is).
 * A dead environment is left out too: one whose newest successful deployment is older than STALE_DAYS, while the
 * repo has another live environment of the same kind (an old `staging` beside a live `test`, a `cma_Prod` beside `prod`).
 */
export function deployedVersions(deployments: Deployment[], now = Date.now()): RunningVersion[] {
  const ok = new Set(["SUCCESS", "ACTIVE", "INACTIVE"]);
  // A dry run (prod-dry-run) deploys nothing.
  const runs = (env: string) => stageKind(env) !== "release" && !/dry-?run/i.test(env);
  const onlyRuns = deployments.some((d) => runs(d.env));
  const lastOk = new Map<string, string>();
  for (const d of deployments) if (ok.has(d.state) && d.at > (lastOk.get(d.env) ?? "")) lastOk.set(d.env, d.at);
  const live = new Set<string>();
  for (const [env, at] of lastOk) if (!isStale(at, now)) live.add(stageKind(env));
  const dead = (env: string) => {
    const at = lastOk.get(env);
    return at !== undefined && isStale(at, now) && live.has(stageKind(env));
  };
  const sorted = deployments.filter((d) => (!onlyRuns || runs(d.env)) && !dead(d.env)).sort((a, b) => b.at.localeCompare(a.at));
  const done = new Set<string>();
  const next = new Map<string, NonNullable<RunningVersion["next"]>>();
  const out: RunningVersion[] = [];
  for (const d of sorted) {
    const v = deploymentVersion(d);
    if (!v) continue;
    const key = `${v.component}\0${d.env}`;
    if (done.has(key)) continue;
    if (ok.has(d.state)) {
      done.add(key);
      const n = next.get(key);
      out.push({ component: v.component, env: d.env, version: v.version, ...(v.commit ? { commit: v.commit } : {}), source: "deployment", at: d.at, ...(n ? { next: n } : {}) });
    } else if (!next.has(key)) next.set(key, { version: v.version, state: d.state, at: d.at });
  }
  return out;
}

/**
 * A deployment's component and version: a tag's (cri_v1.138), else, for a branch its workflow deploys for a component
 * (`component`), the branch at its commit (master@b3ddcfb); undefined when it says neither.
 */
export function deploymentVersion(d: Deployment): { component: string; version: string; commit?: string } | undefined {
  const tagged = componentOfTag(d.ref);
  if (tagged) return { component: tagged, version: d.ref };
  if (d.component && d.commit) return { component: d.component, version: `${d.ref}@${d.commit.slice(0, 7)}`, commit: d.commit };
  return undefined;
}

/** Versions from tags that mark a deploy (the mapping's per-environment prefixes): the newest such tag per component and environment. */
export function envTagVersions(tags: { name: string; at: string }[], envTags: ComponentMapping["envTags"]): RunningVersion[] {
  const out: RunningVersion[] = [];
  for (const [component, envs] of Object.entries(envTags)) {
    for (const [env, prefix] of Object.entries(envs)) {
      const newest = tags.filter((t) => t.name.startsWith(prefix) && /^\d/.test(t.name.slice(prefix.length))).sort((a, b) => b.at.localeCompare(a.at))[0];
      if (newest) out.push({ component, env, version: newest.name, source: "deployment", at: newest.at });
    }
  }
  return out;
}

/** running.sh's versions, then the deployments' for components and environments it does not report (a "" component covers the whole repo). */
export function withDeployments<T extends { versions: RunningVersion[]; error?: string }>(report: T | null | undefined, deployed: RunningVersion[]): { versions: RunningVersion[]; error?: string } | null {
  if (!deployed.length) return report ?? null;
  const versions = report?.versions ?? [];
  const covered = (d: RunningVersion) => versions.some((v) => v.env === d.env && (v.component === d.component || v.component === ""));
  return { versions: [...versions, ...deployed.filter((d) => !covered(d))], ...(report?.error ? { error: report.error } : {}) };
}

/** What discovery found, before anyone chose: everything but who chose and what is tracked. */
export type Discovered = Omit<RepoComponents, "by" | "tracked"> & { envTags: ComponentMapping["envTags"] };

type Gh = (args: string[], cwd: string) => Promise<string>;

const DEPLOYMENTS_QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    deployments(first: 100, after: $after, orderBy: { field: CREATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes { environment createdAt commitOid ref { name prefix } latestStatus { state logUrl } }
    }
  }
}`;

type RawDeployment = {
  environment?: string;
  createdAt?: string;
  commitOid?: string;
  ref?: { name?: string; prefix?: string } | null;
  latestStatus?: { state?: string; logUrl?: string | null } | null;
};

/** The Actions run a deployment status's log is in (…/actions/runs/123/job/456 → …/actions/runs/123). */
export const runUrlOf = (logUrl: string | null | undefined): string | undefined => /^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+)(?:\/|$)/.exec(logUrl ?? "")?.[1];

/** How many runs one GraphQL query looks up. */
const RUNS_AT_ONCE = 50;

export class Components {
  private gh: Gh;
  private now: () => number;
  private tagCache = new Map<string, { at: number; value: Promise<{ name: string; at: string }[]> }>();
  private deployCache = new Map<string, { at: number; value: Promise<Deployment[]> }>();
  private changedCache = new Map<string, Promise<string[]>>();
  /** Per Actions run URL, its workflow file (null: GitHub does not say); a run's workflow never changes. */
  private runFiles = new Map<string, string | null>();

  constructor(gh: Gh, now: () => number = Date.now) {
    this.gh = gh;
    this.now = now;
  }

  /** The repo's tags with their dates (2 minutes). */
  tags(source: string, fresh = false): Promise<{ name: string; at: string }[]> {
    const hit = this.tagCache.get(source);
    if (hit && !fresh && this.now() - hit.at < 120_000) return hit.value;
    const value = git(source, "for-each-ref", "--format=%(refname:short)%09%(creatordate:iso-strict)", "refs/tags")
      .then((out) =>
        out
          .split("\n")
          .filter(Boolean)
          .map((l) => {
            const [name, at] = l.split("\t");
            return { name, at: at ?? "" };
          }),
      )
      .catch(() => []);
    this.tagCache.set(source, { at: this.now(), value });
    return value;
  }

  /** The repo's latest 200 GitHub deployments (5 minutes; none when it is not on GitHub or gh cannot tell). */
  deployments(source: string, fresh = false): Promise<Deployment[]> {
    const hit = this.deployCache.get(source);
    if (hit && !fresh && this.now() - hit.at < 300_000) return hit.value;
    const value = this.fetchDeployments(source).catch(() => [] as Deployment[]);
    this.deployCache.set(source, { at: this.now(), value });
    return value;
  }

  private async fetchDeployments(source: string): Promise<Deployment[]> {
    const slug = await slugOf(source);
    if (!slug) return [];
    const [owner, name] = slug.split("/");
    const out: (Deployment & { run?: string })[] = [];
    let after: string | undefined;
    for (let page = 0; page < 2; page++) {
      const args = ["api", "graphql", "-f", `query=${DEPLOYMENTS_QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, ...(after ? ["-f", `after=${after}`] : [])];
      const raw = JSON.parse(await this.gh(args, source)) as { data?: { repository?: { deployments?: { pageInfo?: { hasNextPage?: boolean; endCursor?: string }; nodes?: RawDeployment[] } } } };
      const d = raw.data?.repository?.deployments;
      for (const n of d?.nodes ?? []) {
        if (!n.environment || !n.ref?.name || !n.createdAt) continue;
        // A deployment of a branch (master, deployed to test on every push) has no tag to name its component: its run's workflow does.
        const run = n.ref.prefix === "refs/heads/" ? runUrlOf(n.latestStatus?.logUrl) : undefined;
        out.push({ env: n.environment, ref: n.ref.name, commit: n.commitOid ?? "", at: n.createdAt, state: n.latestStatus?.state ?? "UNKNOWN", ...(run ? { run } : {}) });
      }
      if (!d?.pageInfo?.hasNextPage || !d.pageInfo.endCursor) break;
      after = d.pageInfo.endCursor;
    }
    const runs = [...new Set(out.flatMap((d) => (d.run ? [d.run] : [])))];
    if (runs.length) {
      await this.lookUpRuns(source, runs).catch(() => undefined);
      const [workflows, tags] = await Promise.all([this.workflowFiles(source).catch(() => []), this.tags(source)]);
      const known = [...new Set([...tags.map((t) => componentOfTag(t.name)), ...workflows.flatMap((w) => w.tags.map(componentOfTagFilter))].filter((x): x is string => Boolean(x)))];
      const byFile = new Map<string, string | undefined>();
      for (const d of out) {
        const file = d.run ? this.runFiles.get(d.run) : undefined;
        if (!file) continue;
        if (!byFile.has(file)) byFile.set(file, componentOfWorkflow(file, workflows, known));
        const component = byFile.get(file);
        if (component) d.component = component;
      }
    }
    return out.map(({ run: _run, ...d }) => d);
  }

  /** Each run's workflow file, from GitHub, for the runs not looked up before (a few at a time, in one query each). */
  private async lookUpRuns(source: string, runs: string[]): Promise<void> {
    const todo = runs.filter((r) => !this.runFiles.has(r));
    for (let i = 0; i < todo.length; i += RUNS_AT_ONCE) {
      const batch = todo.slice(i, i + RUNS_AT_ONCE);
      // The URLs are checked by runUrlOf (github.com, owner, name, digits): safe inside the query.
      const query = `query { ${batch.map((u, j) => `r${j}: resource(url: "${u}") { ... on WorkflowRun { file { path } } }`).join(" ")} }`;
      const raw = JSON.parse(await this.gh(["api", "graphql", "-f", `query=${query}`], source)) as { data?: Record<string, { file?: { path?: string } | null } | null> };
      batch.forEach((u, j) => this.runFiles.set(u, raw.data?.[`r${j}`]?.file?.path ?? null));
    }
  }

  /** The release workflows' push triggers, on the main line (else the main checkout). */
  async workflows(source: string): Promise<{ tags: string[]; paths: string[] }[]> {
    return (await this.workflowFiles(source)).filter((w) => w.tags.length).map(({ tags, paths }) => ({ tags, paths }));
  }

  /** Every workflow's file (.github/workflows/x.yml) and push triggers, on the main line (else the main checkout). */
  async workflowFiles(source: string): Promise<{ file: string; tags: string[]; paths: string[] }[]> {
    const ref = mainLineRef(source);
    let files: string[] = [];
    if (ref) files = (await git(source, "ls-tree", "--name-only", `${ref}:${WORKFLOWS}`).catch(() => "")).split("\n").filter(Boolean);
    if (!files.length && existsSync(join(source, WORKFLOWS))) files = readdirSync(join(source, WORKFLOWS));
    return files
      .filter((f) => /\.ya?ml$/i.test(f))
      .flatMap((f) => {
        const text = repoFile(source, `${WORKFLOWS}/${f}`)?.text;
        return text ? [{ file: `${WORKFLOWS}/${f}`, ...parseWorkflowPush(text) }] : [];
      });
  }

  /** The mapping file: the feature's own copy when it has one, else the main line's. */
  mapping(source: string, worktree?: string): ComponentMapping | null {
    const own = worktree && existsSync(join(worktree, COMPONENTS_FILE)) ? readFileSync(join(worktree, COMPONENTS_FILE), "utf8") : null;
    const text = own ?? repoFile(source, COMPONENTS_FILE)?.text;
    return text ? parseMapping(text) : null;
  }

  /**
   * The files the feature changed: once merged, what its merge (or squash)
   * commit brought in over its first parent; before, what the branch's commits
   * changed since it left `baseRef` (cached per commit).
   */
  async changedFiles(worktree: string, baseRef: string, mergeCommit?: string): Promise<string[]> {
    const head = mergeCommit ?? (await git(worktree, "rev-parse", "HEAD").catch(() => ""));
    if (!head) return [];
    const key = `${worktree}\0${baseRef}\0${head}\0${mergeCommit ? "merged" : ""}`;
    let hit = this.changedCache.get(key);
    if (!hit) {
      hit = (async () => {
        const base = mergeCommit ? `${mergeCommit}^1` : await git(worktree, "merge-base", "HEAD", baseRef).catch(() => "");
        if (!base || base === head) return [];
        return (await git(worktree, "diff", "--name-only", base, head).catch(() => "")).split("\n").filter(Boolean);
      })();
      if (this.changedCache.size > 200) this.changedCache.clear();
      this.changedCache.set(key, hit);
    }
    return hit;
  }

  /** A repo's components and the suggestion from a feature's changed files; null when it has none. */
  async discover(r: { source: string; path: string; baseRef: string }, running: string[], deployments: Deployment[], fresh = false, mergeCommit?: string): Promise<Discovered | null> {
    const [tags, workflows, changed] = await Promise.all([this.tags(r.source, fresh), this.workflows(r.source).catch(() => []), this.changedFiles(r.path, r.baseRef, mergeCommit)]);
    const mapping = this.mapping(r.source, r.path);
    const found = new Map<string, { sources: Set<ComponentSource>; lastAt?: string }>();
    const see = (name: string | undefined, source: ComponentSource, at?: string) => {
      if (!name) return;
      const c = found.get(name) ?? { sources: new Set<ComponentSource>() };
      c.sources.add(source);
      if (at && (!c.lastAt || at > c.lastAt)) c.lastAt = at;
      found.set(name, c);
    };
    // A tag or deployment of cma_TEST_v1.5, cma_PROD,_v1.132 counts for cma when the repo has that root.
    const deployed = deployments.map((d) => deploymentVersion(d)?.component);
    const tagged = [...tags.map((t) => componentOfTag(t.name)), ...deployed].filter((n): n is string => Boolean(n));
    const roots = rootComponents([...tagged, ...running]);
    const rootOf = (name: string | undefined) => (name ? (stageVariantOf(name, roots) ?? name) : undefined);
    for (const t of tags) see(rootOf(componentOfTag(t.name)), "tag", t.at);
    deployments.forEach((d, i) => see(rootOf(deployed[i]), "deployment", d.at));
    for (const m of running) see(m, "running");
    const areas: Record<string, string[]> = {};
    for (const w of workflows) {
      const names = [...new Set(w.tags.map(componentOfTagFilter).filter((x): x is string => Boolean(x)))];
      for (const n of names) {
        see(n, "workflow");
        if (w.paths.length) areas[n] = [...new Set([...(areas[n] ?? []), ...areaOf(w.paths)])];
      }
    }
    for (const [n, paths] of Object.entries(mapping?.areas ?? {})) {
      see(n, "mapping");
      if (paths.length) areas[n] = areaOf(paths);
    }
    if (!found.size) return null;
    const now = this.now();
    const all: RepoComponent[] = [...found.entries()]
      .map(([name, c]) => {
        // A component its workflows, the mapping file or running.sh still name is current, however old its last tag.
        const current = c.sources.has("workflow") || c.sources.has("mapping") || c.sources.has("running");
        return { name, sources: [...c.sources].sort(), ...(c.lastAt ? { lastAt: c.lastAt } : {}), ...(!current && isStale(c.lastAt, now) ? { stale: true as const } : {}) };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const fresh_ = all.filter((c) => !c.stale).map((c) => c.name);
    const s = suggestComponents(changed, areas, mapping?.shared ?? [], fresh_);
    return { all, suggested: s.suggested, shared: s.shared, changed: changed.length, unmatched: s.unmatched, envTags: mapping?.envTags ?? {} };
  }
}
