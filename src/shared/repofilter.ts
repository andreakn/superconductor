// Which repo tabs to show: all, or only the repos still short of merged / test / prod.
import { deployProgress, stageKind } from "./stages.ts";
import type { Running } from "./types.ts";

export type RepoFilter = "all" | "unmerged" | "untest" | "unprod";

export const REPO_FILTERS: { id: RepoFilter; label: string; title: string }[] = [
  { id: "all", label: "All", title: "Show every repo tab" },
  { id: "unmerged", label: "Not merged", title: "Only repos whose PR is not merged yet (no PR counts too)" },
  { id: "untest", label: "Not in test", title: "Only repos that have not reached a test environment (repos without one are hidden)" },
  { id: "unprod", label: "Not in prod", title: "Only repos that have not reached production (repos without one are hidden)" },
];

export const isRepoFilter = (s: string | null): s is RepoFilter => REPO_FILTERS.some((f) => f.id === s);

type FilterRepo = { name: string; pr?: { state: string } | null; stages?: string[]; release?: { stage: string; tags: string[] }[]; running?: Running; components?: string[] };

/**
 * The names of the repos to show, in their order. `unmerged`: no PR, or a PR that is not MERGED. `untest` / `unprod`:
 * the repo has a stage of that kind (by name, see stageKind) and has not reached every one of them; a repo with no
 * such stage cannot be waiting for it and is hidden. `keep` (the open tab) is always included.
 */
export function filterRepos(repos: FilterRepo[], filter: RepoFilter, keep?: string): string[] {
  const kind = filter === "untest" ? "test" : filter === "unprod" ? "prod" : undefined;
  return repos
    .filter((r) => {
      if (r.name === keep || filter === "all") return true;
      if (!kind) return r.pr?.state !== "MERGED";
      const mine = deployProgress([r]).filter((p) => stageKind(p.stage) === kind);
      return mine.some((p) => p.done === 0);
    })
    .map((r) => r.name);
}
