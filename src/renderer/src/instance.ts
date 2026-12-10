// Which instance the window shows (this one, or a peer on the radio station) changes without a reload: whatever the
// window loaded once from the instance it showed (chat activity, coda, archived features, the radio's own status…)
// loads again when it does. `instanceSwitched` is called once the main process routes the window's calls to the new one.
import { useSyncExternalStore } from "react";

let epoch = 0;
const listeners = new Set<() => void>();

/** The window now shows another instance (its calls already go there): everything loaded from the old one reloads. */
export function instanceSwitched(): void {
  epoch++;
  for (const l of listeners) l();
}

/** Called whenever the window switches instance; returns the unsubscribe. */
export function onInstanceSwitched(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A number that changes on every instance switch: put it in an effect's dependencies to load again. */
export function useInstanceEpoch(): number {
  return useSyncExternalStore(onInstanceSwitched, () => epoch);
}
