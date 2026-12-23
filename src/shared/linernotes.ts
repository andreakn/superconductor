// Liner notes: a summary per archived feature (and per finished movement),
// with what it was about, its PRs, screenshots and metrics, written as a
// static site under the liner-notes root (core/linernotes.ts writes it).
// Everything here is pure: the feature's status following its work
// (autoStatus), telling the user's prompts from Superconductor's cues
// (isCue), the metrics (featureMetrics), and the HTML. The content is built
// from what the feature holds, with no model call, except the opt-in summary
// (core/notesummary.ts). Decisions: see DECISIONS.md (308, 400).
import type { LastingEvent } from "./chat.ts";
import { roman } from "./movements.ts";
import type { Feature, FeatureOverview, FeatureSize, FeatureStatus, StatusChange, WishCarrier, WishStage } from "./types.ts";
import { wishName } from "./wishes.ts";

export type { StatusChange };

// ---------------------------------------------------------------- status

/** The phases metrics are split into, from the feature's status. */
export type Phase = "planning" | "implementing" | "verifying";
export const PHASES: Phase[] = ["planning", "implementing", "verifying"];
export const PHASE_LABELS: Record<Phase, string> = { planning: "Planning", implementing: "Implementing", verifying: "Verifying" };
/** waiting, paused and done count only toward the total. */
export function phaseOf(s: FeatureStatus | undefined): Phase | null {
  return s === "planning" ? "planning" : s === "active" || s === undefined ? "implementing" : s === "review" ? "verifying" : null;
}

const RANK: Partial<Record<FeatureStatus, number>> = { planning: 0, active: 1, review: 2, done: 3 };

/** A wish's stage as the status of its feature (none: leave it as it is). */
export const WISH_STATUS: Partial<Record<WishStage, FeatureStatus>> = {
  triaging: "planning",
  planned: "planning",
  implementing: "active",
  verifying: "review",
  pr: "review",
  merged: "done",
};

/**
 * How far the work in these repos is: started once one has changes, in review once a PR is open, done once every PR
 * is merged or closed (one merged) and nothing is left over; null: not started.
 */
export function workStage(repos: FeatureOverview["repos"]): "active" | "review" | "done" | null {
  const done = repos.every((r) => !r.local?.uncommitted && (r.pr ? r.pr.state === "MERGED" || r.pr.state === "CLOSED" : !r.local?.aheadBase)) && repos.some((r) => r.pr?.state === "MERGED");
  if (done) return "done";
  if (repos.some((r) => r.pr?.state === "OPEN" || r.pr?.state === "DRAFT")) return "review";
  return repos.some((r) => (r.local?.uncommitted ?? 0) > 0 || (r.local?.aheadBase ?? 0) > 0) ? "active" : null;
}

/**
 * The status the feature's work says it has now, when that differs from its own (null: no change).
 * A wish follows its stage both ways; any other feature only moves forward: planning → active once a
 * repo has changes, → review once a PR is open, → done once every PR is merged or closed (one merged).
 * Paused and waiting are the user's: never touched.
 */
export function autoStatus(f: Pick<Feature, "status" | "kind" | "archived" | "wish">, ov: Pick<FeatureOverview, "repos"> | null, wishStage?: WishStage): FeatureStatus | null {
  if (f.kind === "chat" || f.archived) return null;
  const cur = f.status ?? "active";
  if (cur === "paused" || cur === "waiting") return null;
  if (f.wish) {
    const to = wishStage ? WISH_STATUS[wishStage] : undefined;
    return to && to !== cur ? to : null;
  }
  if (!ov?.repos.length) return null;
  const to: FeatureStatus = workStage(ov.repos) ?? cur;
  return (RANK[to] ?? -1) > (RANK[cur] ?? -1) ? to : null;
}

// ---------------------------------------------------------------- prompts and cues

/** How Superconductor's own messages to chats begin (for transcripts from before `by` was recorded). */
const CUE_OPENINGS: RegExp[] = [
  /^Message from /,
  /^Autopilot: /,
  /^Fight: /,
  /^You are the agent for the /,
  /^You are working on wish #/,
  /^Triage a wish /,
  /^Verify the work on wish #/,
  /^Verification (passed|found|failed)/,
  /^Run the coda for /,
  /^Superconductor (was restarted|asks|needs)/,
  /^Open a (draft )?pull request for /,
  /^The \S+ repo's work went into /,
  /^CI fails on /,
  /^(Rebasing|Merging) the \S+ repo's branch/,
  /^Merging \S+ into the \S+ repo's branch/,
  /^PR #\d+ of the \S+ repo /,
  /^\/copilot-review\b/,
  /^\S+(, \S+)* reviewed PR #\d+ and left /,
  /^I have done this step from my to-do list: /,
];

/** Whether a message to a chat was Superconductor's (a cue) rather than the user's, by its words. "Note from the user" is the user's. */
export const isCue = (text: string): boolean => CUE_OPENINGS.some((re) => re.test(text.trimStart()));

/** Who sent a user event: recorded, else told by its words (`estimated`). */
export function promptBy(e: Extract<LastingEvent, { t: "user" }>): { by: "you" | "superconductor"; estimated: boolean } {
  if (e.by) return { by: e.by, estimated: false };
  return { by: isCue(e.text) ? "superconductor" : "you", estimated: true };
}

