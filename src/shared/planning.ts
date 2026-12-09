// The Planning screen's view helpers: the statuses to filter by, the filter itself, and the counts in the
// headings. An issue is told apart by its url (its site and key): one issue can sit in several concerts.
import type { PlanningGroup, PlanningIssue } from "./types.ts";

const ORDER: Record<PlanningIssue["category"], number> = { new: 0, indeterminate: 1, done: 2 };

/** Each status in these lists, with how many distinct issues have it: by category (to do, in progress, done), then name. */
export function statusesOf(lists: PlanningGroup[][]): { status: string; category: PlanningIssue["category"]; count: number }[] {
  const by = new Map<string, { category: PlanningIssue["category"]; urls: Set<string> }>();
  for (const g of lists.flat())
    for (const i of g.issues) {
      const s = by.get(i.status) ?? { category: i.category, urls: new Set<string>() };
      s.urls.add(i.url);
      by.set(i.status, s);
    }
  return [...by]
    .map(([status, s]) => ({ status, category: s.category, count: s.urls.size }))
    .sort((a, b) => (ORDER[a.category] ?? 9) - (ORDER[b.category] ?? 9) || a.status.localeCompare(b.status));
}

/** The groups without the issues whose status is hidden (every group stays, maybe empty). */
export function filterByStatus(groups: PlanningGroup[], hidden: Set<string>): PlanningGroup[] {
  if (!hidden.size) return groups;
  return groups.map((g) => ({ ...g, issues: g.issues.filter((i) => !hidden.has(i.status)) }));
}

/** How many distinct issues these groups hold (one in two concerts counts once). */
export function uniqueCount(groups: PlanningGroup[]): number {
  return new Set(groups.flatMap((g) => g.issues.map((i) => i.url))).size;
}
