// Where a feature stands, from its overview, and whether it has shipped everywhere.
import { deployProgress } from "../../shared/stages.ts";
import type { Feature, FeatureOverview } from "../../shared/types.ts";
import { allMerged } from "./Overview.tsx";

/**
 * Where a feature stands: active, GitHub checks running (busy), merged; once
 * ended: archived (merged) or aborted (not merged).
 */
export type StationState = "active" | "busy" | "merged" | "aborted" | "archived";

/** Every tracked repo is tagged for its last stage (e.g. in prod). */
export function shippedAll(repos: Parameters<typeof deployProgress>[0]): boolean {
  const progress = deployProgress(repos);
  const last = progress.at(-1);
  return Boolean(last && last.total > 0 && last.done === last.total);
}

/** A live feature's state from its overview. */
export function liveState(f: Feature, ov: FeatureOverview | null | undefined): StationState {
  const merged = allMerged(ov);
  if (f.archived) return merged ? "archived" : "aborted";
  if (merged) return "merged";
  const checking = ov?.repos.some((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT") && r.pr.checks.state === "pending");
  return checking ? "busy" : "active";
}
