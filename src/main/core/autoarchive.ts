// Features that archive themselves, by size: a sketch once it is merged, a
// piece once every repo's change is verified in prod. A symphony never does
// (it is archived by hand). Nothing is archived while anyone works on it: a
// chat running or waiting for the user, a program running, uncommitted
// changes, or a PR still open, or a repo started from a tag whose target is not merged into the default
// branch yet. Nor is a feature whose ✈️/🧞 menu turned Archive off (Feature.autoSteps).
import { deployProgress, stageKind } from "../../shared/stages.ts";
import { autoOn, type Feature, type FeatureOverview, sizeOf } from "../../shared/types.ts";

/** Why the feature can archive itself now, or null. `busy`: a chat or a program of it is running, or a chat waits for the user. */
export function autoArchiveReason(f: Feature, ov: FeatureOverview, busy: boolean): string | null {
  const size = sizeOf(f);
  if (size === "symphony" || f.archived || busy || !ov.repos.length || !autoOn(f, "archive")) return null;
  // Every repo done with: merged, or a closed PR, or never worked on; nothing uncommitted.
  const done = ov.repos.every((r) => !r.local?.uncommitted && (r.pr ? r.pr.state === "MERGED" || r.pr.state === "CLOSED" : !r.local?.aheadBase));
  if (!done || !ov.repos.some((r) => r.pr?.state === "MERGED")) return null;
  // Started from a tag, merged into another branch than the default: not until that is in the default branch too.
  if (ov.repos.some((r) => r.mergedBack === false)) return null;
  if (size === "sketch") return "merged";
  // A piece: every repo tracked for prod has its change there (running, where a repo says what runs; else tagged).
  const prod = deployProgress(ov.repos.filter((r) => r.pr?.state === "MERGED")).filter((p) => stageKind(p.stage) === "prod");
  if (!prod.length || prod.some((p) => !p.total || p.done < p.total)) return null;
  return `premiered in ${prod.map((p) => p.stage).join(" and ")}`;
}
