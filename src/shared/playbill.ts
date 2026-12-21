// The Playbill: per repo, what is on in each environment (the version in test,
// the version in prod) and what is still waiting in the wings: merged to the
// main line but not in test yet, in test but not in prod yet. Built from the
// repo's release stages (tag patterns), and, where it has one, what its
// running.sh or its GitHub deployments say runs where (core/playbill.ts).
import { stageVariantOf } from "./components.ts";
import type { ReleaseStage } from "./types.ts";
import { isIgnoredTag, stageKind } from "./stages.ts";

/** A feature a change came from, when Superconductor made it. */
export type PlaybillFeature = { id: string; name: string; title?: string; ended?: boolean };

/** One change on the main line (a merged PR, or a commit pushed straight to it). */
export type PlaybillChange = {
  sha: string;
  title: string;
  author: string;
  /** When it was committed (merged), ISO. */
  date: string;
  pr?: number;
  /** The branch it was merged from, when the merge commit says so. */
  branch?: string;
  feature?: PlaybillFeature;
};

/** The GitHub Actions run a tag started (its release or deploy). */
export type PlaybillRun = {
  url: string;
  /** The workflow's name ("Release (Sweden Central)"). */
  name: string;
  /** queued, in_progress, waiting, completed… */
  status: string;
  /** success, failure, cancelled… once completed. */
  conclusion?: string;
};

/** Where a component stands in one environment (or the main line, `stage` ""). */
export type PlaybillPoint = {
  stage: string;
  kind: "main" | "test" | "prod" | "release";
  /** What is there: a tag (cda_TEST_v1.457), a version running.sh gave, or the main line's ref. None: nothing found. */
  version?: string;
  /** The git ref it is (tag or commit), to compare with. */
  ref?: string;
  /** When it was tagged or deployed, ISO. */
  at?: string;
  /** Known from what runs (running.sh, GitHub deployments), else from tags only. */
  from?: "tag" | "running" | "main";
  /** A newer deploy that has not succeeded (yet). */
  next?: { version: string; state: string };
  /** The Actions run its tag started, when GitHub has one. */
  run?: PlaybillRun;
};

/** What is in `from` but not in `to` yet. */
export type PlaybillGap = {
  from: string;
  to: string;
  changes: PlaybillChange[];
  /** How many there are in all (`changes` may be cut short). */
  total: number;
  /** It could not be told (one side has no version). */
  unknown?: string;
};

/** One component of a repo (a tag prefix: cda in cda_TEST_v1.457; "" for a repo with one). */
export type PlaybillComponent = {
  name: string;
  /** The main line, then each environment, in the order changes travel. */
  points: PlaybillPoint[];
  /** The newest release tag (a stage that is no environment, e.g. cda_v1.457). */
  release?: { tag: string; at?: string; run?: PlaybillRun; /** A stage already has its commit (its own tag, a stage tag on it, or later). */ deployed?: boolean };
  gaps: PlaybillGap[];
  /** Its newest tag is old (a legacy prefix). */
  stale?: boolean;
};

export type PlaybillRepo = {
  repo: string;
  /** "owner/name" on GitHub, for links. */
  slug?: string;
  mainLine?: string;
  components: PlaybillComponent[];
  /** Its releases are made by tagging the next version (release strategy "tag"): the Playbill can cut one. */
  tagging?: boolean;
  /** Why there is nothing to show (no stages, no tags…). */
  note?: string;
  error?: string;
  checkedAt: string;
};

/** How many changes a gap lists at most. */
export const GAP_LIMIT = 100;

/** A tag pattern (* and ?) with each * captured. */
function captureRegex(glob: string): RegExp {
  const body = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "(.*?)")
    .replace(/\?/g, ".");
  return new RegExp(`^${body}$`);
}

/**
 * A tag's stage (the last whose pattern matches, as in core/releases.ts) and component: what the pattern's first *
 * matched when it has more than one (cda in *_TEST_v* for cda_TEST_v1.457); with a single *, that is the version ("").
 */
