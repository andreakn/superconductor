// The overviews (PRs, what the agents reported) the window loaded, by feature: `useOverview` fills it, and the views
// that need every feature's state at once (the sidebar grouped by attention) read it without asking GitHub again.
import { useSyncExternalStore } from "react";
import type { FeatureOverview } from "../../shared/types.ts";
import { onInstanceSwitched } from "./instance.ts";

const known = new Map<string, FeatureOverview>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  for (const l of listeners) l();
};

/** An overview was loaded (or, for a feature without one now, forgotten). */
export function rememberOverview(featureId: string, ov: FeatureOverview | null): void {
  if (ov) known.set(featureId, ov);
  else known.delete(featureId);
  changed();
}

export const overviewOf = (featureId: string): FeatureOverview | undefined => known.get(featureId);

onInstanceSwitched(() => {
  known.clear();
  changed();
});

/** Re-renders the caller whenever an overview is remembered. */
export function useOverviewVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}
