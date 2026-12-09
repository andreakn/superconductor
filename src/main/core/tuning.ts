// Tuning: each repo's open Dependabot alerts, read through gh (which owns the GitHub login) and kept for a while,
// so the sidebar's count and the Tuning view do not ask GitHub on every look. Two gh calls per repo: its alerts
// and Dependabot's open PRs. A repo asked again while it is being read waits for the same answer.
import { ALERT_JQ, alertsError, parseAlert, type RepoTuning, type TuningAlert } from "../../shared/tuning.ts";
import { run as runCommand } from "./run.ts";

export type Runner = (file: string, args: string[], cwd: string) => Promise<string>;

/** How long a repo's alerts are good for before they are read again (unless asked for afresh). */
export const TUNING_FRESH_MS = 30 * 60_000;

export class Tuning {
  private run: Runner;
  private now: () => number;
  private cache = new Map<string, RepoTuning>();
  private reading = new Map<string, Promise<RepoTuning>>();

  constructor(run: Runner = (f, a, cwd) => runCommand(f, a, cwd, undefined, 60_000), now: () => number = Date.now) {
    this.run = run;
    this.now = now;
  }

  /** A repo's alerts: the kept ones while fresh, else (or with `force`) read from GitHub now. */
  async repo(repo: { name: string; path: string; line?: string }, force = false): Promise<RepoTuning> {
    const kept = this.cache.get(repo.name);
    if (!force && kept && this.now() - Date.parse(kept.checkedAt) < TUNING_FRESH_MS) return kept;
    const under = this.reading.get(repo.name);
    if (under) return under;
    const p = this.read(repo).finally(() => this.reading.delete(repo.name));
    this.reading.set(repo.name, p);
    return p;
  }

  /** What is kept for a repo, fresh or not (nothing read). */
  kept(name: string): RepoTuning | undefined {
    return this.cache.get(name);
  }

  private async read(repo: { name: string; path: string; line?: string }): Promise<RepoTuning> {
    const checkedAt = new Date(this.now()).toISOString();
    const base = { repo: repo.name, ...(repo.line ? { line: repo.line } : {}), checkedAt };
    let out: RepoTuning;
    try {
      const [alerts, prs] = await Promise.all([
        this.run("gh", ["api", "--paginate", "repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100", "--jq", ALERT_JQ], repo.path),
        this.run("gh", ["pr", "list", "--author", "app/dependabot", "--state", "open", "--limit", "100", "--json", "number"], repo.path).catch(() => "[]"),
      ]);
      const list = alerts
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => parseAlert(JSON.parse(l)))
        .filter((a): a is TuningAlert => a !== null);
      out = { ...base, alerts: list, dependabotPrs: (JSON.parse(prs || "[]") as unknown[]).length };
    } catch (e) {
      out = { ...base, alerts: [], dependabotPrs: 0, error: alertsError((e as { stderr?: string }).stderr?.trim() || (e as Error).message) };
    }
    this.cache.set(repo.name, out);
    return out;
  }
}
