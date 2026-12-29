// Tuning: each repo's open security alerts on GitHub (Dependabot), per orchestra, and the prompt that tunes a
// repo up (fixes them in a sketch on autopilot). An orchestra tunes before every concert: routine upkeep.

export type Severity = "critical" | "high" | "medium" | "low";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

/** One open Dependabot alert, as Superconductor keeps it. */
export type TuningAlert = {
  number: number;
  severity: Severity;
  /** The vulnerable package and where it is declared. */
  package: string;
  ecosystem: string;
  manifest: string;
  /** "runtime" or "development" (GitHub's scope); unknown when GitHub cannot tell. */
  scope?: "runtime" | "development";
  /** "direct" or "transitive" when GitHub knows. */
  relationship?: "direct" | "transitive";
  ghsa: string;
  cve?: string;
  summary: string;
  /** e.g. ">= 7.0.0, < 7.30.1". */
  vulnerable: string;
  /** The first version without the flaw; none when there is no fix yet. */
  patched?: string;
  url: string;
  createdAt: string;
};

/** A repo's alerts as last read from GitHub. */
export type RepoTuning = {
  repo: string;
  /** The orchestra it plays in. */
  line?: string;
  alerts: TuningAlert[];
  /** Dependabot's own PRs open on the repo. */
  dependabotPrs: number;
  checkedAt: string;
  /** Why its alerts could not be read (Dependabot alerts off, no access…). */
  error?: string;
  /** Muted now (not the user's to tune): left out of the sidebar's count and listed last. */
  muted?: TuningMute;
};

/** A repo muted in Tuning: for good, or until a moment (ISO). Kept on its RepoEntry (`tuningMute`). */
export type TuningMute = { until?: string };

/** The mute in force at `now`: none when there is none or it has run out. */
export function muteInForce(mute: TuningMute | undefined, now: number): TuningMute | undefined {
  if (!mute) return undefined;
  if (mute.until === undefined) return mute;
  const t = Date.parse(mute.until);
  return Number.isFinite(t) && t > now ? mute : undefined;
}

const urgentOf = (r: RepoTuning) => r.alerts.filter((a) => a.severity === "critical" || a.severity === "high").length;
/** What needs the user in the sidebar's count: the critical and high alerts of the repos not muted. */
export const urgentCount = (v: TuningOverview | null) => v?.repos.reduce((n, r) => (r.muted ? n : n + urgentOf(r)), 0) ?? 0;
/** The same by repo, without those whose alerts could not be read (they count as none). */
export const urgentByRepo = (v: TuningOverview): Record<string, number> => Object.fromEntries(v.repos.filter((r) => !r.muted && !r.error).map((r) => [r.repo, urgentOf(r)]));

/** The mute for `days` days from `now`, or for good (null). */
export const muteFor = (days: number | null, now: number): TuningMute => (days === null ? {} : { until: new Date(now + days * 86_400_000).toISOString() });

export type TuningOverview = {
  repos: RepoTuning[];
  /** Repos left out: not on GitHub. */
  notOnGitHub: string[];
};

/** The alerts of one package in one manifest: what one bump fixes. */
export type TuningPackage = {
  key: string;
  package: string;
  ecosystem: string;
  manifest: string;
  severity: Severity;
  alerts: TuningAlert[];
  /** The patched versions its alerts name, lowest first (several where the repo has several major lines). */
  patched: string[];
  /** Some alert has no patched version yet. */
  unpatched: boolean;
  runtime: boolean;
};

const rank = (s: Severity) => SEVERITIES.indexOf(s);
export const worst = (list: { severity: Severity }[]): Severity | undefined => [...list].sort((a, b) => rank(a.severity) - rank(b.severity))[0]?.severity;

export const packageKey = (a: Pick<TuningAlert, "ecosystem" | "package" | "manifest">) => `${a.ecosystem}:${a.package}:${a.manifest}`;

/** Dotted versions compared part by part, numerically where both parts are numbers ("7.30.1" > "7.4.0"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/);
  const pb = b.split(/[.+-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "";
    const y = pb[i] ?? "";
    if (x === y) continue;
    if (/^\d+$/.test(x) && /^\d+$/.test(y)) return Number(x) - Number(y);
    return x.localeCompare(y);
  }
  return 0;
}

/** The alerts per package and manifest, the worst first (then by how many alerts). */
export function packagesOf(alerts: TuningAlert[]): TuningPackage[] {
  const by = new Map<string, TuningAlert[]>();
  for (const a of alerts) by.set(packageKey(a), [...(by.get(packageKey(a)) ?? []), a]);
  return [...by.entries()]
    .map(([key, list]) => {
      const a = list[0];
      return {
        key,
        package: a.package,
        ecosystem: a.ecosystem,
        manifest: a.manifest,
        severity: worst(list)!,
        alerts: [...list].sort((x, y) => rank(x.severity) - rank(y.severity) || x.number - y.number),
        patched: [...new Set(list.flatMap((x) => (x.patched ? [x.patched] : [])))].sort(compareVersions),
        unpatched: list.some((x) => !x.patched),
        runtime: list.some((x) => x.scope !== "development"),
      };
    })
    .sort((x, y) => rank(x.severity) - rank(y.severity) || y.alerts.length - x.alerts.length || x.package.localeCompare(y.package));
}

/** How many alerts of each severity. */
export function severityCounts(alerts: { severity: Severity }[]): Record<Severity, number> {
  const out: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const a of alerts) out[a.severity]++;
  return out;
}

const SEVERITY_OF: Record<string, Severity> = { critical: "critical", high: "high", medium: "medium", moderate: "medium", low: "low" };

/**
 * One alert from `gh api …/dependabot/alerts --jq` (ALERT_JQ: one object per line); null for what is not one.
 */