export function tagStage(tag: string, stages: ReleaseStage[]): { stage: string; component: string } | undefined {
  for (let i = stages.length - 1; i >= 0; i--) {
    const m = captureRegex(stages[i].pattern).exec(tag);
    if (m) return { stage: stages[i].name, component: m.length > 2 ? (m[1] ?? "") : "" };
  }
  return undefined;
}

/**
 * The same version's tags in the other stages, by filling their patterns with what the tag's stage pattern captured
 * (idp_TEST_v1.217 under *_TEST_v* → idp_v1.217 under *_v*): a stage tag a workflow pushed points at its release tag's run.
 */
export function siblingTags(tag: string, stages: ReleaseStage[], only?: string[]): string[] {
  const own = tagStage(tag, stages);
  if (!own) return [];
  const m = captureRegex(stages.findLast((s) => s.name === own.stage)!.pattern).exec(tag)!;
  const parts = m.slice(1);
  return stages
    .filter((s) => s.name !== own.stage && (!only || only.includes(s.name)) && (s.pattern.match(/\*/g) ?? []).length === parts.length)
    .map((s) => {
      let i = 0;
      return s.pattern.replace(/\*/g, () => parts[i++]);
    })
    .filter((t, i, all) => !t.includes("?") && t !== tag && all.indexOf(t) === i && tagStage(t, stages)?.component === own.component);
}

/** The stages that are environments (test, prod…): those not named like a mere release; all of them when none is. */
export function environmentStages(stages: ReleaseStage[]): string[] {
  const envs = stages.filter((s) => stageKind(s.name) !== "release").map((s) => s.name);
  return envs.length ? envs : stages.map((s) => s.name);
}

/**
 * Per component and stage, the newest tag, from tags sorted newest version first. A tag whose component is a stage
 * variant of another (cma_PROD,_v1.132 beside cma_v1.1: `cma_PROD,` is `cma` plus a stage marker) matched no stage
 * pattern of its own, so it is a malformed stage tag, not a release of a second component: it is left out.
 */
export function newestTags(tagsNewestFirst: string[], stages: ReleaseStage[], ignore: string[] = []): Map<string, Map<string, string>> {
  const staged = tagsNewestFirst.filter((t) => !isIgnoredTag(t, ignore)).flatMap((t) => {
    const s = tagStage(t, stages);
    return s ? [{ t, s }] : [];
  });
  const names = new Set(staged.map((x) => x.s.component).filter(Boolean));
  const out = new Map<string, Map<string, string>>();
  for (const { t, s } of staged) {
    if (s.component && stageVariantOf(s.component, names)) continue;
    const byStage = out.get(s.component) ?? new Map<string, string>();
    if (!byStage.has(s.stage)) byStage.set(s.stage, t);
    out.set(s.component, byStage);
  }
  return out;
}

/**
 * A main-line commit as a change: a merged PR ("Merge pull request #12 from
 * owner/branch" with its title in the body; "Title (#12)" when squashed;
 * Azure DevOps' "Merged PR 12: Title"), else the commit itself.
 */
