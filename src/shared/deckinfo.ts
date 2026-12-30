// Info blocks: small pieces of news about the user's own systems (errors in the logs, a queue's length…), gathered by
// scripts of theirs that run every so often (core/deckinfo.ts) and shown on a Stream Deck's touch-screen or keys. Here:
// what a script's file name and its output mean, and how the blocks are laid out when nobody chose how.
//
//   <data folder>/info/prod-errors.30s.sh     every 30 seconds (s, m, h, d; a minute when none is said)
//
// It prints a value, with a line about it below if it likes, or JSON: one block or a list of them.

/** How it goes: `off` is for what is not known now. */
export const INFO_TONES = ["ok", "warn", "bad", "off"] as const;
export type InfoTone = (typeof INFO_TONES)[number];
export type InfoBlock = {
  /** Stays the same from run to run: a setup names it by this. "prod-errors", or "prod-errors/checkout" for one of a list. */
  id: string;
  /** The file it came from. */
  script: string;
  label: string;
  value: string;
  sub?: string;
  tone?: InfoTone;
  /** Opened when it is touched; without one, the script is run again. */
  url?: string;
  /** How far, or how full (0..1): a line under it. */
  at?: number;
  /** How wide it is when nobody chose: in half dials. */
  wide: number;
  /** Shown only while this orchestra is (or all of them). */
  orchestra?: string;
};
export type InfoScript = {
  file: string;
  name: string;
  everyMs: number;
  blocks: InfoBlock[];
  /** When it last ran (epoch ms), how long it took, and what went wrong. */
  at?: number;
  ms?: number;
  error?: string;
  running?: true;
};
export type InfoStatus = { dir: string; /** The folder is there. */ made: boolean; scripts: InfoScript[] };

/** What a file may end with, and so what runs it. */
export const INFO_KINDS = ["sh", "js", "mjs", "cjs", "py", "ps1", "cmd", "bat", "exe"] as const;
export const INFO_MIN_MS = 2_000;
const INFO_STANDARD_MS = 60_000;
const UNIT = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const;
const BLOCKS_MAX = 40;

/** What a file in the folder is as a script: its name, how often it runs. Undefined for what is none (a note, one put aside with a leading _ or a last .off). */
export function infoFile(file: string, executable = false): { file: string; name: string; everyMs: number; kind?: (typeof INFO_KINDS)[number] } | undefined {
  if (/^[._]/.test(file)) return undefined;
  const parts = file.split(".");
  const kind = INFO_KINDS.find((k) => parts.length > 1 && k === parts.at(-1)?.toLowerCase());
  if (kind) parts.pop();
  const every = parts.length > 1 ? /^(\d{1,5})([smhd])$/.exec(parts.at(-1) ?? "") : null;
  if (every) parts.pop();
  // Without an ending that says what runs it, only one that says how often, or a bare name, and may be run.
  if (!kind && (!executable || (!every && parts.length > 1))) return undefined;
  const ms = every ? Number(every[1]) * UNIT[every[2] as keyof typeof UNIT] : INFO_STANDARD_MS;
  // A timer cannot wait longer than this.
  return { file, name: parts.join("."), everyMs: Math.min(Math.max(INFO_MIN_MS, ms), 7 * UNIT.d), ...(kind ? { kind } : {}) };
}
/** "prod-errors" → "Prod errors". */
export const infoLabel = (name: string): string => {
  const words = name.replace(/[-_.\s]+/g, " ").trim() || name;
  return words[0].toUpperCase() + words.slice(1);
};
/** "30s", "5m". */
export const infoEvery = (ms: number): string => {
  for (const u of ["d", "h", "m"] as const) if (ms >= UNIT[u] && ms % UNIT[u] === 0) return `${ms / UNIT[u]}${u}`;
  return `${Math.round(ms / 1000)}s`;
};

const said = (x: unknown, max: number): string | undefined => {
  const s = typeof x === "string" ? x : typeof x === "number" && Number.isFinite(x) ? String(x) : typeof x === "boolean" ? (x ? "yes" : "no") : "";
  // Colours for a terminal, and other characters that are not to be seen.
  const clean = s.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").trim();
  return clean ? clean.slice(0, max) : undefined;
};
const TONES: Record<string, InfoTone> = { ok: "ok", good: "ok", green: "ok", warn: "warn", warning: "warn", yellow: "warn", bad: "bad", error: "bad", critical: "bad", red: "bad", off: "off", unknown: "off", gray: "off", grey: "off" };

