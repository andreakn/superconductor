// Planning: the open Jira issues assigned to the user, and those naming the user as tester, in every
// Jira setup (the general one and each orchestra's own), grouped by the setup's concerts. A watch looks
// every few minutes for issues newly assigned to the user and announces them.
import type { JiraConcert, PlanningCurrent, PlanningGroup, PlanningIssue, PlanningNews, PlanningView } from "../../shared/types.ts";
import { concertClause, testerClause } from "./jira.ts";
import type { StateStore } from "./hallstores.ts";

/** A Jira setup to plan from: its client, or why there is none (no token, say). `line`: the orchestra (none: general). */
export type PlanningSetup = {
  /** Where its seen keys are kept: the orchestra and the site, so a new site starts afresh. */
  id: string;
  line?: string;
  jira: { search(jql: string, max?: number): Promise<PlanningIssue[]> } | { error: string };
  concerts?: JiraConcert[];
  testerField?: string;
};

const OPEN = "statusCategory != Done";
const ORDER = "ORDER BY updated DESC";
const label = (s: Pick<PlanningSetup, "line">) => (s.line ? `the ${s.line} orchestra's Jira` : "Jira");
/** An error as said of a setup ("Jira: the email or API token is wrong"), without Jira's own "Jira: ". */
const said = (e: unknown) => (e as Error).message.replace(/^Jira: /, "");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Issues per concert, in the concerts' order, then "Other" for those in none (only when there are any).
 * An issue in several concerts is under each. Concerts' issues missing from `all` (it is capped) still count.
 */
export function groupByConcert(concerts: string[], perConcert: Record<string, PlanningIssue[]>, all: PlanningIssue[]): PlanningGroup[] {
  const placed = new Set<string>();
  const groups: PlanningGroup[] = concerts
    .filter((c) => perConcert[c])
    .map((c) => {
      for (const i of perConcert[c]) placed.add(i.key);
      return { concert: c, issues: perConcert[c] };
    });
  const other = all.filter((i) => !placed.has(i.key));
  return other.length || !groups.length ? [...groups, { issues: other }] : groups;
}

/**
 * The general Jira's search has no project limit, so on a site an orchestra's Jira shares it also finds that
 * orchestra's issues. Those (the same url: the site and the key) are left to the orchestra's groups; a general
 * group they emptied goes, and a general setup left with nothing still shows one empty "Other".
 */
export function dedupeAcrossSetups(groups: PlanningGroup[]): PlanningGroup[] {
  const lined = new Set(groups.filter((g) => g.line).flatMap((g) => g.issues.map((i) => i.url)));
  if (!lined.size) return groups;
  const hadGeneral = groups.some((g) => !g.line);
  const out = groups.flatMap((g) => {
    if (g.line) return [g];
    const issues = g.issues.filter((i) => !lined.has(i.url));
    if (issues.length === g.issues.length) return [g];
    return issues.length ? [{ ...g, issues }] : [];
  });
  // The general setup's groups come first (it is the first setup), so its empty Other goes there too.
  return hadGeneral && !out.some((g) => !g.line) ? [{ issues: [] }, ...out] : out;
}

/** The issues in `groups` whose URL is in `marked`, once each (an issue in several concerts or lists), in the order they come. */
export function currentIssues(marked: string[], groups: PlanningGroup[]): PlanningCurrent[] {
  const wanted = new Set(marked);
  const seen = new Set<string>();
  const out: PlanningCurrent[] = [];
  for (const g of groups)
    for (const i of g.issues) {
      if (!wanted.has(i.url) || seen.has(i.url)) continue;
      seen.add(i.url);
      out.push({ ...i, ...(g.line ? { line: g.line } : {}), ...(g.concert ? { concert: g.concert } : {}) });
    }
  return out;
}

/** One kind of list (assigned, testing) in one setup: everything, and each concert's share. */
async function lists(setup: PlanningSetup, who: string, errors: string[]): Promise<{ groups: PlanningGroup[]; all: PlanningIssue[] }> {
  if ("error" in setup.jira) throw new Error(setup.jira.error);
  const jira = setup.jira;
  const all = await jira.search(`${who} AND ${OPEN} ${ORDER}`);
  const perConcert: Record<string, PlanningIssue[]> = {};
  const named = (setup.concerts ?? []).flatMap((c) => {
    const clause = concertClause(c);
    return clause ? [{ name: c.name, clause }] : [];
  });
  await Promise.all(
    named.map(async (c) => {
      try {
        perConcert[c.name] = await jira.search(`${c.clause} AND ${who} AND ${OPEN} ${ORDER}`);
      } catch (e) {
        errors.push(`Concert ${c.name} in ${label(setup)}: ${said(e)}`);
      }
    }),
  );
  const groups = groupByConcert(
    named.map((c) => c.name),
    perConcert,
    all,
  ).map((g) => ({ ...(setup.line ? { line: setup.line } : {}), ...g }));
  return { groups, all };
}

/**
 * The Planning screen for these setups. A setup that fails (no token, a wrong one, Jira unreachable) is an
 * entry in `errors`; the others still load. `assignedBy` has each setup's assigned issues that loaded.
 */
