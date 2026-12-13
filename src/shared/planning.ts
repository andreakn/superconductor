// The Planning screen's view helpers: the statuses to filter by, the filters themselves (status and search), and
// the counts in the headings. An issue is told apart by its url (its site and key): one issue can sit in several concerts.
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

/** The search's terms: the query trimmed, lowercased and split on whitespace (none: no search). */
function termsOf(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Whether the issue matches the search: every term is found (case-insensitively, as a substring) in its key,
 * summary, status or type, or in its concert or orchestra (`ctx`, the group's). An empty query matches all.
 */
export function matchesQuery(issue: PlanningIssue, query: string, ctx: { line?: string; concert?: string } = {}): boolean {
  const terms = termsOf(query);
  if (!terms.length) return true;
  const text = [issue.key, issue.summary, issue.status, issue.type, ctx.concert, ctx.line].filter(Boolean).join("\n").toLowerCase();
  return terms.every((t) => text.includes(t));
}

/** The groups with only the issues matching the search (every group stays, maybe empty). */
export function filterByQuery(groups: PlanningGroup[], query: string): PlanningGroup[] {
  if (!termsOf(query).length) return groups;
  return groups.map((g) => ({ ...g, issues: g.issues.filter((i) => matchesQuery(i, query, g)) }));
}

/** How many distinct issues these groups hold (one in two concerts counts once). */
export function uniqueCount(groups: PlanningGroup[]): number {
  return new Set(groups.flatMap((g) => g.issues.map((i) => i.url))).size;
}

/** The fold id of an orchestra's heading in a section ("" the general Jira). */
export function lineFoldId(section: string, line: string | undefined): string {
  return `${section}|${line ?? ""}`;
}

/** The fold id of a concert's heading under an orchestra (no concert: the "Other" group). */
export function concertFoldId(section: string, line: string | undefined, concert: string | undefined): string {
  return `${lineFoldId(section, line)}|${concert ?? ""}`;
}

/**
 * Every heading id that folds in a section, as the screen shows it before the status filter: the section,
 * each orchestra (only when there is more than one) and each concert. Nothing but the section when the
 * section holds no issue at all (the screen then shows no groups).
 */
export function foldIds(section: string, all: PlanningGroup[]): string[] {
  const ids = [section];
  if (!all.some((g) => g.issues.length)) return ids;
  const lines = [...new Set(all.map((g) => g.line ?? ""))];
  for (const line of lines) {
    if (lines.length > 1) ids.push(lineFoldId(section, line));
    for (const g of all) if ((g.line ?? "") === line) ids.push(concertFoldId(section, line, g.concert));
  }
  return [...new Set(ids)];
}