// ---------------------------------------------------------------- usage

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type ModelUse = { costUsd?: number; tokens: Tokens };
/** What one turn used, as the agent reports it (Claude: cost, tokens and models; Copilot: tokens and models). */
export type TurnUsage = { costUsd?: number; tokens?: Tokens; models?: Record<string, ModelUse> };

export const ZERO_TOKENS: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
export const addTokens = (a: Tokens, b: Tokens | undefined): Tokens =>
  b ? { input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite } : a;
const subTokens = (a: Tokens, b: Tokens | undefined): Tokens =>
  b ? { input: a.input - b.input, output: a.output - b.output, cacheRead: a.cacheRead - b.cacheRead, cacheWrite: a.cacheWrite - b.cacheWrite } : a;
const negative = (t: Tokens) => t.input < 0 || t.output < 0 || t.cacheRead < 0 || t.cacheWrite < 0;
export const tokenSum = (t: Tokens | undefined) => (t ? t.input + t.output + t.cacheRead + t.cacheWrite : 0);

/** Adds one usage to another (summing a session's turns). */
export function addUsage(a: TurnUsage, b: TurnUsage): TurnUsage {
  const models: Record<string, ModelUse> = { ...(a.models ?? {}) };
  for (const [m, u] of Object.entries(b.models ?? {})) {
    const was = models[m];
    models[m] = {
      ...(was?.costUsd !== undefined || u.costUsd !== undefined ? { costUsd: (was?.costUsd ?? 0) + (u.costUsd ?? 0) } : {}),
      tokens: addTokens(was?.tokens ?? ZERO_TOKENS, u.tokens),
    };
  }
  return {
    ...(a.costUsd !== undefined || b.costUsd !== undefined ? { costUsd: (a.costUsd ?? 0) + (b.costUsd ?? 0) } : {}),
    ...(a.tokens || b.tokens ? { tokens: addTokens(a.tokens ?? ZERO_TOKENS, b.tokens) } : {}),
    ...(Object.keys(models).length ? { models } : {}),
  };
}

/**
 * One turn's usage from Claude Code's running totals: its result messages carry the cost and model
 * usage cumulative for the session (a resumed session starting from the total its transcript saved;
 * /clear resetting it). `prev`: the totals at the end of the turn before (or what the chat recorded
 * so far, after a resume). A total that went down means it was reset: the whole of it is this turn's.
 */
export function usageDelta(prev: TurnUsage | undefined, cur: TurnUsage): TurnUsage {
  if (!prev) return cur;
  const models: Record<string, ModelUse> = {};
  let reset = (cur.costUsd ?? 0) < (prev.costUsd ?? 0) - 1e-9;
  for (const [m, u] of Object.entries(cur.models ?? {})) {
    const p = prev.models?.[m];
    const tokens = subTokens(u.tokens, p?.tokens);
    const cost = u.costUsd !== undefined ? u.costUsd - (p?.costUsd ?? 0) : undefined;
    if (negative(tokens) || (cost ?? 0) < -1e-9) reset = true;
    if (tokenSum(tokens) > 0 || (cost ?? 0) > 1e-9) models[m] = { ...(cost !== undefined ? { costUsd: cost } : {}), tokens };
  }
  if (reset) return cur;
  return {
    ...(cur.costUsd !== undefined ? { costUsd: Math.max(0, cur.costUsd - (prev.costUsd ?? 0)) } : {}),
    ...(Object.keys(models).length ? { models, tokens: Object.values(models).reduce((t, m) => addTokens(t, m.tokens), ZERO_TOKENS) } : cur.tokens ? { tokens: ZERO_TOKENS } : {}),
  };
}

// ---------------------------------------------------------------- metrics

/** A span of time the feature was on screen while the user was there. */
export type WatchSpan = { from: string; to: string };

export type MetricsChat = { model?: string; events: LastingEvent[] };
export type MetricsInput = {
  /** The window counted: the feature's life (created → archived), or a movement's. */
  from: string;
  to: string;
  statusLog?: StatusChange[];
  chats: MetricsChat[];
  watch: WatchSpan[];
};

export type ModelShare = { model: string; pct: number };
export type PhaseMetrics = {
  spentMs: number;
  lookedMs: number;
  yourPrompts: number;
  cues: number;
  computeMs: number;
  /** Absent: no turn reported a cost. */
  costUsd?: number;
  tokens?: Tokens;
  models: ModelShare[];
};
export type FeatureMetrics = {
  /** Some numbers were told from words or a missing status log, not recorded (older features). */
  estimated: boolean;
  /** What the model shares are of: cost, else tokens, else compute time by the chat's model. */
  modelBasis: "cost" | "tokens" | "compute";
  total: PhaseMetrics;
  /** Per phase; absent when there is no status log to tell them apart. */
  phases?: Record<Phase, PhaseMetrics>;
};

type Interval = { from: number; to: number; phase: Phase | null };
const ms = (iso: string | undefined) => (iso ? Date.parse(iso) : NaN);