function block(raw: unknown, i: number | undefined, script: { file: string; name: string }): InfoBlock {
  const o = (raw && typeof raw === "object" ? raw : { value: raw }) as Record<string, unknown>;
  const own = said(o.id, 60)?.replace(/[^\w.-]+/g, "-") ?? (i === undefined ? undefined : String(i + 1));
  const tone = typeof o.state === "string" ? TONES[o.state.toLowerCase()] : undefined;
  const url = typeof o.url === "string" && /^https?:\/\/[^\s]+$/i.test(o.url) && o.url.length <= 2_000 ? o.url : undefined;
  const at = typeof o.progress === "number" && Number.isFinite(o.progress) ? Math.max(0, Math.min(1, o.progress)) : undefined;
  const width = typeof o.width === "number" && o.width > 0 ? Math.max(1, Math.min(24, Math.round(o.width * 2))) : 2;
  const [sub, orchestra] = [said(o.sub, 120), said(o.orchestra, 80)];
  return {
    id: own ? `${script.name}/${own}` : script.name,
    script: script.file,
    label: said(o.label, 60) ?? infoLabel(own && i !== undefined && o.id !== undefined ? own : script.name),
    value: said(o.value, 160) ?? "–",
    ...(sub ? { sub } : {}),
    ...(tone ? { tone } : {}),
    ...(url ? { url } : {}),
    ...(at === undefined ? {} : { at }),
    wide: width,
    ...(orchestra ? { orchestra } : {}),
  };
}
/** What a script printed, as blocks. Throws, with what is wrong in words, where it meant JSON and it is not. */
export function parseInfo(out: string, script: { file: string; name: string }): InfoBlock[] {
  const text = out.replace(/^\uFEFF/, "").trim();
  if (!text) return [];
  if (/^[[{]/.test(text)) {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      // A plain text may begin with a bracket too ("[main] 3 commits"): JSON that is broken off is still said to be so.
      if (/^\{|^\[\s*[[{"\]]/.test(text)) throw new Error(`It printed JSON that cannot be read: ${(e as Error).message}`);
      raw = undefined;
    }
    if (raw !== undefined) {
      if (!Array.isArray(raw)) return [block(raw, undefined, script)];
      const seen = new Set<string>();
      return raw.slice(0, BLOCKS_MAX).map((x, i) => {
        const b = block(x, i, script);
        // Two by one name: the later one by its number, so both are seen.
        if (seen.has(b.id)) b.id = `${b.id}-${i + 1}`;
        seen.add(b.id);
        return b;
      });
    }
  }
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  return [block({ value: lines[0], ...(lines[1] ? { sub: lines[1] } : {}) }, undefined, script)];
}

/** What a script shows after a run that failed: what it had, dimmed, or that it failed. */
export function failedInfo(script: { file: string; name: string }, had: InfoBlock[]): InfoBlock[] {
  if (!had.length) return [{ id: script.name, script: script.file, label: infoLabel(script.name), value: "–", sub: "the script failed", tone: "off", wide: 2 }];
  return had.map(({ tone: _t, ...b }) => ({ ...b, sub: "not known now: it failed", tone: "off" as const }));
}

/** Blocks side by side, each as wide as it says, over as many views of `room` as they need. */
export function packInfo(blocks: readonly InfoBlock[], room: number): { block: InfoBlock; wide: number }[][] {
  const out: { block: InfoBlock; wide: number }[][] = [];
  let left = 0;
  for (const b of blocks) {
    const wide = Math.min(b.wide, room);
    if (!out.length || wide > left) {
      out.push([]);
      left = room;
    }
    out.at(-1)?.push({ block: b, wide });
    left -= wide;
  }
  return out;
}

// ---- What is left of a plan ----

/** A limit of the agent's plan: how much of it is used (0..100), when it begins again and when that was read (epoch ms). */
export type PlanLimit = { id: string; label: string; used: number; resets?: number; at?: number };
/** Undefined while it is not known; `none`: this login has no such limits, or does not tell; `failed`: it could not be read, and is asked for again. */
export type PlanUsage = { limits: PlanLimit[]; none?: true; failed?: true; /** Its limits are told only to a login of Claude Code itself, and there is none. */ login?: true; /** Why there are none, for the log and the key's words. */ why?: string };

const HOUR = 3_600_000;
/**
 * How long a limit's window lasts, and how much of it counts as gone at least: a pace is not known from its first
 * minutes, and one day's work is no pace for a week.
 */
function windowOf(id: string, resets: number): { from: number; least: number } | undefined {
  if (id === "five_hour") return { from: resets - 5 * HOUR, least: HOUR / 2 };
  if (id.startsWith("seven_day")) return { from: resets - 7 * 24 * HOUR, least: 24 * HOUR };
  if (id !== "copilot") return undefined;
  // From the same day a month before.
  const d = new Date(resets);
  return { from: d.setUTCMonth(d.getUTCMonth() - 1), least: 24 * HOUR };
}
export type PlanForecast = { tone: Extract<InfoTone, "ok" | "warn" | "bad">; /** Percent used when the window ends, at the pace so far. */ end: number; /** When it is used up, where that is before the window ends (epoch ms). */ out?: number };
/**
 * Whether a limit lasts its window at the pace so far: green under 75 % at its end, yellow up to 100, red over. From
 * when it was read, not from now: an old number must not look better by the hour. Undefined where the window is not known.
 */
export function planForecast(l: PlanLimit, now = Date.now()): PlanForecast | undefined {
  if (l.used <= 0) return { tone: "ok", end: 0 };
  if (l.used >= 100) return { tone: "bad", end: 100, out: Math.min(l.at ?? now, now) };
  const w = l.resets === undefined || l.resets <= now ? undefined : windowOf(l.id, l.resets);
  if (!w || l.resets === undefined) return undefined;
  const at = Math.min(l.at ?? now, now);
  const left = l.resets - at;
  const pace = l.used / Math.max(w.least, at - w.from);
  const end = l.used + pace * left;
  return { tone: end < 75 ? "ok" : end <= 100 ? "warn" : "bad", end, ...(end > 100 ? { out: at + (100 - l.used) / pace } : {}) };
}
