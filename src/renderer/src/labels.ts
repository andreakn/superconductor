// Repos' friendly names from the config (Configure → Repositories). The
// repo's name stays its id and folder name; this is only what is shown.
// Subscribable: memoised components (the sidebar rows) call useRepoLabels so a rename reaches them.
import { useSyncExternalStore } from "react";

let labels = new Map<string, string>();
let version = 0;
const listeners = new Set<() => void>();

export function setRepoLabels(repos: { name: string; label?: string }[] | undefined): void {
  const next = new Map((repos ?? []).flatMap((r) => (r.label?.trim() ? [[r.name, r.label.trim()] as const] : [])));
  if (next.size === labels.size && [...next].every(([k, v]) => labels.get(k) === v)) return;
  labels = next;
  version++;
  for (const l of [...listeners]) l();
}

/** What to call a repo on screen: its friendly name, else its name. */
export const repoLabel = (name: string): string => labels.get(name) ?? name;

/** Calls `listener` whenever a label changes; returns the unsubscribe. */
export function onRepoLabels(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Renders the caller again when a label changes (a number that changes with them). */
export function useRepoLabels(): number {
  return useSyncExternalStore(onRepoLabels, () => version);
}
