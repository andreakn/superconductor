// A repo's components: the services it releases separately from one codebase,
// each by its own tag prefix (cri_v1.138, 301-1_v1.161). Which ones a feature
// changes is suggested from its changed files (the release workflows' path
// filters, or the repo's .devtools/components.json), and the user or the agent
// can choose; only the tracked ones count towards "deployed".
import type { ComponentChooser, RepoComponent, RepoComponents, SharedChange } from "./types.ts";

/** A component's tags and deployments older than this are hidden (legacy prefixes such as 301-1_PROD_v). */
export const STALE_DAYS = 180;

/** "cri_v1.138" → "cri", "301-1_PROD_v1.148" → "301-1_PROD"; undefined for a tag that is not `<prefix>_v<number>`. */
export function componentOfTag(tag: string): string | undefined {
  return /^(.+)_v\d+(?:[._-]\d+)*(?:[+-].*)?$/.exec(tag)?.[1];
}

/**
 * The root a prefix is a stage variant of: `cma_TEST`, `cma_PROD`, `cma_PROD,` (a stray comma), `cma_Staging-x` are
 * variants of `cma` when `cma` is among `names`; undefined for a prefix that is no variant of any of them. The marker
 * (test, prod, staging, qa, any case) ends at a non-alphanumeric, so `cma_products` is not a variant of `cma`.
 */
export function stageVariantOf(prefix: string, names: ReadonlySet<string>): string | undefined {
  for (const m of prefix.matchAll(/_(?:test|prod|staging|qa)(?![a-z0-9])/gi)) {
    const root = prefix.slice(0, m.index);
    if (root && names.has(root)) return root;
  }
  return undefined;
}

/** The roots among component names: those that are not a stage variant of another (`cma` of cma, cma_TEST, cma_PROD,). */
export function rootComponents(names: Iterable<string>): Set<string> {
  const all = new Set([...names].filter(Boolean));
  return new Set([...all].filter((n) => !stageVariantOf(n, all)));
}

