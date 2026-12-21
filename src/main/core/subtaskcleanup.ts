// Clean up empty subtasks (Configure → Jira): the subtasks Superconductor made in the old flow, before
// DECISIONS 305 moved making them to PR time, that never got a PR. Only Superconductor's own record counts:
// the "<repo>: <KEY>" lines of jira.txt in live and archived feature folders; a task's other subtasks (made
// by people) are never candidates. GitHub decides "never got a PR", Jira what is done already.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DroppedRepo, EmptySubtask, Feature, FeatureJira, JiraStatus, SubtaskCloseOutcome } from "../../shared/types.ts";
import { readFeatureJira } from "./jira.ts";

/** A feature as the cleanup needs it: live (from the state) or archived (from its feature.json, in its archive folder). */
export type CleanupFeature = {
  name: string;
  title?: string;
  line?: string;
  folder: string;
  archived: boolean;
  repos: { name: string; branch: string; path?: string; source?: string }[];
  dropped?: Pick<DroppedRepo, "name" | "branch" | "source">[];
};

/** One subtask of Superconductor's record, with where to ask GitHub about it. */
export type SubtaskEntry = { key: string; repo: string; feature: CleanupFeature; branch?: string; cwd?: string };

export type FindDeps = {
  features: () => CleanupFeature[];
  /** A configured repo's main checkout, by name. */
  checkout: (repo: string) => string | undefined;
  /** Is there any PR (any state) for this branch, or one that mentions the key? Throws when it cannot tell (the message says why). */
  hasPr: (cwd: string, branch: string | undefined, key: string) => Promise<boolean>;
  /** The Jira for a feature's line (its own, or the general one); null when it is not set up. */
  jira: (line?: string) => { statuses(keys: string[]): Promise<Record<string, JiraStatus>> } | null;
  readJira?: (folder: string) => FeatureJira;
  exists?: (path: string) => boolean;
};

export type CloseDeps = Pick<FindDeps, "features" | "readJira"> & {
  jira: (line?: string) => { close(key: string): Promise<string> } | null;
};

/** A live feature as the cleanup reads it. */
export const liveFeature = (f: Feature): CleanupFeature => ({
  name: f.name,
  ...(f.title ? { title: f.title } : {}),
  ...(f.line ? { line: f.line } : {}),
  folder: f.folder,
  archived: false,
  repos: f.repos.map((r) => ({ name: r.name, branch: r.branch, path: r.path, source: r.source })),
  ...(f.dropped?.length ? { dropped: f.dropped } : {}),
});

/** An archive folder's feature (its feature.json, with the archive folder as its folder, where jira.txt is kept); null when it is not one. */
export function archivedFeature(folder: string): CleanupFeature | null {
  try {
    const f = (JSON.parse(readFileSync(join(folder, "feature.json"), "utf8")) as { feature?: Feature }).feature;
    if (!f?.name) return null;
    // The worktrees went with the archive: only the main checkout can be asked.
    return { ...liveFeature(f), folder, archived: true, repos: (f.repos ?? []).map((r) => ({ name: r.name, branch: r.branch, source: r.source })) };
  } catch {
    return null;
  }
}

/** Every subtask in the features' jira.txt, once per key (the first feature to name it wins), with its branch and a checkout to ask GitHub in. */
export function subtaskEntries(deps: Pick<FindDeps, "features" | "checkout" | "readJira" | "exists">): SubtaskEntry[] {
  const read = deps.readJira ?? readFeatureJira;
  const exists = deps.exists ?? existsSync;
  const seen = new Map<string, SubtaskEntry>();
  for (const f of deps.features()) {
    let subtasks: Record<string, string>;
    try {
      subtasks = read(f.folder).subtasks;
    } catch {
      continue;
    }
    for (const [repo, key] of Object.entries(subtasks)) {
      if (seen.has(key)) continue;
      const r = f.repos.find((x) => x.name === repo) ?? f.dropped?.findLast((x) => x.name === repo);
      const cwd = [r && "path" in r ? r.path : undefined, r?.source, deps.checkout(repo)].find((p): p is string => !!p && exists(p));
      seen.set(key, { key, repo, feature: f, ...(r?.branch ? { branch: r.branch } : {}), ...(cwd ? { cwd } : {}) });
    }
  }
  return [...seen.values()];
}

/**
 * The gh arguments that look for PRs (any state) mentioning a key. Quoted, since GitHub's search splits an
 * unquoted "SHOP-12" into words and finds PRs that merely have both.
 */
