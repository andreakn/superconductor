// A repo's naming rules for branches and PR titles, as its own CI checks them: the regexes a workflow
// tests `github.head_ref` and the PR's title against (`pattern='…'` then `[[ "$BRANCH" =~ $pattern ]]`).
// A PR's head branch cannot be renamed, so a branch that fails the check costs a closed PR and a new
// one: Superconductor names its branches to pass it, and tells the agents what the title must match.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { platformBranch } from "./platforms.ts";

/** The regexes (as written in the workflow) a repo's CI checks branch names and PR titles with, and where. */
export type NamingRules = { branch?: string; title?: string; file: string };

/** Prefixes tried, after the configured one, when it does not pass the repo's branch rule. */
const PREFIXES = ["feat", "feature", "fix", "chore"];
/** What stands in for the Jira key in repos that want one in every branch name. */
const NO_KEYS = ["NOJIRA", "NO-JIRA"];

/** The repo's naming rules, from its main checkout's .github/workflows; null when it checks none. */
export function namingRules(repoRoot: string): NamingRules | null {
  const dir = join(repoRoot, ".github", "workflows");
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    const rules = rulesIn(readFileSync(join(dir, name), "utf8"));
    if (rules.branch || rules.title) return { ...rules, file: `.github/workflows/${name}` };
  }
  return null;
}

/** The rules one workflow checks: per step, the regex a shell variable is tested against, and what the variable holds. */
export function rulesIn(yaml: string): Omit<NamingRules, "file"> {
  const out: Omit<NamingRules, "file"> = {};
  for (const step of yaml.split(/\n(?=\s*-\s+(?:name|uses|run|id):)/)) {
    const patterns = new Map<string, string>();
    for (const m of step.matchAll(/^\s*(\w+)=(?:'([^']+)'|"([^"]+)")\s*$/gm)) patterns.set(m[1], m[2] ?? m[3]);
    for (const m of step.matchAll(/\[\[\s*!?\s*"?\$\{?(\w+)\}?"?\s*=~\s*"?\$\{?(\w+)\}?"?\s*\]\]/g)) {
      const regex = patterns.get(m[2]);
      const holds = step.match(new RegExp(`^\\s*${m[1]}:\\s*\\$\\{\\{\\s*([\\w.]+)\\s*\\}\\}`, "m"))?.[1];
      if (!regex || !holds || !compiles(regex)) continue;
      if (/^github\.(head_ref|event\.pull_request\.head\.ref)$/.test(holds)) out.branch ??= regex;
      else if (holds === "github.event.pull_request.title") out.title ??= regex;
    }
  }
  return out;
}

function compiles(regex: string): boolean {
  try {
    new RegExp(regex);
    return true;
  } catch {
    return false;
  }
}

/**
 * The short tag that keeps a feature's song-named branches apart from other features' with the same song (on
 * other instances, or earlier ones here, whose merged PRs would otherwise be taken for this feature's): the
 * start of its id.
 */
export const branchTag = (featureId: string): string => featureId.replace(/[^0-9a-z]/gi, "").slice(0, 4).toLowerCase();

/**
 * The feature's branch name for a repo: `<prefix>/<KEY>-<song>` with a Jira key, else `<prefix>/<song>-<tag>`
 * (`tag`: branchTag), unless the repo's branch rule rejects it; then the first of the usual prefixes (and,
 * without a key, a no-key placeholder) that passes. Nothing passes: the usual name (the agent is told the
 * rule, and asks before pushing).
 */
export function branchFor(rules: NamingRules | null, prefix: string, song: string, key: string | undefined, n: number, tag?: string): string {
  // A Jira key makes the name unique already; a song alone does not.
  if (!key && tag) song = `${song}-${tag}`;
  const usual = platformBranch(prefix, song, key, n);
  if (!rules?.branch) return usual;
  const passes = (b: string) => new RegExp(rules.branch!).test(b);
  if (passes(usual)) return usual;
  const prefixes = [...new Set([prefix, ...PREFIXES])];
  for (const k of key ? [key] : [undefined, ...NO_KEYS])
    for (const p of prefixes) {
      const b = platformBranch(p, song, k, n);
      if (passes(b)) return b;
    }
  return usual;
}

/** What an agent opening or editing a PR in the repo must know: the rules its CI checks, and that they win. */
export function namingText(repo: string, rules: NamingRules | null): string {
  if (!rules) return "";
  const parts = [
    rules.title ? `PR titles must match /${rules.title}/` : "",
    rules.branch ? `branch names must match /${rules.branch}/ (a PR's branch cannot be renamed once it is open: check before the first push)` : "",
  ].filter(Boolean);
  return `${repo}'s CI (${rules.file}) checks names: ${parts.join("; ")}. Where these or the repo's own PR conventions (its PR skill, template, AGENTS.md/CLAUDE.md) differ from how I want PRs written, the repo's win.`;
}