/** The status intervals within [from, to], from the status log (the first status also covers the time before it). */
export function statusIntervals(log: StatusChange[], from: number, to: number): Interval[] {
  const sorted = [...log].filter((c) => Number.isFinite(ms(c.at))).sort((a, b) => ms(a.at) - ms(b.at));
  if (!sorted.length) return [];
  const out: Interval[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = i === 0 ? from : Math.max(from, ms(sorted[i].at));
    const b = Math.min(to, i + 1 < sorted.length ? ms(sorted[i + 1].at) : to);
    if (b > a) out.push({ from: a, to: b, phase: phaseOf(sorted[i].status) });
  }
  return out;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** Whole percentages that add up to 100 (largest remainder). */
export function shares(values: [string, number][]): ModelShare[] {
  const total = values.reduce((s, [, v]) => s + v, 0);
  if (total <= 0) return [];
  const raw = values.filter(([, v]) => v > 0).map(([model, v]) => ({ model, exact: (v / total) * 100 }));
  const out = raw.map((r) => ({ model: r.model, pct: Math.floor(r.exact), rest: r.exact - Math.floor(r.exact) }));
  let left = 100 - out.reduce((s, r) => s + r.pct, 0);
  for (const r of [...out].sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break;
    r.pct++;
    left--;
  }
  return out.map(({ model, pct }) => ({ model, pct })).sort((a, b) => b.pct - a.pct || a.model.localeCompare(b.model));
}

type Turn = { at: number; computeMs: number; usage: TurnUsage; chatModel: string };
type Acc = { yourPrompts: number; cues: number; turns: Turn[] };

/** Metrics for a feature (or one of its movements): totals, and per phase when its status log says. */
export function featureMetrics(input: MetricsInput): FeatureMetrics {
  const from = ms(input.from);
  const to = Math.max(from, ms(input.to));
  const intervals = input.statusLog?.length ? statusIntervals(input.statusLog, from, to) : [];
  const phased = intervals.length > 0;
  // A log that starts after the window does (made before the log existed) guesses its first phase back to the start.
  const firstAt = Math.min(...(input.statusLog ?? []).map((c) => ms(c.at)).filter(Number.isFinite));
  let estimated = !phased || firstAt > from + 60_000;
  const inWindow = (t: number) => !Number.isFinite(t) || (t >= from && t <= to);
  const phaseAt = (t: number): Phase | null => intervals.find((i) => t >= i.from && t < i.to)?.phase ?? (t === to ? (intervals.at(-1)?.phase ?? null) : null);

  const all: Acc = { yourPrompts: 0, cues: 0, turns: [] };
  const per: Record<Phase, Acc> = { planning: { yourPrompts: 0, cues: 0, turns: [] }, implementing: { yourPrompts: 0, cues: 0, turns: [] }, verifying: { yourPrompts: 0, cues: 0, turns: [] } };
  for (const c of input.chats) {
    let lastUser = NaN;
    for (const e of c.events) {
      if (e.t === "user") {
        const at = ms(e.at);
        lastUser = at;
        if (!inWindow(at)) continue;
        const who = promptBy(e);
        if (who.estimated) estimated = true;
        const key = who.by === "you" ? "yourPrompts" : "cues";
        all[key]++;
        const p = Number.isFinite(at) ? phaseAt(at) : null;
        if (p) per[p][key]++;
      } else if (e.t === "result") {
        const at = Number.isFinite(ms(e.at)) ? ms(e.at) : lastUser;
        if (!inWindow(at)) continue;
        const turn: Turn = { at, computeMs: e.durationMs || 0, usage: { ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}), ...(e.tokens ? { tokens: e.tokens } : {}), ...(e.models ? { models: e.models } : {}) }, chatModel: c.model || "default" };
        all.turns.push(turn);
        const p = Number.isFinite(at) ? phaseAt(at) : null;
        if (p) per[p].turns.push(turn);
      }
    }
  }

  const turnsAll = all.turns;
  const modelBasis: FeatureMetrics["modelBasis"] = turnsAll.some((t) => Object.values(t.usage.models ?? {}).some((m) => (m.costUsd ?? 0) > 0))
    ? "cost"
    : turnsAll.some((t) => Object.values(t.usage.models ?? {}).some((m) => tokenSum(m.tokens) > 0))
      ? "tokens"
      : "compute";

  const sum = (acc: Acc, spentMs: number, lookedMs: number): PhaseMetrics => {
    const usage = acc.turns.reduce((u, t) => addUsage(u, t.usage), {} as TurnUsage);
    const byModel = new Map<string, number>();
    for (const t of acc.turns) {
      if (modelBasis === "compute") byModel.set(t.chatModel, (byModel.get(t.chatModel) ?? 0) + t.computeMs);
      else for (const [m, u] of Object.entries(t.usage.models ?? {})) byModel.set(m, (byModel.get(m) ?? 0) + (modelBasis === "cost" ? (u.costUsd ?? 0) : tokenSum(u.tokens)));
    }
    return {
      spentMs,
      lookedMs,
      yourPrompts: acc.yourPrompts,
      cues: acc.cues,
      computeMs: acc.turns.reduce((s, t) => s + t.computeMs, 0),
      ...(usage.costUsd !== undefined ? { costUsd: usage.costUsd } : {}),
      ...(usage.tokens ? { tokens: usage.tokens } : {}),
      models: shares([...byModel]),
    };
  };

  const spans = input.watch.map((w) => [ms(w.from), ms(w.to)] as const).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a);
  const looked = (a: number, b: number) => spans.reduce((s, [x, y]) => s + overlap(a, b, x, y), 0);
  const total = sum(all, to - from, looked(from, to));
  if (!phased) return { estimated, modelBasis, total };
  const phases = Object.fromEntries(
    PHASES.map((p) => {
      const mine = intervals.filter((i) => i.phase === p);
      return [p, sum(per[p], mine.reduce((s, i) => s + i.to - i.from, 0), mine.reduce((s, i) => s + looked(i.from, i.to), 0))];
    }),
  ) as Record<Phase, PhaseMetrics>;
  return { estimated, modelBasis, total, phases };
}

