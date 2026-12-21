// External sites the agents' Screenshot and ReadPage may open (#180), by origin (shared/pageurls.ts siteOf), as
// the user allowed them: for one feature (sites.json in its folder) or for a repo in every feature of a hall
// (sites.json beside the hall's state file, keyed by repo; never in the repo). Read from disk on every call, so a
// site allowed or revoked counts at once, in the tools and in the preview session's guard alike.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type AllowedSite, type SiteScope, siteOf } from "../../shared/pageurls.ts";
import type { Feature, Result } from "../../shared/types.ts";

export type SitesDeps = {
  /** Every feature the app knows (all halls). */
  features: () => Feature[];
  /** The hall a feature is in (by its own hall, never the shown one). */
  hallOf: (featureId: string) => string;
  /** Every hall's id. */
  halls: () => string[];
  /** The folder a hall keeps its state in (the one holding its state.json). */
  stateDir: (hall: string) => string;
};

type FeatureFile = { sites: string[] };
type HallFile = { repos: Record<string, string[]> };

const readJson = <T>(file: string, empty: T): T => {
  if (!existsSync(file)) return empty;
  try {
    return { ...empty, ...(JSON.parse(readFileSync(file, "utf8")) as T) };
  } catch {
    return empty;
  }
};

const writeJson = (file: string, v: unknown) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(v, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
};

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const sameScope = (a: SiteScope, b: SiteScope) => (a === "feature" ? b === "feature" : b !== "feature" && a.repo === b.repo);
/** The repos a feature's sites follow: its own, or (a Coda run, which has none) those of the feature it learns from. */
const reposOf = (f: Feature) => (f.codaFor && !f.repos.length ? f.codaFor.repos : f.repos.map((r) => r.name));

export class Sites {
  private d: SitesDeps;

  constructor(deps: SitesDeps) {
    this.d = deps;
  }

  private featureFile = (f: Feature) => join(f.folder, "sites.json");
  private hallFile = (hall: string) => join(this.d.stateDir(hall), "sites.json");
  private feature = (id: string) => this.d.features().find((f) => f.id === id);

  private ownSites(f: Feature): string[] {
    return strings(readJson<FeatureFile>(this.featureFile(f), { sites: [] }).sites);
  }

  private hallRepos(hall: string): Record<string, string[]> {
    const repos = readJson<HallFile>(this.hallFile(hall), { repos: {} }).repos;
    return repos && typeof repos === "object" ? Object.fromEntries(Object.entries(repos).map(([k, v]) => [k, strings(v)])) : {};
  }

  /** A feature's allowed sites, each with where it comes from (this feature, or one of its repos). */
  list(featureId: string): AllowedSite[] {
    const f = this.feature(featureId);
    if (!f) return [];
    const repos = this.hallRepos(this.d.hallOf(f.id));
    return [
      ...this.ownSites(f).map((site): AllowedSite => ({ site, scope: "feature" })),
      ...reposOf(f).flatMap((repo) => (repos[repo] ?? []).map((site): AllowedSite => ({ site, scope: { repo } }))),
    ];
  }

  /** The sites a feature's agents may open: its own ∪ each of its repos'. */
  allowedFor(featureId: string): string[] {
    return [...new Set(this.list(featureId).map((s) => s.site))];
  }

  /** Every site allowed anywhere (all features, all repos, all halls): what the shared preview session admits. */
  allAllowed(): string[] {
    const out = new Set<string>();
    for (const f of this.d.features()) if (!f.archived) for (const s of this.ownSites(f)) out.add(s);
    for (const hall of this.d.halls()) for (const list of Object.values(this.hallRepos(hall))) for (const s of list) out.add(s);
    return [...out];
  }

  /** Allows a site (an origin; any URL on it is cut to its origin) for the feature, or for one of its repos in every feature. */
  allow(featureId: string, url: string, scope: SiteScope): Result<string> {
    const f = this.feature(featureId);
    if (!f) return { ok: false, error: "Unknown feature." };
    const site = siteOf(url);
    if (!site) return { ok: false, error: `Not an http(s) site: ${url}` };
    if (scope === "feature") {
      const sites = this.ownSites(f);
      if (!sites.includes(site)) writeJson(this.featureFile(f), { sites: [...sites, site] });
      return { ok: true, value: site };
    }
    if (!reposOf(f).includes(scope.repo)) return { ok: false, error: `No repo "${scope.repo}" in this feature.` };
    const hall = this.d.hallOf(f.id);
    const repos = this.hallRepos(hall);
    const sites = repos[scope.repo] ?? [];
    if (!sites.includes(site)) writeJson(this.hallFile(hall), { repos: { ...repos, [scope.repo]: [...sites, site] } });
    return { ok: true, value: site };
  }

  /** Takes a site back from the feature, or from a repo (in every feature of the hall). */
  revoke(featureId: string, site: string, scope: SiteScope): Result<void> {
    const f = this.feature(featureId);
    if (!f) return { ok: false, error: "Unknown feature." };
    if (!this.list(featureId).some((s) => s.site === site && sameScope(s.scope, scope))) return { ok: false, error: "That site is not allowed there." };
    if (scope === "feature") {
      writeJson(this.featureFile(f), { sites: this.ownSites(f).filter((s) => s !== site) });
    } else {
      const hall = this.d.hallOf(f.id);
      const repos = this.hallRepos(hall);
      const rest = (repos[scope.repo] ?? []).filter((s) => s !== site);
      const { [scope.repo]: _gone, ...others } = repos;
      writeJson(this.hallFile(hall), { repos: rest.length ? { ...others, [scope.repo]: rest } : others });
    }
    return { ok: true, value: undefined };
  }
}