/** A workflow's tag filter → the component it releases: 'cri_**' → cri, '301-1_v**' → 301-1, 'v*' → undefined. */
export function componentOfTagFilter(filter: string): string | undefined {
  const literal = filter.trim().replace(/^['"]|['"]$/g, "").split(/[*?[]/)[0];
  const name = literal.replace(/[_-]v?$/i, "");
  return name && !name.includes("/") && !/^v?\d*$/i.test(name) ? name : undefined;
}

/** Words in a workflow's file name that only say which environment it deploys to. */
const ENV_WORDS = new Set(["test", "prod", "production", "stage", "staging", "stg", "qa", "uat", "dev", "preprod", "live"]);

/** A workflow file's name without its environment words and separators: 800-1_TEST_build.yaml and 800-1_PROD_build.yaml are both "8001build". */
const workflowKey = (file: string) =>
  (file.split("/").pop() ?? file)
    .replace(/\.ya?ml$/i, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !ENV_WORDS.has(w))
    .join("");

/**
 * The component a workflow deploys, for a deployment of a branch (no tag to read it from): its own tag filter's, else
 * its counterpart's in another environment (800-2_TEST_sync.yml → 800-2_PROD_sync.yml, on tags '800-2-C_**' → 800-2-C),
 * else the longest of `known` its file is named after (800-1_TEST_build.yaml → 800-1); undefined when none says.
 */
export function componentOfWorkflow(file: string, workflows: { file: string; tags: string[] }[], known: string[]): string | undefined {
  const name = (f: string) => f.split("/").pop() ?? f;
  const one = (tags: string[]) => {
    const names = [...new Set(tags.map(componentOfTagFilter).filter((x): x is string => Boolean(x)))];
    return names.length === 1 ? names[0] : undefined;
  };
  const own = workflows.find((w) => name(w.file) === name(file));
  const fromOwn = own ? one(own.tags) : undefined;
  if (fromOwn) return fromOwn;
  const key = workflowKey(file);
  const counterparts = workflows.filter((w) => name(w.file) !== name(file) && w.tags.length && workflowKey(w.file) === key);
  const fromCounterpart = one(counterparts.flatMap((w) => w.tags));
  if (fromCounterpart) return fromCounterpart;
  const base = name(file).toLowerCase();
  const bounded = (c: string) => new RegExp(`(?:^|[^a-z0-9])${c.toLowerCase().replace(/[.+^${}()|[\]\\*?-]/g, "\\$&")}(?:$|[^a-z0-9])`).test(base);
  return [...known].filter(bounded).sort((a, b) => b.length - a.length)[0];
}

/** A path glob (`**` any folders, `*` within one, `?` one character) as a regex over "/"-separated paths. */
export function pathGlob(glob: string): RegExp {
  let g = glob.trim().replace(/^\.?\//, "");
  if (g.endsWith("/")) g += "**";
  let re = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*" && g[i + 1] === "*") {
      const slash = g[i + 2] === "/";
      re += slash ? "(?:.*/)?" : ".*";
      i += slash ? 2 : 1;
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  // A folder named without a wildcard covers what is in it.
  return new RegExp(`^${re}${/[*?]/.test(g) ? "" : "(?:/.*)?"}$`);
}

/** A path filter and the top folder it lies in (CRI/src/** → also CRI/**): the component's area. */
export function areaOf(globs: string[]): string[] {
  const out = new Set<string>();
  for (const g of globs) {
    if (!g.trim() || g.trim().startsWith("!")) continue;
    out.add(g.trim());
    const top = g.trim().replace(/^\.?\//, "").split("/")[0];
    if (top && !/[*?[]/.test(top) && g.includes("/")) out.add(`${top}/**`);
  }
  return [...out];
}

/** Folders that hold code several components share, when nothing says otherwise. */
const SHARED_FOLDERS = /^(shared|common|libs?|packages)$/i;

/**
 * Which components the changed paths belong to. A path in exactly one
 * component's area suggests it; a path in several, under a `*` (shared) entry
 * or in a shared-looking top folder is flagged as "may affect" and ticks
 * nothing; the rest are unmatched.
 */
export function suggestComponents(changed: string[], areas: Record<string, string[]>, shared: string[], names: string[]): { suggested: string[]; shared: SharedChange[]; unmatched: number } {
  const res = Object.entries(areas).map(([c, globs]) => [c, globs.map(pathGlob)] as const);
  const sharedRes = shared.map(pathGlob);
  const suggested = new Set<string>();
  const flagged: SharedChange[] = [];
  let unmatched = 0;
  for (const path of changed) {
    const hits = res.filter(([, rs]) => rs.some((r) => r.test(path))).map(([c]) => c);
    if (hits.length === 1) suggested.add(hits[0]);
    else if (hits.length > 1) flagged.push({ path, mayAffect: hits.sort() });
    else if (sharedRes.some((r) => r.test(path)) || (path.includes("/") && SHARED_FOLDERS.test(path.split("/")[0]))) flagged.push({ path, mayAffect: [...names].sort() });
    else unmatched++;
  }
  return { suggested: [...suggested].sort(), shared: flagged, unmatched };
}

/** The changed paths flagged as shared, grouped by what they may affect: "shared/a, shared/b: may affect 301-1, 301-4". */
export function sharedSummary(shared: SharedChange[]): { paths: string[]; mayAffect: string[] }[] {
  const groups = new Map<string, { paths: string[]; mayAffect: string[] }>();
  for (const s of shared) {
    const key = s.mayAffect.join(",");
    const g = groups.get(key) ?? { paths: [], mayAffect: s.mayAffect };
    g.paths.push(s.path);
    groups.set(key, g);
  }
  return [...groups.values()];
}

/**
 * Which components count: the agent's or user's choice, else the suggestion,
 * else all (an empty list). A choice of none (SetComponents with an empty
 * list) is a choice of all, and the suggestion no longer applies.
 */
export function trackedComponents(chosen: string[] | undefined, by: ComponentChooser | undefined, suggested: string[]): Pick<RepoComponents, "tracked" | "by"> {
  if (chosen?.length) return { tracked: chosen, by: by ?? "chosen" };
  if (by) return { tracked: [], by };
  if (suggested.length) return { tracked: suggested, by: "suggested" };
  return { tracked: [], by: "all" };
}

/** Whether a component is stale: its newest tag or deployment is older than STALE_DAYS (none known: not stale). */
export function isStale(lastAt: string | undefined, now = Date.now()): boolean {
  if (!lastAt) return false;
  const t = Date.parse(lastAt);
  return Number.isFinite(t) && now - t > STALE_DAYS * 86_400_000;
}

/** The components to offer: the fresh ones, those tracked or suggested whatever their age, and the stale ones too with `all`. */
export function shownComponents(info: Pick<RepoComponents, "all" | "tracked" | "suggested">, all = false): RepoComponent[] {
  return info.all.filter((c) => all || !c.stale || info.tracked.includes(c.name) || info.suggested.includes(c.name));
}

/** Whether a tag belongs to one of these components (a cri_ or cri- prefix, or the component itself). */
export const tagOfComponents = (tag: string, components: string[]) => components.some((c) => tag === c || tag.startsWith(`${c}_`) || tag.startsWith(`${c}-`));

/** Who chose, in words: "set by the user", "suggested from the changed files"… */
export function chooserText(by: RepoComponents["by"]): string {
  return { agent: "set by the agent", user: "set by the user", chosen: "chosen", suggested: "suggested from the changed files", all: "none chosen" }[by];
}

/**
 * A repo's components for an agent's status overview: which count and who
 * chose, the suggestion and shared changes ("" for a repo with one component
 * or none known). Without what the overview found, the stored choice alone.
 */
export function componentsText(info: RepoComponents | undefined, chosen?: string[], by?: ComponentChooser): string {
  if (!info) return chosen?.length ? `components: ${chosen.join(", ")} (${chooserText(by ?? "chosen")})` : by ? `components: all (${chooserText(by)})` : "";
  const fresh = info.all.filter((c) => !c.stale).map((c) => c.name);
  if (info.all.length <= 1) return "";
  const parts = [`components: ${info.tracked.length ? info.tracked.join(", ") : "all"} count (${chooserText(info.by)}) of ${fresh.join(", ")}`];
  if (info.by !== "suggested" && info.suggested.length) parts.push(`suggested: ${info.suggested.join(", ")}`);
  for (const g of sharedSummary(info.shared)) parts.push(`shared change${g.paths.length > 1 ? "s" : ""} ${g.paths.slice(0, 3).join(", ")}${g.paths.length > 3 ? "…" : ""} may affect ${g.mayAffect.join(", ")}`);
  return parts.join("; ");
}
