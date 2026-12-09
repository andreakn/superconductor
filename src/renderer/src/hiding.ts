// Archiving or deleting a feature hides it at once; the real work runs in the background.
// The pure parts live here: which ids are hidden, and what a finished retire means for the window.
import type { Result, RetireMode, RetireOutcome } from "../../shared/types.ts";

/** A new set with `id` added. */
export function hide(ids: ReadonlySet<string>, id: string): Set<string> {
  return new Set(ids).add(id);
}

/** A new set without `id`. */
export function unhide(ids: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(ids);
  next.delete(id);
  return next;
}

/** The items whose id is not hidden. */
export function withoutHidden<T extends { id: string }>(items: readonly T[], ids: ReadonlySet<string>): T[] {
  return ids.size === 0 ? [...items] : items.filter((i) => !ids.has(i.id));
}

/** What the window does when the background retire finishes: bring the item back (with an error), or confirm. */
export type RetireReport = { unhide: boolean; error?: string; notice?: string };

/** Maps the retire call's result (or its rejection) to what the window shows. */
export function retireReport(label: string, mode: RetireMode, outcome: Result<RetireOutcome> | { thrown: unknown }): RetireReport {
  const verb = mode === "archive" ? "archive" : "delete";
  if ("thrown" in outcome) {
    const e = outcome.thrown;
    const why = (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (Error: )?/, "");
    return { unhide: true, error: `Could not ${verb} ${label}: ${why}` };
  }
  if (!outcome.ok) return { unhide: true, error: `Could not ${verb} ${label}: ${outcome.error}` };
  const { archivedTo, closedPrs, warnings } = outcome.value;
  const what = mode === "archive" ? `Archived ${label} to ${archivedTo}` : `Deleted ${label}`;
  const prs = closedPrs.length ? ` · closed PR ${closedPrs.map((n) => `#${n}`).join(", ")}` : "";
  // The item is gone from the state by now; keep the flag only until the state says so.
  if (warnings.length) return { unhide: false, error: `${what}${prs}, but:\n${warnings.join("\n")}` };
  return { unhide: false, notice: `${what}${prs}.` };
}
