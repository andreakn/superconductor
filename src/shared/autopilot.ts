// Whether a feature may go on autopilot (core/autopilot.ts): every repo in it must allow it, each by
// its own setting, else by its orchestra's. And how far along a feature is, as autopilot and its ✈️ menu see it.
import { type FeatureRepoPr, type PrDetails, unansweredCopilotThreads } from "./github.ts";
import type { AutopilotState, AutoStep, RepoEntry } from "./types.ts";

/** What the autopilot customers are resolved from: a repo's own list, its orchestra's (by `line`), the global one. */
type CustomerRepo = Pick<RepoEntry, "name" | "autopilot" | "autopilotCustomers" | "line">;
type CustomerLines = Record<string, { autopilot?: boolean; autopilotCustomers?: string[] }> | undefined;

export function autopilotAllowed(
  repos: { name: string }[],
  entries: Pick<RepoEntry, "name" | "autopilot">[],
  lines: Record<string, { autopilot?: boolean }> | undefined,
  line: string | undefined,
): boolean {
  const orchestra = Boolean(line && lines?.[line]?.autopilot);
  return repos.length > 0 && repos.every((r) => entries.find((e) => e.name === r.name)?.autopilot ?? orchestra);
}

/**
 * A repo's effective autopilot customers (PR authors whose approved auditions may go on autopilot): the most specific
 * list that is set wins, the repo's, then its orchestra's, then the global one. [] means none; lists are not merged.
 */
export function autopilotCustomers(repo: Pick<RepoEntry, "autopilotCustomers" | "line"> | undefined, lines: CustomerLines, global: string[] | undefined): string[] {
  return repo?.autopilotCustomers ?? (repo?.line ? lines?.[repo.line]?.autopilotCustomers : undefined) ?? global ?? [];
}

/**
 * A login as compared: lower case, without a trailing [bot] or a leading app/ (GraphQL says "renovate", REST
 * "renovate[bot]", gh pr view "app/renovate").
 */
const login = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^app\//, "")
    .replace(/\[bot\]$/, "");

/** Whether a PR's author is on the list (case-insensitive; a trailing [bot] or leading app/ on either side ignored). */
export function isAutopilotCustomer(author: string | undefined, list: string[]): boolean {
  if (!author?.trim()) return false;
  const a = login(author);
  return list.some((x) => login(x) === a && a !== "");
}

/**
 * Why a PR by `author` in `repo` may go on autopilot once approved in an audition: "repo", its repo (or orchestra)
 * allows autopilot; "customer", its author is one of the repo's autopilot customers (even where autopilot is off).
 * null: neither.
 */
export function autopilotOffer(author: string | undefined, repo: CustomerRepo, entries: Pick<RepoEntry, "name" | "autopilot">[], lines: CustomerLines, global: string[] | undefined): "repo" | "customer" | null {
  if (autopilotAllowed([{ name: repo.name }], entries, lines, repo.line)) return "repo";
  return isAutopilotCustomer(author, autopilotCustomers(repo, lines, global)) ? "customer" : null;
}

/** Whether an audition's PR may go on autopilot: only an approval, then as autopilotOffer says. Old posts without an author qualify through the repo only. */
export function auditionAutopilotAllowed(
  entry: { verdict?: string; author?: string },
  repo: CustomerRepo,
  entries: Pick<RepoEntry, "name" | "autopilot">[],
  lines: CustomerLines,
  global: string[] | undefined,
): boolean {
  return entry.verdict === "approve" && autopilotOffer(entry.author, repo, entries, lines, global) !== null;
}

/**
 * Whether a feature may go on autopilot: its repos allow it (autopilotAllowed), or every repo in it took over a PR
 * by one of that repo's autopilot customers (✈ Autopilot from an approved audition).
 */
export function featureAutopilotAllowed(
  repos: { name: string; adopted?: { author?: string } }[],
  entries: CustomerRepo[],
  lines: CustomerLines,
  line: string | undefined,
  global: string[] | undefined,
): boolean {
  if (autopilotAllowed(repos, entries, lines, line)) return true;
  return repos.length > 0 && repos.every((r) => isAutopilotCustomer(r.adopted?.author, autopilotCustomers(entries.find((e) => e.name === r.name), lines, global)));
}

/**
 * Whether to offer 🥊 Fight beside a PR's Copilot icon: the PR is open (or a draft), Copilot has something to
 * say on it (unanswered comments, or a verdict short of 🟢 on its latest commit), and the feature is neither on
 * autopilot nor fighting already. Allowed in every repo, whatever its autopilot setting.
 */
export function fightOffered(pr: Pick<PrDetails, "state" | "threads" | "copilot">, feature: { autopilot?: AutopilotState; archived?: boolean }): boolean {
  if (feature.autopilot || feature.archived) return false;
  if (pr.state !== "OPEN" && pr.state !== "DRAFT") return false;
  const unanswered = unansweredCopilotThreads(pr).length > 0;
  return unanswered || Boolean(pr.copilot?.current && pr.copilot.verdict !== "approve");
}

/**
 * Where autopilot would take a feature on from, when it is not on and Create PRs is not offered (that start asks
 * for the PRs right away): "prs", every repo with work has its PR open (it sees them through to merge); "work",
 * the work is going on (it asks for the PRs once every chat is done, then sees them through). null: nothing left
 * for it (all merged, or no work and no chat at it).
 */
export function autopilotStage(repos: FeatureRepoPr[], working: boolean): "prs" | "work" | null {
  if (repos.some((r) => r.pr === undefined && hasWork(r))) return null; // not on GitHub (or not known yet)
  const open = repos.filter(prOpen);
  const missing = repos.filter((r) => hasWork(r) && !prOpen(r) && r.pr?.state !== "MERGED");
  if (missing.length || (working && !open.length && !repos.some((r) => r.pr?.state === "MERGED"))) return "work";
  return open.length ? "prs" : null;
}

/**
 * The steps of the ✈️ / 🧞 menu a feature is past, from its PRs (shared/github.ts FeatureRepoPr): turning them
 * on or off no longer changes anything. Create PR once every repo with work has its PR; conflicts, CI,
 * feedback and merging once every PR is merged (and nothing new waits for one); Coda once it ran; Archive once archived.
 */
export function autoStepsPassed(repos: FeatureRepoPr[], f: { coda?: unknown; archived?: boolean }): AutoStep[] {
  const passed: AutoStep[] = [];
  const unopened = repos.some((r) => hasWork(r) && (r.pr === null || r.pr?.state === "CLOSED"));
  const created = !unopened && repos.some((r) => prOpen(r) || r.pr?.state === "MERGED");
  if (created) passed.push("createPr");
  if (created && !repos.some(prOpen)) passed.push("conflicts", "ci", "feedback", "merge");
  if (f.coda) passed.push("coda");
  if (f.archived) passed.push("archive");
  return passed;
}

const hasWork = (r: FeatureRepoPr) => Boolean(r.local && (r.local.uncommitted > 0 || r.local.aheadBase > 0));
const prOpen = (r: FeatureRepoPr) => r.pr?.state === "OPEN" || r.pr?.state === "DRAFT";