// ---------------------------------------------------------------- notes

/** A PR in a note: its title, link, opening paragraphs and the screenshots from its description. */
export type NotePr = { repo: string; number: number; url: string; title: string; state?: string; body?: string; images: string[] };

/** The opt-in paragraph an agent wrote when the feature was archived, and what that one call used. */
export type NoteSummary = { text: string; at: string; usage?: TurnUsage };

/** Everything a note page shows. Kept beside it as note.json, so a rebuild can render it again offline. */
export type NoteData = {
  /** Its folder under the root: <yyyy>/<mm>/<yyyy-mm-dd>_<song>[-movement-<roman>]. */
  path: string;
  /** The archive folder's name it was made from (none: a live feature's movement). */
  archive?: string;
  song: string;
  title?: string;
  size: FeatureSize;
  line?: string;
  repos: string[];
  createdAt: string;
  endedAt: string;
  wish?: { repo: string; number: number; url: string; carrier?: WishCarrier };
  jira?: string;
  movement?: { n: number; goal?: string };
  what?: { text: string; from: "wish" | "brief" | "chat" };
  prs: NotePr[];
  /** Images from the feature's artifacts/ (paths relative to the note). */
  screenshots: string[];
  metrics: FeatureMetrics;
  /** Absent: the setting was off, or the agent gave none. Its cost is not the feature's: never in the metrics. */
  summary?: NoteSummary;
};

/** What notes.json keeps per note: enough for the indexes and for statistics. */
export type NoteRecord = Omit<NoteData, "what" | "prs" | "screenshots" | "summary"> & { prs: { repo: string; number: number; url: string; title: string }[] };

export const noteRecord = (n: NoteData): NoteRecord => {
  const { what: _w, prs, screenshots: _s, summary: _summary, ...rest } = n;
  return { ...rest, prs: prs.map(({ repo, number, url, title }) => ({ repo, number, url, title })) };
};

const pad = (n: number) => String(n).padStart(2, "0");
/** The local date of an ISO time, as yyyy-mm-dd. */
export const dayOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const safeSegment = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-.]+|-+$/g, "")
    .slice(0, 80) || "x";