export async function loadPlanning(setups: PlanningSetup[], now = Date.now(), marked: string[] = []): Promise<PlanningView & { assignedBy: Record<string, PlanningIssue[]> }> {
  const assignedBy: Record<string, PlanningIssue[]> = {};
  const done = await Promise.all(
    setups.map(async (s) => {
      // Each setup's own, so they are said in the setups' order however the searches finish.
      const errors: string[] = [];
      const assigned = await lists(s, "assignee = currentUser()", errors).catch((e: Error) => {
        errors.push(`${cap(label(s))}: ${said(e)}`);
        return null;
      });
      if (assigned) assignedBy[s.id] = assigned.all;
      const tester = testerClause(s.testerField);
      // A setup that failed already said so: its tester list is not tried again.
      const testing = assigned && tester ? await lists(s, tester, errors).catch((e: Error) => (errors.push(`Tester field in ${label(s)}: ${said(e)}`), null)) : null;
      return { assigned: assigned?.groups ?? [], testing: testing?.groups ?? [], errors };
    }),
  );
  // An issue both the general Jira and an orchestra's found is shown once, under the orchestra.
  // `assignedBy` keeps each setup's own, so the new-issue watch sees what it always did.
  const assigned = dedupeAcrossSetups(done.flatMap((d) => d.assigned));
  const testing = dedupeAcrossSetups(done.flatMap((d) => d.testing));
  return {
    assigned,
    testing,
    current: currentIssues(marked, [...assigned, ...testing]),
    errors: done.flatMap((d) => d.errors),
    fetchedAt: now,
    setups: setups.length,
    noTester: setups.filter((s) => !testerClause(s.testerField)).map((s) => s.line ?? ""),
    assignedBy,
  };
}

/** The keys in `now` not in `seen`; none when nothing was seen before (the first look only takes note). */
export function newKeys(seen: string[] | undefined, now: string[]): string[] {
  if (!seen) return [];
  const before = new Set(seen);
  return [...new Set(now)].filter((k) => !before.has(k));
}

export type PlanningWatchDeps = {
  store: StateStore;
  /** The Jira setups now (the config can change while the app runs). */
  setups: () => PlanningSetup[];
  notify: (news: PlanningNews) => void;
};

/** Every few minutes, the issues assigned to the user in each Jira setup: new ones are announced. */
export class PlanningWatch {
  private d: PlanningWatchDeps;
  private timer?: NodeJS.Timeout;

  constructor(d: PlanningWatchDeps) {
    this.d = d;
  }

  /** First look after a short while (the app has just started), then every `everyMs`. */
  start(everyMs = 5 * 60_000, firstMs = 20_000): void {
    setTimeout(() => void this.poll().catch(() => {}), firstMs).unref?.();
    this.timer = setInterval(() => void this.poll().catch(() => {}), everyMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** The assigned issues only (one search per setup); returns the new ones, which are announced. */
  async poll(): Promise<PlanningNews["issues"]> {
    const found: Record<string, PlanningIssue[]> = {};
    const setups = this.d.setups();
    await Promise.all(
      setups.map(async (s) => {
        if ("error" in s.jira) return;
        // A setup that cannot be reached now is left as it was seen.
        const issues = await s.jira.search(`assignee = currentUser() AND ${OPEN} ${ORDER}`).catch(() => null);
        if (issues) found[s.id] = issues;
      }),
    );
    return this.take(setups, found);
  }

  /** The whole Planning screen; its assigned issues count as a look (new ones are announced). */
  async load(): Promise<PlanningView> {
    const setups = this.d.setups();
    const marked = this.d.store.get().planningCurrent ?? [];
    const { assignedBy, ...view } = await loadPlanning(setups, Date.now(), marked);
    this.take(setups, assignedBy);
    // Marks of issues that are no longer in the lists are dropped, but only when everything was read:
    // a Jira that failed (or has no tester field) may be hiding them.
    if (marked.length && !view.errors.length && !view.noTester.length) {
      const shown = new Set(view.current.map((i) => i.url));
      const kept = marked.filter((u) => shown.has(u));
      if (kept.length !== marked.length) this.d.store.update((st) => ({ ...st, planningCurrent: kept }));
    }
    return view;
  }

  /** Marks (`on`) or unmarks the issue with this URL as current. */
  setCurrent(url: string, on: boolean): void {
    const marked = this.d.store.get().planningCurrent ?? [];
    const next = on ? [...new Set([...marked, url])] : marked.filter((u) => u !== url);
    if (next.length !== marked.length) this.d.store.update((st) => ({ ...st, planningCurrent: next }));
  }

  /** Notes what each setup that loaded has now, and announces what is new there. */
  private take(setups: PlanningSetup[], found: Record<string, PlanningIssue[]>): PlanningNews["issues"] {
    const seen = this.d.store.get().planningSeen ?? {};
    const fresh: PlanningNews["issues"] = [];
    const next = { ...seen };
    for (const s of setups) {
      const issues = found[s.id];
      if (!issues) continue;
      const keys = issues.map((i) => i.key);
      const added = new Set(newKeys(seen[s.id], keys));
      fresh.push(...issues.filter((i) => added.has(i.key)).map((i) => ({ ...i, ...(s.line ? { line: s.line } : {}) })));
      next[s.id] = [...keys].sort();
    }
    if (JSON.stringify(next) !== JSON.stringify(seen)) this.d.store.update((st) => ({ ...st, planningSeen: next }));
    if (fresh.length) this.d.notify({ issues: fresh });
    return fresh;
  }
}
