// What the agents used, added up for the Usage view: by model, orchestra, repo and week, from the liner
// notes (archived features) and the live features' transcripts together. Pure: main reads the files and
// the chats (index.ts, "usage:summary"); the window filters a period and rolls the rows up. Decision: see
// DECISIONS.md ("Usage view").
import { keepsOwnPast, type LastingEvent } from "./chat.ts";
import { count, dayOf, money, type NoteRecord, tokenSum, weekStart } from "./linernotes.ts";

/** What one model used in a row: cost (Claude) and tokens. */
export type ModelAmount = { costUsd?: number; tokens: number };

/**
 * One piece of usage: a live chat's turn, or an archived feature's whole note.
 * `repos`: the repos it is split over evenly (a repo chat: its own repo only).
 */
export type UsageRow = {
  /** The feature's key (a live feature's id, an archived note's path): rows of one feature share it. */
  feature: string;
  /** Its name in the window: the title, else the song. */
  label: string;
  /** Its orchestra (none: no orchestra). */
  line?: string;
  repos: string[];
  /** When it was used (ISO): the turn's end, or the archived feature's end. */
  at: string;
  costUsd?: number;
  tokens?: number;
  models: Record<string, ModelAmount>;
  /** An archived note: the models' amounts are its share percentages of the total, not recorded per model. */
  estimated?: boolean;
};

export type UsageGroup = { key: string; costUsd?: number; tokens: number };
export type UsageRollup = {
  total: { costUsd?: number; tokens: number; features: number };
  byModel: UsageGroup[];
  byLine: UsageGroup[];
  byRepo: UsageGroup[];
  /** Key: the week's Monday as yyyy-mm-dd (local time), oldest first. */
  byWeek: UsageGroup[];
  /** Key: the row's `feature`; with its label and its last use. */
  byFeature: (UsageGroup & { label: string; at: string })[];
  /** Some per-model amounts are estimated from archived notes' shares. */
  estimated: boolean;
};

export const NO_LINE = "";
export const NO_REPO = "";
export const UNKNOWN_MODEL = "unknown";

const add = (g: { costUsd?: number; tokens: number }, costUsd: number | undefined, tokens: number, part = 1) => {
  if (costUsd !== undefined) g.costUsd = (g.costUsd ?? 0) + costUsd * part;
  g.tokens += tokens * part;
};
/** Biggest first: by cost, then tokens, then name. */
const byAmount = (a: UsageGroup, b: UsageGroup) => (b.costUsd ?? 0) - (a.costUsd ?? 0) || b.tokens - a.tokens || a.key.localeCompare(b.key);

/** A group in a few words, as usageText does: its cost, else (Copilot reports no money) its tokens; "—" for nothing. */
export function amountText(g: { costUsd?: number; tokens: number }): string {
  if (g.costUsd !== undefined && g.costUsd > 0) return money(g.costUsd);
  return g.tokens > 0 ? `${count(Math.round(g.tokens))} tokens` : "—";
}

/** The amount a chart or bar measures a group by: cost when any group has one, else tokens. */
export const measureOf = (groups: UsageGroup[]): "cost" | "tokens" => (groups.some((g) => (g.costUsd ?? 0) > 0) ? "cost" : "tokens");