export const prSearchArgs = (key: string) => ["pr", "list", "--state", "all", "--search", `"${key}"`, "--limit", "20", "--json", "number,title,body,headRefName"];

/** Does one of these PRs (gh's JSON from prSearchArgs) really name the key, in its title, description or branch? */
export function mentionsKey(prs: { title?: string; body?: string; headRefName?: string }[], key: string): boolean {
  const re = new RegExp(`(^|[^A-Za-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![0-9])`, "i");
  return prs.some((p) => [p.title, p.body, p.headRefName].some((t) => t && re.test(t)));
}

/** Runs `fn` over the items, `n` at a time, in order. */
async function mapLimit<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

/** Jira's status for each key, asked of each line's Jira in batches of at most 100; a key missing from the answer is unknown to it. */
async function statusesByLine(entries: SubtaskEntry[], jira: FindDeps["jira"]): Promise<Map<string, JiraStatus | { error: string }>> {
  const byLine = new Map<string | undefined, SubtaskEntry[]>();
  for (const e of entries) byLine.set(e.feature.line, [...(byLine.get(e.feature.line) ?? []), e]);
  const out = new Map<string, JiraStatus | { error: string }>();
  for (const [line, group] of byLine) {
    const j = jira(line);
    if (!j) {
      for (const e of group) out.set(e.key, { error: `Jira is not set up${line ? ` for ${line}` : ""}` });
      continue;
    }
    for (let i = 0; i < group.length; i += 100) {
      const keys = group.slice(i, i + 100).map((e) => e.key);
      const found = await j.statuses(keys);
      for (const k of keys) if (found[k]) out.set(k, found[k]);
    }
  }
  return out;
}

/**
 * The subtasks of Superconductor's record that are not done in Jira and have no PR on GitHub: "no-pr" rows,
 * "unchecked" ones (GitHub could not be asked, with why) and "not-found" ones (Jira does not know the key).
 * A Jira that fails as a whole fails the lot (its error is the answer).
 */
export async function findEmptySubtasks(deps: FindDeps): Promise<EmptySubtask[]> {
  const entries = subtaskEntries(deps);
  const statuses = await statusesByLine(entries, deps.jira);
  const rows = await mapLimit(entries, 4, async (e): Promise<EmptySubtask | null> => {
    const s = statuses.get(e.key);
    const base = { key: e.key, feature: e.feature.title || e.feature.name, archived: e.feature.archived, repo: e.repo };
    if (!s || "error" in s) return { ...base, summary: "", status: "", reason: "not-found", ...(s ? { detail: s.error } : { detail: "Jira has no such issue" }) };
    if (s.category === "done") return null;
    const known = { ...base, summary: s.summary, status: s.status, url: s.url };
    if (!e.cwd) return { ...known, reason: "unchecked", detail: `no checkout of ${e.repo} on this machine` };
    try {
      return (await deps.hasPr(e.cwd, e.branch, e.key)) ? null : { ...known, reason: "no-pr" };
    } catch (err) {
      return { ...known, reason: "unchecked", detail: (err as Error).message.trim().split("\n")[0].slice(0, 200) || "GitHub could not be asked" };
    }
  });
  return rows.filter((r): r is EmptySubtask => r !== null);
}

/**
 * Closes each key on its own (Jira.close), with its feature's Jira; one failing does not stop the rest. Keys
 * that are not in Superconductor's record are refused, so this never closes a subtask someone else made.
 */
export async function closeSubtasks(keys: string[], deps: CloseDeps): Promise<SubtaskCloseOutcome[]> {
  const read = deps.readJira ?? readFeatureJira;
  const lineOf = new Map<string, string | undefined>();
  for (const f of deps.features()) {
    try {
      for (const key of Object.values(read(f.folder).subtasks)) if (!lineOf.has(key)) lineOf.set(key, f.line);
    } catch {
      // an unreadable jira.txt names nothing
    }
  }
  const out: SubtaskCloseOutcome[] = [];
  for (const key of [...new Set(keys)]) {
    if (!lineOf.has(key)) {
      out.push({ key, ok: false, error: "not one of Superconductor's subtasks" });
      continue;
    }
    const line = lineOf.get(key);
    const j = deps.jira(line);
    if (!j) {
      out.push({ key, ok: false, error: `Jira is not set up${line ? ` for ${line}` : ""}` });
      continue;
    }
    try {
      out.push({ key, ok: true, status: await j.close(key) });
    } catch (e) {
      out.push({ key, ok: false, error: (e as Error).message });
    }
  }
  return out;
}
