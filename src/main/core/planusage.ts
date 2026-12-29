// How much of the agents' plans is used, for the Stream Deck: Claude's 5-hour and weekly limits as Claude Code tells
// them, Copilot's premium requests as its runtime does. Asked through their own SDKs (no login of theirs is touched),
// only while something shows it, and then every few minutes; a running session's own word of a limit counts at once.
import type { PlanLimit, PlanUsage } from "../../shared/deckinfo.ts";

const STALE_MS = 5 * 60_000;
/** A failure is asked about again sooner, one that has no limits to tell of later. */
const FAILED_MS = 60_000;
const NONE_MS = 30 * 60_000;

const NAMES: Record<string, string> = { five_hour: "5 hours", seven_day: "Week", seven_day_opus: "Week, Opus", seven_day_sonnet: "Week, Sonnet" };
const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
const percent = (x: number): number => Math.max(0, Math.min(100, x));

/** The SDK's answer about the plan (its type says it may change: nothing in it is taken for granted). */
export function claudeLimits(raw: unknown): PlanUsage {
  const r = (raw && typeof raw === "object" ? raw : {}) as { rate_limits_available?: unknown; rate_limits?: unknown };
  const windows = (r.rate_limits && typeof r.rate_limits === "object" ? r.rate_limits : {}) as Record<string, { utilization?: unknown; utilization_precise?: unknown; resets_at?: unknown } | null>;
  const limits = Object.entries(NAMES).flatMap(([id, label]): PlanLimit[] => {
    const w = windows[id];
    const used = num(w?.utilization_precise) ?? num(w?.utilization);
    if (used === undefined) return [];
    const resets = typeof w?.resets_at === "string" ? Date.parse(w.resets_at) : NaN;
    return [{ id, label, used: percent(used), ...(Number.isNaN(resets) ? {} : { resets }) }];
  });
  return limits.length ? { limits } : { limits, none: true };
}
/** One limit, as a session tells of it while it works (used: a share of 1). */
export function claudeLimitEvent(info: { rateLimitType?: string; utilization?: number; resetsAt?: number; status?: string }): PlanLimit | undefined {
  const label = info.rateLimitType && NAMES[info.rateLimitType];
  const used = info.status === "rejected" ? 1 : num(info.utilization);
  if (!info.rateLimitType || !label || used === undefined) return undefined;
  const at = num(info.resetsAt);
  return { id: info.rateLimitType, label, used: percent(used <= 1 ? used * 100 : used), ...(at ? { resets: at < 1e12 ? at * 1000 : at } : {}) };
}
/** Copilot's premium requests of the month. */
export function copilotLimits(raw: unknown): PlanUsage {
  const all = ((raw && typeof raw === "object" ? (raw as { quotaSnapshots?: unknown }).quotaSnapshots : undefined) ?? {}) as Record<string, { isUnlimitedEntitlement?: boolean; remainingPercentage?: number; resetDate?: string } | undefined>;
  const q = all.premium_interactions ?? Object.values(all).find((x) => x && !x.isUnlimitedEntitlement);
  const left = num(q?.remainingPercentage);
  if (!q || q.isUnlimitedEntitlement || left === undefined) return { limits: [], none: true };
  const resets = q.resetDate ? Date.parse(q.resetDate) : NaN;
  return { limits: [{ id: "copilot", label: "Month", used: percent(100 - left), ...(Number.isNaN(resets) ? {} : { resets }) }] };
}

type Agent = "claude" | "copilot";
/** What is known, at once; asked for again behind it when that is old. */
export class PlanWatch {
  private known = new Map<Agent, { usage?: PlanUsage; next: number }>();
  private asking = new Set<Agent>();
  private ask: Record<Agent, () => Promise<PlanUsage>>;
  private changed: () => void;
  private failed: (agent: string, e: unknown) => void;

  constructor(ask: PlanWatch["ask"], changed: () => void, failed: PlanWatch["failed"] = () => {}) {
    this.ask = ask;
    this.changed = changed;
    this.failed = failed;
  }

  get(agent: Agent, now = Date.now()): PlanUsage | undefined {
    const k = this.known.get(agent);
    // A window that ended since is asked about at once: what was used of it is no longer.
    const ended = k?.usage?.limits.some((l) => l.resets !== undefined && l.resets < now) && k.next - now > FAILED_MS;
    if ((!k || now >= k.next || ended) && !this.asking.has(agent)) void this.fetch(agent);
    return k?.usage;
  }

  private async fetch(agent: Agent): Promise<void> {
    this.asking.add(agent);
    const had = this.known.get(agent)?.usage;
    try {
      const said = await this.ask[agent]();
      // What a session told stands where the plan itself cannot be asked about.
      const heard = this.known.get(agent)?.usage;
      const usage = said.none && heard?.limits.length ? heard : said;
      const now = Date.now();
      this.known.set(agent, { usage, next: now + (said.none ? NONE_MS : usage.limits.some((l) => l.resets !== undefined && l.resets < now) ? FAILED_MS : STALE_MS) });
    } catch (e) {
      this.failed(agent, e);
      this.known.set(agent, { usage: had ?? { limits: [], none: true }, next: Date.now() + FAILED_MS });
    } finally {
      this.asking.delete(agent);
      this.changed();
    }
  }

  /** A session said how far along a limit is. */
  heard(l: PlanLimit): void {
    const k = this.known.get("claude");
    const rest = k?.usage?.limits.filter((x) => x.id !== l.id) ?? [];
    this.known.set("claude", { usage: { limits: [...rest, l] }, next: k?.next ?? 0 });
    this.changed();
  }
}