/** Totals by model, orchestra, repo, ISO week (Monday start) and feature. */
export function usageRollup(rows: UsageRow[]): UsageRollup {
  const total = { tokens: 0 } as UsageRollup["total"];
  const maps = { model: new Map<string, UsageGroup>(), line: new Map<string, UsageGroup>(), repo: new Map<string, UsageGroup>(), week: new Map<string, UsageGroup>() };
  const features = new Map<string, UsageGroup & { label: string; at: string }>();
  const group = (m: Map<string, UsageGroup>, key: string) => m.get(key) ?? (m.set(key, { key, tokens: 0 }), m.get(key)!);
  let estimated = false;
  for (const r of rows) {
    const tokens = r.tokens ?? 0;
    if (!((r.costUsd ?? 0) > 0) && tokens <= 0) continue;
    add(total, r.costUsd, tokens);
    add(group(maps.line, r.line ?? NO_LINE), r.costUsd, tokens);
    const repos = r.repos.length ? r.repos : [NO_REPO];
    for (const repo of repos) add(group(maps.repo, repo), r.costUsd, tokens, 1 / repos.length);
    const t = Date.parse(r.at);
    if (Number.isFinite(t)) add(group(maps.week, dayOf(new Date(weekStart(t)).toISOString())), r.costUsd, tokens);
    const models = Object.entries(r.models);
    if (models.length) for (const [m, u] of models) add(group(maps.model, m), u.costUsd, u.tokens);
    else add(group(maps.model, UNKNOWN_MODEL), r.costUsd, tokens);
    if (r.estimated && models.length) estimated = true;
    const f = features.get(r.feature) ?? { key: r.feature, label: r.label, at: r.at, tokens: 0 };
    add(f, r.costUsd, tokens);
    if (r.at > f.at) f.at = r.at;
    features.set(r.feature, f);
  }
  total.features = features.size;
  return {
    total,
    byModel: [...maps.model.values()].sort(byAmount),
    byLine: [...maps.line.values()].sort(byAmount),
    byRepo: [...maps.repo.values()].sort(byAmount),
    byWeek: [...maps.week.values()].sort((a, b) => a.key.localeCompare(b.key)),
    byFeature: [...features.values()].sort(byAmount),
    estimated,
  };
}

/**
 * The archived features' rows: one per feature note (a movement's note is inside its feature's, as in the
 * liner notes' index), at its end. Its models get their share percentage of its total cost and tokens.
 */
export function noteRows(records: NoteRecord[]): UsageRow[] {
  return records
    .filter((r) => r && !r.movement && r.metrics?.total && typeof r.endedAt === "string")
    .map((r) => {
      const costUsd = r.metrics.total.costUsd;
      const tokens = tokenSum(r.metrics.total.tokens);
      const models: Record<string, ModelAmount> = {};
      for (const s of r.metrics.total.models ?? []) models[s.model] = { ...(costUsd !== undefined ? { costUsd: (costUsd * s.pct) / 100 } : {}), tokens: (tokens * s.pct) / 100 };
      return {
        feature: `note:${r.path}`,
        label: r.title || r.song,
        ...(r.line ? { line: r.line } : {}),
        repos: r.repos ?? [],
        at: r.endedAt,
        ...(costUsd !== undefined ? { costUsd } : {}),
        tokens,
        models,
        estimated: true,
      };
    });
}

export type LiveFeature = { id: string; name: string; title?: string; line?: string; repos: string[]; createdAt?: string };
export type LiveChat = { repo?: string; createdAt?: string; events: LastingEvent[] };

/**
 * A live feature's rows: one per turn its chats reported usage for, at the turn's end, with the models as
 * reported. Turns before a `continued` belong to the archived feature it continues (its own note), so they
 * are left out, as ChatStore.usageOf does. A repo chat's turns go to its repo; the central chat's are split
 * over the feature's repos.
 */
export function liveRows(f: LiveFeature, chats: LiveChat[]): UsageRow[] {
  const out: UsageRow[] = [];
  for (const c of chats) {
    // A rewind's or a switch's marker is not such a boundary: what came before it is this feature's own.
    const from = c.events.findLastIndex((e) => e.t === "continued" && !keepsOwnPast(e.how)) + 1;
    let lastAt = c.createdAt ?? f.createdAt;
    for (const e of c.events.slice(from)) {
      if (e.t === "user" && e.at) lastAt = e.at;
      if (e.t !== "result") continue;
      const at = e.at ?? lastAt;
      if (!at) continue;
      const models: Record<string, ModelAmount> = {};
      for (const [m, u] of Object.entries(e.models ?? {})) models[m] = { ...(u.costUsd !== undefined ? { costUsd: u.costUsd } : {}), tokens: tokenSum(u.tokens) };
      const tokens = e.tokens ? tokenSum(e.tokens) : Object.values(models).reduce((s, m) => s + m.tokens, 0);
      if (!((e.costUsd ?? 0) > 0) && tokens <= 0) continue;
      out.push({
        feature: f.id,
        label: f.title || f.name,
        ...(f.line ? { line: f.line } : {}),
        repos: c.repo ? [c.repo] : f.repos,
        at,
        ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}),
        tokens,
        models,
      });
    }
  }
  return out;
}
