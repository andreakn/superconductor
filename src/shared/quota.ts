// A chat stopped by the agent's usage limit (Claude's 5-hour or weekly window, a rate limit), and when it may
// go on. Each feature has a budget of automatic resumes (Feature.quotaResumes, none by default): while some is
// left, core/quotaresume.ts sends its stopped chats a "carry on" once the limit resets. DOM-free, tested under node.
import type { Agent } from "./chat.ts";

/** A chat's turn ended on the usage limit: when, and when the limit resets (when the agent said). */
export type QuotaStop = { at: string; resetsAt?: string };

/** How long after the reset a chat is resumed: the agent's clock and the limit's are not quite the same. */
export const QUOTA_GRACE_MS = 60_000;
/** When the agent did not say when the limit resets: tried again this long after the stop. */
export const QUOTA_RETRY_MS = 30 * 60_000;
/** The most automatic resumes a feature may be given at once. */
export const MAX_QUOTA_RESUMES = 20;

/** What a stopped chat is sent when it is resumed. */
export const QUOTA_RESUME_TEXT =
  "The usage limit that stopped you has reset. Carry on where you left off: finish what you were doing (resume any subagent the limit cut off, or redo its work).";

/** When a stopped chat is resumed (epoch ms). */
export function resumeAt(stop: QuotaStop): number {
  const reset = stop.resetsAt ? Date.parse(stop.resetsAt) : NaN;
  return Number.isFinite(reset) ? reset + QUOTA_GRACE_MS : Date.parse(stop.at) + QUOTA_RETRY_MS;
}

/** A failed turn's error that reads as a usage limit or quota (when the agent gives nothing more structured). */
export function isQuotaText(text: string | undefined): boolean {
  return Boolean(text && /\b(hit|reached|exceeded) (your|the) [\w -]*limit\b|usage limit|rate.?limit|\bquota\b/i.test(text));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * When the limit resets, from the agent's own words: Claude Code says "You've hit your 5-hour limit · resets 3:30am
 * (Europe/Oslo)", or "resets Dec 23, 5pm (Europe/Oslo)" for a weekly one. A time alone is its next occurrence (in that
 * time zone, else this machine's). Undefined when it says no time.
 */
export function parseResetsAt(text: string, now = Date.now()): number | undefined {
  const m = /\bresets\s+(?:at\s+)?(?:([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:\(([^)]+)\))?/i.exec(text);
  if (!m) return undefined;
  const [, monthName, dayText, hourText, minText, ampm, zone] = m;
  let hour = Number(hourText);
  const min = minText ? Number(minText) : 0;
  if (ampm) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (ampm.toLowerCase() === "pm" ? 12 : 0);
  } else if (!minText) return undefined; // "resets 5" with neither am/pm nor minutes is no time
  if (hour > 23 || min > 59) return undefined;
  const tz = zone && validZone(zone.trim()) ? zone.trim() : undefined;
  const today = dateIn(now, tz);
  if (monthName) {
    const month = MONTHS.indexOf(monthName.slice(0, 3).toLowerCase());
    const day = Number(dayText);
    if (month < 0 || day < 1 || day > 31) return undefined;
    const at = zonedTime(today.year, month, day, hour, min, tz);
    // Early in January, "Dec 31" was last year; a date long gone is next year's.
    return at < now - 180 * 86_400_000 ? zonedTime(today.year + 1, month, day, hour, min, tz) : at;
  }
  const at = zonedTime(today.year, today.month, today.day, hour, min, tz);
  return at < now - 5 * 60_000 ? zonedTime(today.year, today.month, today.day + 1, hour, min, tz) : at;
}

function validZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The wall clock at `at` in a time zone (this machine's without one). */
function wallClock(at: number, tz: string | undefined): { year: number; month: number; day: number; hour: number; min: number; sec: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { year: Number(parts.year), month: Number(parts.month) - 1, day: Number(parts.day), hour: Number(parts.hour) % 24, min: Number(parts.minute), sec: Number(parts.second) };
}

function dateIn(at: number, tz: string | undefined): { year: number; month: number; day: number } {
  const { year, month, day } = wallClock(at, tz);
  return { year, month, day };
}

/** How far the zone's wall clock is ahead of UTC at `at`. */
function offsetAt(at: number, tz: string | undefined): number {
  const w = wallClock(at, tz);
  return Date.UTC(w.year, w.month, w.day, w.hour, w.min, w.sec) - Math.floor(at / 1000) * 1000;
}

/** The instant a wall-clock time happens in a zone (days past the month's end roll over). */
function zonedTime(year: number, month: number, day: number, hour: number, min: number, tz: string | undefined): number {
  const guess = Date.UTC(year, month, day, hour, min);
  const first = guess - offsetAt(guess, tz);
  // Once more, for a time near a daylight-saving change.
  return guess - offsetAt(first, tz);
}

/** "in 2 h 10 min", "in 5 min", "now": how long until `at`. */
export function untilText(at: number, now = Date.now()): string {
  const min = Math.ceil((at - now) / 60_000);
  if (min <= 0) return "now";
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `in ${h} h${min % 60 ? ` ${min % 60} min` : ""}`;
  return `in ${Math.round(h / 24)} days`;
}

/** What a stopped chat's banner says about the limit: when it resets, and when the chat would carry on. */
export function quotaStopText(stop: QuotaStop, now = Date.now(), locale?: string): { resets: string; resumes: string } {
  const reset = stop.resetsAt ? Date.parse(stop.resetsAt) : NaN;
  const at = resumeAt(stop);
  const clock = (t: number) => {
    const d = new Date(t);
    const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
    return new Date(now).toDateString() === d.toDateString() ? time : `${d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })} ${time}`;
  };
  return {
    resets: Number.isFinite(reset) ? (reset <= now ? `it reset at ${clock(reset)}` : `it resets at ${clock(reset)} (${untilText(reset, now)})`) : "the agent did not say when it resets",
    resumes: at <= now ? "now" : `at ${clock(at)}`,
  };
}

/** The agent a chat the limit stopped can carry on with (Chats.continueWith): Copilot for Claude, else Claude. */
export const otherAgent = (agent: Agent | undefined): Agent => ((agent ?? "claude") === "claude" ? "copilot" : "claude");
