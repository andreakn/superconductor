// Snooze and quiet hours: ways to ration the user's attention (docs/DECISIONS.md 418). A snoozed feature (or standalone
// chat) keeps working but stops calling for the user: its "done" sounds and notifications, its badge and inbox count,
// its sidebar dot, its pager entry, and its Stream Deck key's colour wait, until the time, or until it changes, or until
// it asks something new. Quiet hours hold every sound, notification and pager report for the night; badges still count.

/** On a feature: since when, and until when (or until its next event). */
export type Snooze = { at: string; until?: string; untilChange?: true };
/** What the menu offers. */
export type SnoozeFor = "hour" | "tomorrow" | "change";
export const SNOOZE_FOR: SnoozeFor[] = ["hour", "tomorrow", "change"];
/** "Tomorrow" is this hour, the next morning. */
export const MORNING_HOUR = 8;

/** The snooze a menu choice makes, now. */
export function snoozeFor(kind: SnoozeFor, now: Date): Snooze {
  const at = now.toISOString();
  if (kind === "change") return { at, untilChange: true };
  if (kind === "hour") return { at, until: new Date(now.getTime() + 3_600_000).toISOString() };
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  t.setHours(MORNING_HOUR, 0, 0, 0);
  return { at, until: t.toISOString() };
}

/** Whether it is snoozed at `now` (ms): until a time still ahead, or until it changes. */
export function snoozedNow(s: Snooze | undefined, now: number): boolean {
  if (!s) return false;
  if (s.untilChange) return true;
  return Boolean(s.until && Date.parse(s.until) > now);
}

/**
 * Whether an event lifts the snooze: a new question or permission request always does; with "until it changes",
 * so does its end (a result). Other events (text, tools) are the work going on.
 */
export function liftsSnooze(s: Snooze | undefined, event: string): boolean {
  if (!s) return false;
  if (/^(permission|question|proposal|site_ask)$/.test(event)) return true;
  return Boolean(s.untilChange) && event === "result";
}

/** How the window says it: "until 14:05", "until tomorrow 08:00", "until it changes". */
export function snoozeLabel(s: Snooze, now: Date): string {
  if (s.untilChange || !s.until) return "until it changes";
  const t = new Date(s.until);
  const hm = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
  const sameDay = t.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return sameDay ? `until ${hm}` : t.toDateString() === tomorrow.toDateString() ? `until tomorrow ${hm}` : `until ${t.toLocaleDateString()} ${hm}`;
}

/** Quiet hours, machine-wide (`quietHours` in superconductor.local.json): "HH:MM" local time; `to` before `from` spans midnight. */
export type QuietHours = { from: string; to: string };
const minutes = (hm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
};
/** A valid setting, or undefined (a bad time, or the same time twice, is no quiet hours). */
export function quietHoursOf(q: Partial<QuietHours> | undefined): QuietHours | undefined {
  if (!q?.from || !q.to) return undefined;
  const from = minutes(q.from);
  const to = minutes(q.to);
  if (from === null || to === null || from === to) return undefined;
  return { from: q.from.trim(), to: q.to.trim() };
}
/** Whether `now` (local time) is within the quiet hours. */
export function inQuietHours(q: QuietHours | undefined, now: Date): boolean {
  const v = quietHoursOf(q);
  if (!v) return false;
  const from = minutes(v.from)!;
  const to = minutes(v.to)!;
  const t = now.getHours() * 60 + now.getMinutes();
  return from < to ? t >= from && t < to : t >= from || t < to;
}

/** The desktop counts as in use while it had input this recently: the phone is not paged meanwhile. */
export const AT_DESK_SECONDS = 120;