/** Where a note goes under the root. */
export function notePath(song: string, endedAt: string, movement?: number): string {
  const day = dayOf(endedAt);
  return `${day.slice(0, 4)}/${day.slice(5, 7)}/${day}_${safeSegment(song)}${movement ? `-movement-${roman(movement).toLowerCase()}` : ""}`;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** Links only to the web (https) or within the site (relative): anything else becomes "#". */
const safeHref = (url: string) => (/^https:\/\//i.test(url) || /^(?![a-z][a-z0-9+.-]*:)(?!\/)(?!\\)[^\s]*$/i.test(url) ? url : "#");

/** A small, safe markdown subset (paragraphs, lists, headings as bold lines, `code`, **bold**, links); images and HTML are dropped. */
export function miniMarkdown(md: string): string {
  const inline = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?![\w*])/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (_m, t: string, u: string) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
  const cleaned = md
    .replace(/\r/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/<\/?[a-z][^>]*>/gi, "");
  const out: string[] = [];
  for (const block of cleaned.split(/\n\s*\n/)) {
    const lines = block.split("\n").filter((l) => l.trim());
    if (!lines.length) continue;
    if (lines.every((l) => /^\s*([-*]|\d+\.)\s+/.test(l))) out.push(`<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*([-*]|\d+\.)\s+/, ""))}</li>`).join("")}</ul>`);
    else if (/^#{1,6}\s/.test(lines[0]) && lines.length === 1) out.push(`<p><strong>${inline(lines[0].replace(/^#+\s*/, ""))}</strong></p>`);
    else if (/^```/.test(lines[0])) out.push(`<pre>${esc(lines.filter((l) => !/^```/.test(l)).join("\n"))}</pre>`);
    else out.push(`<p>${lines.map((l) => inline(l.replace(/^#+\s*/, ""))).join("<br>")}</p>`);
  }
  return out.join("\n");
}

/** The first paragraphs of a PR description, up to a heading or about `max` characters (no images or footers). */
export function openingParagraphs(body: string, max = 900): string {
  const paras = body
    .replace(/\r/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  let size = 0;
  for (const p of paras) {
    if (/^#{1,6}\s/.test(p) && out.length) break;
    if (/^🤖 Generated with|^Co-Authored-By:/i.test(p)) break;
    const text = p.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/<img\b[^>]*>/gi, "").trim();
    if (!text) continue;
    out.push(text);
    size += text.length;
    if (size >= max) break;
  }
  return out.join("\n\n");
}

/** Image URLs in a PR description: markdown images and <img src>, GitHub's own (blob ?raw=true, raw.githubusercontent, user-attachments). */
export function bodyImages(body: string): string[] {
  const urls = [...body.matchAll(/!\[[^\]]*\]\((\S+?)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);
  urls.push(...[...body.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => m[1]));
  return [...new Set(urls.filter((u) => /^https:\/\//.test(u)))];
}

/** Where to fetch a GitHub-hosted image from: repo, file path and branch (null: not a repo file). */
export function repoImage(url: string): { slug: string; path: string; ref: string } | null {
  const blob = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\/([^/]+)\/([^?#]+)/.exec(url);
  if (blob) return { slug: blob[1], ref: decodeURIComponent(blob[2]), path: decodeURIComponent(blob[3]) };
  const raw = /^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\/([^?#]+)/.exec(url);
  if (raw) return { slug: raw[1], ref: decodeURIComponent(raw[2]), path: decodeURIComponent(raw[3]) };
  return null;
}

/** "owner/repo" and the number of a GitHub PR or issue URL. */
export function ghRef(url: string): { slug: string; number: number } | null {
  const m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:pull|issues)\/(\d+)/.exec(url);
  return m ? { slug: m[1], number: Number(m[2]) } : null;
}

// ---------------------------------------------------------------- formatting

export function duration(msIn: number): string {
  const m = Math.round(msIn / 60_000);
  if (m < 1) return msIn > 0 ? "<1 m" : "0";
  if (m < 60) return `${m} m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${pad(m % 60)} m`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
export const money = (usd: number | undefined) => (usd === undefined ? "—" : usd >= 100 ? `$${usd.toFixed(0)}` : `$${usd.toFixed(2)}`);
/** What a chat, wish or feature used, in a few words: its Claude cost, else (Copilot reports tokens only) its tokens; empty when nothing was reported. */
export function usageText(u: TurnUsage | undefined): string {
  if (!u) return "";
  if (u.costUsd !== undefined && u.costUsd > 0) return money(u.costUsd);
  const t = tokenSum(u.tokens);
  return t > 0 ? `${count(t)} tokens` : "";
}
export function count(n: number): string {
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} G` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e4 ? `${(n / 1e3).toFixed(0)} k` : String(n);
}
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const monthLabel = (ym: string) => new Date(`${ym}-01T12:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

// ---------------------------------------------------------------- pages

/** Light and dark, in the palette the charts are validated for (dataviz reference: blue, orange, aqua; gray for the rest). */
const STYLE = `
:root{color-scheme:light dark;--bg:#fcfcfb;--fg:#0b0b0b;--muted:#52514e;--line:#e3e2dd;--card:#ffffff;--link:#1f63b8;
--p-planning:#2a78d6;--p-implementing:#eb6834;--p-verifying:#1baf7a;--p-other:#b4b2a9;--dot:#2a78d6;--median:#0b0b0b}
@media (prefers-color-scheme:dark){:root{--bg:#1a1a19;--fg:#f0efec;--muted:#c3c2b7;--line:#3a3a37;--card:#232322;--link:#7fb2f0;
--p-planning:#3987e5;--p-implementing:#d95926;--p-verifying:#199e70;--p-other:#6b6a64;--dot:#3987e5;--median:#f0efec}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{max-width:920px;margin:0 auto;padding:16px}a{color:var(--link)}h1{font-size:1.5em;margin:.2em 0}h2{font-size:1.15em;margin:1.4em 0 .4em}h3{font-size:1em;margin:1em 0 .3em}
nav{font-size:.9em;color:var(--muted);display:flex;gap:12px;flex-wrap:wrap}.muted{color:var(--muted)}.meta{color:var(--muted);font-size:.9em}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 14px;margin:8px 0}
table{border-collapse:collapse;width:100%;font-size:.9em;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:4px 6px;border-bottom:1px solid var(--line);white-space:nowrap}th:first-child,td:first-child{text-align:left}
.scroll{overflow-x:auto}img.shot{max-width:100%;height:auto;border:1px solid var(--line);border-radius:6px;margin:6px 0}
code{font-size:.9em}pre{overflow-x:auto;background:var(--card);padding:8px}ul.notes{list-style:none;padding:0;margin:0}ul.notes li{margin:4px 0}
.bar{display:flex;height:14px;border-radius:4px;overflow:hidden;gap:2px;margin:6px 0}.bar span{display:block;height:100%}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:.85em;color:var(--muted)}.sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}svg text{fill:var(--muted);font-size:10px}
.estimated{font-size:.8em;color:var(--muted)}
`;

function page(title: string, root: string, body: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${STYLE}</style></head>
<body><main>
<nav><a href="${root}index.html">Liner notes</a><a href="${root}repos/index.html">By repo</a></nav>
${body}
</main></body></html>
`;
}

const PHASE_KEYS = [...PHASES, "other"] as const;
const phaseColor = (p: (typeof PHASE_KEYS)[number]) => `var(--p-${p})`;

/** The phases' share of the time spent, as one stacked bar with its legend. */
export function phaseBar(m: FeatureMetrics): string {
  if (!m.phases || m.total.spentMs <= 0) return "";
  const parts: [(typeof PHASE_KEYS)[number], number][] = [...PHASES.map((p) => [p, m.phases![p].spentMs] as [Phase, number]), ["other", Math.max(0, m.total.spentMs - PHASES.reduce((s, p) => s + m.phases![p].spentMs, 0))]];
  const label = (p: (typeof PHASE_KEYS)[number]) => (p === "other" ? "Waiting, paused, done" : PHASE_LABELS[p]);
  const shown = parts.filter(([, v]) => v > 0);
  return `<div class="bar" role="img" aria-label="Time spent per phase">${shown
    .map(([p, v]) => `<span style="flex:${v} 1 0;background:${phaseColor(p)}" title="${esc(label(p))}: ${duration(v)}"></span>`)
    .join("")}</div><div class="legend">${shown.map(([p, v]) => `<span><span class="sw" style="background:${phaseColor(p)}"></span>${esc(label(p))} ${Math.round((v / m.total.spentMs) * 100)}%</span>`).join("")}</div>`;
}

const modelsCell = (s: ModelShare[]) => (s.length ? s.map((x) => `${esc(x.model)} ${x.pct}%`).join(", ") : "—");
const tokensCell = (t: Tokens | undefined) => (t && tokenSum(t) ? `${count(t.input + t.output)} <span class="muted">(+${count(t.cacheRead + t.cacheWrite)} cache)</span>` : "—");

/** The metrics table: total and each phase, by what was spent, looked at, asked, computed and paid. */
export function metricsTable(m: FeatureMetrics): string {
  const cols: { head: string; v?: PhaseMetrics }[] = [{ head: "Total", v: m.total }, ...PHASES.map((p) => ({ head: PHASE_LABELS[p], v: m.phases?.[p] }))];
  const row = (label: string, f: (v: PhaseMetrics) => string) => `<tr><td>${label}</td>${cols.map((c) => `<td>${c.v ? f(c.v) : "—"}</td>`).join("")}</tr>`;
  return `<div class="scroll"><table>
<thead><tr><th></th>${cols.map((c) => `<th>${c.head}</th>`).join("")}</tr></thead>
<tbody>
${row("Wall time spent", (v) => duration(v.spentMs))}
${row("Wall time looked", (v) => (v.lookedMs ? duration(v.lookedMs) : "—"))}
${row("Your prompts", (v) => String(v.yourPrompts))}
${row("Cues", (v) => String(v.cues))}
${row("Compute", (v) => duration(v.computeMs))}
${row("Cost", (v) => money(v.costUsd))}
${row("Tokens", (v) => tokensCell(v.tokens))}
${row(`Models (by ${m.modelBasis === "compute" ? "compute time" : m.modelBasis})`, (v) => modelsCell(v.models))}
</tbody></table></div>${m.estimated ? `<p class="estimated">Estimated: ${m.phases ? "" : "no status history, so no phases; "}some prompts were told apart from cues by their words.</p>` : ""}`;
}

/** Who wrote a note's summary and what it cost: dollars, else tokens; less than a cent says so instead of "$0.00". */
export function summaryMeta(u: TurnUsage | undefined): string {
  const cost = u?.costUsd !== undefined && u.costUsd > 0 && u.costUsd < 0.01 ? "<$0.01" : usageText(u);
  return `Written by ${Object.keys(u?.models ?? {}).join(", ") || "an agent"} · ${cost || "cost not reported"}`;
}

/** One note's page (it sits three folders below the root). */
export function renderNote(n: NoteData): string {
  const root = "../../../";
  const heading = n.title || n.song;
  const meta = [
    `<strong>${esc(n.song)}</strong>`,
    n.movement ? `movement ${roman(n.movement.n)}${n.movement.goal ? `: ${esc(n.movement.goal)}` : ""}` : esc(n.size),
    n.line ? esc(n.line) : "",
    n.repos.map((r) => `<a href="${root}repos/${safeSegment(r)}/index.html">${esc(r)}</a>`).join(", "),
    `${dateLabel(n.createdAt)} → ${dateLabel(n.endedAt)}`,
    n.wish ? `<a href="${esc(safeHref(n.wish.url))}" target="_blank" rel="noopener">${n.wish.carrier === "slack" ? "commission" : "wish"} ${esc(wishName(n.wish))}</a>` : "",
    n.jira ? esc(n.jira) : "",
  ].filter(Boolean);
  const summary = n.summary ? `<h2>Summary</h2><div class="card">${miniMarkdown(n.summary.text)}<p class="meta">${esc(summaryMeta(n.summary.usage))}</p></div>\n` : "";
  const what = n.what ? `<h2>What and why</h2><div class="card">${miniMarkdown(n.what.text)}<p class="meta">From the ${n.what.from === "wish" ? "wish" : n.what.from === "brief" ? "brief" : "first message"}.</p></div>` : "";
  const prs = n.prs.length
    ? `<h2>Key changes</h2>${n.prs
        .map(
          (p) => `<div class="card"><h3><a href="${esc(safeHref(p.url))}" target="_blank" rel="noopener">${esc(p.repo)} #${p.number}</a> ${esc(p.title)}${p.state ? ` <span class="muted">(${esc(p.state.toLowerCase())})</span>` : ""}</h3>
${p.body ? miniMarkdown(p.body) : ""}
${p.images.map((src) => `<a href="${esc(safeHref(src))}"><img class="shot" loading="lazy" src="${esc(safeHref(src))}" alt="Screenshot from ${esc(p.repo)} #${p.number}"></a>`).join("\n")}</div>`,
        )
        .join("\n")}`
    : "";
  const shots = n.screenshots.length
    ? `<h2>Screenshots</h2>${n.screenshots.map((src) => `<a href="${esc(safeHref(src))}"><img class="shot" loading="lazy" src="${esc(safeHref(src))}" alt="${esc(src.split("/").pop() ?? "")}"></a>`).join("\n")}`
    : "";
  return page(
    `${heading} · Liner notes`,
    root,
    `<h1>${esc(heading)}</h1><p class="meta">${meta.join(" · ")}</p>
${summary}${what}
${prs}
${shots}
<h2>Metrics</h2>
${phaseBar(n.metrics)}
${metricsTable(n.metrics)}`,
  );
}

const noteLine = (r: NoteRecord, prefix: string) =>
  `<li><a href="${prefix}${r.path}/index.html">${esc(r.title || r.song)}</a> <span class="muted">${esc(r.song)}${r.movement ? ` · movement ${roman(r.movement.n)}${r.movement.goal ? `: ${esc(r.movement.goal)}` : ""}` : ""} · ${r.repos.map(esc).join(", ")} · ${duration(r.metrics.total.spentMs)}${r.metrics.total.costUsd !== undefined ? ` · ${money(r.metrics.total.costUsd)}` : ""}</span></li>`;

/** Notes by month, then day (newest first). */
function byDate(records: NoteRecord[], prefix: string): string {
  const sorted = [...records].sort((a, b) => b.endedAt.localeCompare(a.endedAt) || a.path.localeCompare(b.path));
  const months = new Map<string, Map<string, NoteRecord[]>>();
  for (const r of sorted) {
    const day = dayOf(r.endedAt);
    const m = months.get(day.slice(0, 7)) ?? new Map<string, NoteRecord[]>();
    m.set(day, [...(m.get(day) ?? []), r]);
    months.set(day.slice(0, 7), m);
  }
  if (!sorted.length) return `<p class="muted">No notes yet.</p>`;
  return [...months]
    .map(([ym, days]) => `<h2>${monthLabel(ym)}</h2>${[...days].map(([day, rs]) => `<h3>${dateLabel(`${day}T12:00:00`)}</h3><ul class="notes">${rs.map((r) => noteLine(r, prefix)).join("")}</ul>`).join("")}`)
    .join("\n");
}

// ---------------------------------------------------------------- trends

type Trend = { title: string; value: (r: NoteRecord) => number | undefined; fmt: (v: number) => string };
const TRENDS: Trend[] = [
  { title: "Cost per feature", value: (r) => r.metrics.total.costUsd, fmt: (v) => money(v) },
  { title: "Compute hours", value: (r) => r.metrics.total.computeMs / 3_600_000, fmt: (v) => `${v.toFixed(1)} h` },
  { title: "Your prompts", value: (r) => r.metrics.total.yourPrompts, fmt: (v) => String(Math.round(v)) },
  { title: "Cues", value: (r) => r.metrics.total.cues, fmt: (v) => String(Math.round(v)) },
  { title: "Wall time spent (hours)", value: (r) => r.metrics.total.spentMs / 3_600_000, fmt: (v) => `${v.toFixed(1)} h` },
  { title: "Wall time looked (hours)", value: (r) => (r.metrics.total.lookedMs ? r.metrics.total.lookedMs / 3_600_000 : undefined), fmt: (v) => `${v.toFixed(1)} h` },
];

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
/** The local Monday 00:00 of the week a time falls in (ms). */
export const weekStart = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

/** One small multiple: a dot per note over its end date, and the weekly median as a line. */
export function trendChart(records: NoteRecord[], t: Trend): string {
  const pts = records.flatMap((r) => {
    const v = t.value(r);
    return v === undefined || !Number.isFinite(v) ? [] : [{ x: Date.parse(r.endedAt), y: v, r }];
  });
  const W = 280;
  const H = 130;
  const L = 34;
  const B = 18;
  if (pts.length < 2) return `<figure class="card"><figcaption>${esc(t.title)}</figcaption><p class="muted">Not enough notes yet.</p></figure>`;
  const x0 = Math.min(...pts.map((p) => p.x));
  const x1 = Math.max(...pts.map((p) => p.x));
  const yMax = Math.max(...pts.map((p) => p.y)) || 1;
  const sx = (x: number) => L + ((x - x0) / Math.max(1, x1 - x0)) * (W - L - 6);
  const sy = (y: number) => H - B - (y / yMax) * (H - B - 8);
  const weeks = new Map<number, number[]>();
  for (const p of pts) weeks.set(weekStart(p.x), [...(weeks.get(weekStart(p.x)) ?? []), p.y]);
  const med = [...weeks].sort((a, b) => a[0] - b[0]).map(([w, ys]) => [Math.min(x1, Math.max(x0, w + 3.5 * 86_400_000)), median(ys)] as const);
  const line = med.length > 1 ? `<polyline fill="none" stroke="var(--median)" stroke-width="2" stroke-linejoin="round" points="${med.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(" ")}"><title>Weekly median</title></polyline>` : "";
  const dots = pts
    .map((p) => `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="3" fill="var(--dot)" fill-opacity=".55"><title>${esc(p.r.title || p.r.song)} (${dateLabel(p.r.endedAt)}): ${esc(t.fmt(p.y))}</title></circle>`)
    .join("");
  return `<figure class="card"><figcaption>${esc(t.title)}</figcaption>
<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(t.title)} per feature over time, with the weekly median">
<line x1="${L}" y1="${H - B}" x2="${W - 4}" y2="${H - B}" stroke="var(--line)"/><line x1="${L}" y1="${sy(yMax)}" x2="${W - 4}" y2="${sy(yMax)}" stroke="var(--line)" stroke-dasharray="2 3"/>
<text x="${L - 4}" y="${sy(yMax) + 3}" text-anchor="end">${esc(t.fmt(yMax))}</text><text x="${L - 4}" y="${H - B + 3}" text-anchor="end">0</text>
<text x="${L}" y="${H - 4}">${esc(dateLabel(new Date(x0).toISOString()))}</text><text x="${W - 4}" y="${H - 4}" text-anchor="end">${esc(dateLabel(new Date(x1).toISOString()))}</text>
${dots}${line}</svg></figure>`;
}

/** Each phase's share of the time spent, per week (features with a status history only). */
export function phaseShareChart(records: NoteRecord[]): string {
  const weeks = new Map<number, Record<(typeof PHASE_KEYS)[number], number>>();
  for (const r of records) {
    const ph = r.metrics.phases;
    if (!ph) continue;
    const w = weekStart(Date.parse(r.endedAt));
    const acc = weeks.get(w) ?? { planning: 0, implementing: 0, verifying: 0, other: 0 };
    for (const p of PHASES) acc[p] += ph[p].spentMs;
    acc.other += Math.max(0, r.metrics.total.spentMs - PHASES.reduce((s, p) => s + ph[p].spentMs, 0));
    weeks.set(w, acc);
  }
  const rows = [...weeks].sort((a, b) => a[0] - b[0]);
  if (!rows.length) return `<figure class="card"><figcaption>Phase share per week</figcaption><p class="muted">No features with a status history yet.</p></figure>`;
  const label = (p: (typeof PHASE_KEYS)[number]) => (p === "other" ? "Waiting, paused, done" : PHASE_LABELS[p]);
  return `<figure class="card"><figcaption>Phase share per week</figcaption>${rows
    .map(([w, acc]) => {
      const total = PHASE_KEYS.reduce((s, p) => s + acc[p], 0) || 1;
      return `<div class="meta">${dateLabel(new Date(w).toISOString())}</div><div class="bar">${PHASE_KEYS.filter((p) => acc[p] > 0)
        .map((p) => `<span style="flex:${acc[p]} 1 0;background:${phaseColor(p)}" title="${label(p)}: ${Math.round((acc[p] / total) * 100)}%"></span>`)
        .join("")}</div>`;
    })
    .join("")}<div class="legend">${PHASE_KEYS.map((p) => `<span><span class="sw" style="background:${phaseColor(p)}"></span>${label(p)}</span>`).join("")}</div></figure>`;
}

// ---------------------------------------------------------------- indexes

/** The site's index pages and notes.json, from every note's record: path under the root → contents. */
export function buildIndexes(records: NoteRecord[]): Map<string, string> {
  const out = new Map<string, string>();
  const sorted = [...records].sort((a, b) => b.endedAt.localeCompare(a.endedAt) || a.path.localeCompare(b.path));
  const features = sorted.filter((r) => !r.movement);
  out.set(
    "index.html",
    page(
      "Liner notes",
      "",
      `<h1>Liner notes</h1><p class="meta">${features.length} feature${features.length === 1 ? "" : "s"}, ${sorted.length - features.length} movement${sorted.length - features.length === 1 ? "" : "s"}. Every number per feature (movements are inside their feature's).</p>
<h2>Trends</h2><div class="grid">${TRENDS.map((t) => trendChart(features, t)).join("\n")}
${phaseShareChart(features)}</div>
${byDate(sorted, "")}`,
    ),
  );
  const repos = new Map<string, NoteRecord[]>();
  for (const r of sorted) for (const repo of r.repos) repos.set(repo, [...(repos.get(repo) ?? []), r]);
  const names = [...repos.keys()].sort((a, b) => a.localeCompare(b));
  out.set(
    "repos/index.html",
    page(
      "Liner notes by repo",
      "../",
      `<h1>By repo</h1><ul class="notes">${names.map((n) => `<li><a href="${safeSegment(n)}/index.html">${esc(n)}</a> <span class="muted">${repos.get(n)!.length} note${repos.get(n)!.length === 1 ? "" : "s"}</span></li>`).join("")}</ul>`,
    ),
  );
  for (const n of names) out.set(`repos/${safeSegment(n)}/index.html`, page(`${n} · Liner notes`, "../../", `<h1>${esc(n)}</h1>${byDate(repos.get(n)!, "../../")}`));
  out.set("notes.json", `${JSON.stringify(sorted, null, 1)}\n`);
  return out;
}