export function parseAlert(raw: unknown): TuningAlert | null {
  const r = raw as {
    number?: number;
    html_url?: string;
    created_at?: string;
    dependency?: { package?: { ecosystem?: string; name?: string }; manifest_path?: string; scope?: string | null; relationship?: string | null };
    advisory?: { ghsa_id?: string; cve_id?: string | null; summary?: string; severity?: string };
    vulnerable?: string | null;
    patched?: string | null;
  } | null;
  const name = r?.dependency?.package?.name;
  if (!r || typeof r.number !== "number" || !name) return null;
  const scope = r.dependency?.scope;
  const rel = r.dependency?.relationship;
  return {
    number: r.number,
    severity: SEVERITY_OF[r.advisory?.severity ?? ""] ?? "medium",
    package: name,
    ecosystem: r.dependency?.package?.ecosystem ?? "",
    manifest: r.dependency?.manifest_path ?? "",
    ...(scope === "runtime" || scope === "development" ? { scope } : {}),
    ...(rel === "direct" || rel === "transitive" ? { relationship: rel } : {}),
    ghsa: r.advisory?.ghsa_id ?? "",
    ...(r.advisory?.cve_id ? { cve: r.advisory.cve_id } : {}),
    summary: r.advisory?.summary ?? "",
    vulnerable: r.vulnerable ?? "",
    ...(r.patched ? { patched: r.patched } : {}),
    url: r.html_url ?? "",
    createdAt: r.created_at ?? "",
  };
}

/** What `gh api --jq` keeps of each alert (parseAlert reads it): one compact object per line. */
export const ALERT_JQ =
  ".[] | {number, html_url, created_at, dependency: {package: .dependency.package, manifest_path: .dependency.manifest_path, scope: .dependency.scope, relationship: .dependency.relationship}, advisory: {ghsa_id: .security_advisory.ghsa_id, cve_id: .security_advisory.cve_id, summary: .security_advisory.summary, severity: .security_advisory.severity}, vulnerable: .security_vulnerability.vulnerable_version_range, patched: .security_vulnerability.first_patched_version.identifier}";

/** A plain reason for what GitHub said when the alerts could not be read. */
export function alertsError(message: string): string {
  if (/Dependabot alerts are disabled/i.test(message)) return "Dependabot alerts are off for this repo (Settings → Code security).";
  if (/HTTP 403|Resource not accessible|must have admin/i.test(message)) return "No access to its security alerts (they need admin, maintain or security manager rights on GitHub).";
  if (/HTTP 404/.test(message)) return "GitHub does not know this repo, or hides its alerts from you.";
  return message.split("\n")[0];
}

/** A feature's title for tuning a repo up: the repo, and the packages when only some are tuned. */
export function tuneUpTitle(repo: string, packages: string[], all: boolean): string {
  const t = all || !packages.length ? `Tune up ${repo}` : `Tune up ${repo}: ${packages.join(", ")}`;
  return t.length > 48 ? `${t.slice(0, 47)}…` : t;
}

/**
 * What the tune-up's conductor is told: the alerts to fix, per package, and how. `goal`: whether autopilot merges
 * the PR ("merge") or fights until a human can review it ("review").
 */
export function tuneUpPrompt(repo: string, alerts: TuningAlert[], goal: "merge" | "review"): string {
  const pkgs = packagesOf(alerts);
  const lines = pkgs.map((p) => {
    const head = `### ${p.package} (${p.ecosystem}, ${p.manifest}${p.runtime ? "" : ", development only"})`;
    const items = p.alerts.map(
      (a) =>
        `- #${a.number} ${a.severity}${a.relationship ? `, ${a.relationship}` : ""}: ${a.summary} (${[a.ghsa, a.cve].filter(Boolean).join(", ")}). Vulnerable ${a.vulnerable || "(range unknown)"}; ${a.patched ? `patched in ${a.patched}` : "no patched version yet"}. ${a.url}`,
    );
    return [head, ...items].join("\n");
  });
  const counts = severityCounts(alerts);
  const tally = SEVERITIES.filter((s) => counts[s]).map((s) => `${counts[s]} ${s}`).join(", ");
  return [
    `Tune up ${repo}: fix these ${alerts.length} open Dependabot security alert${alerts.length === 1 ? "" : "s"} (${tally}), in ${pkgs.length} package${pkgs.length === 1 ? "" : "s"}.`,
    "",
    ...lines,
    "",
    "How:",
    "- Work in the repo's worktree; no need to propose other repos.",
    "- Move each package to a patched version: the smallest update that fixes every alert listed for it, on the major version the repo uses where a fix exists there.",
    "- A transitive dependency: update the direct dependency that pulls it in, if a release of it does; else pin the patched version with the package manager's own override (yarn `resolutions`, npm `overrides`, pnpm `pnpm.overrides`, NuGet central or transitive pinning, Maven/Gradle constraints…), and say so in the PR.",
    "- Regenerate lockfiles with the repo's own package manager and version (see packageManager, .nvmrc, global.json…); never edit a lockfile by hand.",
    "- Build and run the tests (and the linter, if the repo has one); fix what the updates break. An update that needs real code changes beyond that, or a new major version with breaking changes: leave it out and say why in the PR.",
    "- Alerts without a patched version: leave them and say so in the PR.",
    `- One PR for the repo. In its description, list the alerts fixed (by number, as links) and those left, with why. ${goal === "merge" ? "Autopilot merges it once CI and the review comments are clear, so be sure the build and tests pass." : "It is taken to ready for review, never merged by itself."}`,
    "- Dependabot closes its own alerts and PRs once the fix is on the default branch: do not close them yourself.",
  ].join("\n");
}