export function parseChange(sha: string, author: string, date: string, subject: string, body: string): PlaybillChange {
  const base = { sha, author, date };
  const merge = /^Merge pull request #(\d+) from (\S+)/.exec(subject);
  if (merge) {
    const title = body.split("\n").map((l) => l.trim()).find(Boolean) ?? subject;
    const branch = merge[2].includes("/") ? merge[2].slice(merge[2].indexOf("/") + 1) : merge[2];
    return { ...base, title, pr: Number(merge[1]), branch };
  }
  const squash = /^(.*\S)\s+\(#(\d+)\)$/.exec(subject);
  if (squash) return { ...base, title: squash[1], pr: Number(squash[2]) };
  const azure = /^Merged PR (\d+): (.*)$/.exec(subject);
  if (azure) return { ...base, title: azure[2], pr: Number(azure[1]) };
  const branch = /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(subject);
  if (branch) return { ...base, title: subject, branch: branch[1].replace(/^origin\//, "") };
  return { ...base, title: subject };
}

/** Commits in `git log --format=%H%x1f%an%x1f%aI%x1f%s%x1f%b%x1e` output. */
export function parseLog(out: string): PlaybillChange[] {
  return out
    .split("\x1e")
    .map((r) => r.replace(/^\s+/, ""))
    .filter(Boolean)
    .map((r) => {
      const [sha, author, date, subject, body = ""] = r.split("\x1f");
      return parseChange(sha, author, date, subject, body);
    });
}

/**
 * Gaps the user ignored (a multi-component repo's changes that touch another
 * component): per repo, component and gap, the newest change it had then. A
 * newer change on the gap's far side shows it again.
 */
export type PlaybillIgnores = Record<string, string>;

/** An ignore's key: repo, component and the gap's two ends. */
export const gapKey = (repo: string, component: string, g: Pick<PlaybillGap, "from" | "to">) => `${repo}\t${component}\t${g.from}>${g.to}`;

/** The gap's newest change, which an ignore remembers. */
export const gapHead = (g: PlaybillGap): string | undefined => g.changes[0]?.sha;

/** Whether the user ignored this gap and nothing newer has come since. */
export function isGapIgnored(ignores: PlaybillIgnores, repo: string, component: string, g: PlaybillGap): boolean {
  const head = gapHead(g);
  return g.total > 0 && head !== undefined && ignores[gapKey(repo, component, g)] === head;
}

/** Ignores as kept (JSON); anything unreadable is none. */
export function parseIgnores(raw: string | null): PlaybillIgnores {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

/** Whether a component has anything waiting anywhere (gaps `ignored` says to skip left out). */
export const hasWaiting = (c: PlaybillComponent, ignored?: (g: PlaybillGap) => boolean) => c.gaps.some((g) => g.total > 0 && !ignored?.(g));

/** Whether a gap's changes reach their stage by tagging the next release: a tagging repo's main line not yet in the first stage. */
export const canTagGap = (bill: Pick<PlaybillRepo, "tagging">, g: PlaybillGap): boolean => Boolean(bill.tagging) && g.from === "" && g.total > 0;

/** The gap's heading: "Merged to master, not in test" / "In test, not in prod". */
export function gapLabel(g: PlaybillGap, mainLine?: string): string {
  const from = g.from === "" ? `Merged to ${(mainLine ?? "the main line").replace(/^origin\//, "")}` : `In ${g.from}`;
  return `${from}, not in ${g.to}`;
}

/** The repo on GitHub, for a GitHub slug ("owner/name"). */
export const githubRepoUrl = (slug: string | undefined): string | undefined => (slug ? `https://github.com/${slug}` : undefined);

/** The repo's GitHub Actions runs for a tag: a tag-triggered run records the tag as its branch. */
export const tagActionsUrl = (slug: string | undefined, tag: string | undefined): string | undefined =>
  slug && tag ? `https://github.com/${slug}/actions?query=${encodeURIComponent(`branch:${tag}`)}` : undefined;

/**
 * Of the Actions runs a tag started (GitHub's list for `branch=<tag>`, newest first), the one that releases or deploys it:
 * the newest whose workflow is named or filed like a release or deploy, else the newest.
 */
export function pickTagRun(runs: { html_url?: string; name?: string; path?: string; status?: string; conclusion?: string | null }[]): PlaybillRun | undefined {
  const usable = runs.filter((r) => r.html_url);
  const r = usable.find((x) => /release|deploy/i.test(`${x.name ?? ""} ${x.path ?? ""}`)) ?? usable[0];
  if (!r) return undefined;
  return { url: r.html_url!, name: r.name ?? "", status: r.status ?? "", ...(r.conclusion ? { conclusion: r.conclusion } : {}) };
}

/** How a run is doing, in a few words: "Release (Sweden Central), waiting" / "…, failure". */
export const runState = (r: PlaybillRun): string => `${r.name || "Actions run"}, ${(r.status === "completed" ? (r.conclusion ?? "completed") : r.status).replace(/_/g, " ")}`;

/** The tag a stage's chip shows, when it shows one: not the main line, and not a bare commit running.sh or a deployment gave. */
export function pointTag(p: PlaybillPoint): string | undefined {
  if (p.kind === "main" || !p.ref) return undefined;
  if (p.from === "tag") return p.ref;
  if (p.from === "running" && !/^[0-9a-f]{7,40}$/i.test(p.ref)) return p.ref;
  return undefined;
}
