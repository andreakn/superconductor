// Telling reviewers on Slack: each orchestra's own workspace (its domain and a user token in Configure →
// Orchestras), GitHub people linked to Slack people by hand the first time, and where each message goes.

/** A Slack person a GitHub login is linked to. */
export type SlackPerson = { id: string; name: string; handle?: string };

/** Where one message goes: a person's DM, or a channel (an id like C0123…, or a name). */
export type SlackTarget = { kind: "dm"; person: SlackPerson } | { kind: "channel"; channel: string };

/** One message to send: where, and the Slack people to mention in it (in a channel). */
export type SlackSend = { to: SlackTarget; text: string; mention?: string[] };
export type SlackSent = { to: SlackTarget; ok: boolean; error?: string; link?: string };

/** How often a requested reviewer was nudged on Slack about one PR, and when last (ISO time). */
export type SlackNudge = { count: number; at: string };

/**
 * What the review dialog needs to offer Slack: the orchestra, its links and its recent channels;
 * its nudge template, and (asked for one PR) who was nudged about it, by login (lowercased).
 */
export type SlackReviewInfo = {
  line: string;
  domain?: string;
  people: Record<string, SlackPerson>;
  channels: string[];
  nudgeTemplate: string;
  nudges: Record<string, SlackNudge>;
};

/** An orchestra's nudge when it has none of its own: the PR's link, eyes, please. */
export const DEFAULT_NUDGE = "{pr} 👀 🙏";

/** A nudge as sent: the template with {pr} (the PR's link), {title}, {repo} and {number} filled in. */
export function nudgeMessage(template: string | undefined, pr: { number: number; title: string; url: string }, repo: string): string {
  const fill: Record<string, string> = { pr: pr.url, title: pr.title, repo, number: String(pr.number) };
  return (template?.trim() || DEFAULT_NUDGE).replace(/\{(pr|title|repo|number)\}/g, (_m, k: string) => fill[k]);
}

/** One more nudge: the count up by one, at `at`. */
export const bumpNudge = (n: SlackNudge | undefined, at: string): SlackNudge => ({ count: (n?.count ?? 0) + 1, at });

/** The nudges kept: a PR's are forgotten once its latest is older than `days`. */
export function pruneNudges(all: Record<string, Record<string, SlackNudge>>, now: number, days = 60): Record<string, Record<string, SlackNudge>> {
  const cutoff = now - days * 86_400_000;
  return Object.fromEntries(Object.entries(all).filter(([, by]) => Object.values(by).some((n) => Date.parse(n.at) >= cutoff)));
}

/** How long ago, in the two largest units: "3d 4h", "2h 5m", "7m", "just now". */
export function agoText(at: string, now: number): string {
  const min = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  if (min < 1) return "just now";
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d) return `${d}d${h ? ` ${h}h` : ""} ago`;
  if (h) return `${h}h${m ? ` ${m}m` : ""} ago`;
  return `${m}m ago`;
}

/** A GitHub login as a key for its Slack link (GitHub logins are case-insensitive). */
export const loginKey = (login: string) => login.trim().toLowerCase();

/**
 * A channel as typed: a channel's link (…/archives/C0123…), its id, or its name (with or without "#").
 * Ids stay as they are, names lose the "#" and are lowercased; "" when there is nothing.
 */
export function normalizeChannel(text: string): string {
  const t = text.trim();
  const link = /\/archives\/([CGD][A-Z0-9]{6,})/.exec(t);
  if (link) return link[1];
  if (/^[CGD][A-Z0-9]{6,}$/.test(t)) return t;
  return t.replace(/^#/, "").trim().toLowerCase();
}

/** How a channel reads: "#name", or an id as it is. */
export const channelLabel = (c: string) => (/^[CGD][A-Z0-9]{6,}$/.test(c) ? c : `#${c}`);

/** The channels an orchestra used last: `channel` first, no one twice, at most `max`. */
export function pushRecentChannel(list: string[], channel: string, max = 5): string[] {
  return [channel, ...list.filter((c) => c !== channel)].slice(0, max);
}

/** The text as sent: the people to mention first (in a channel), then the message. */
export function sendText(s: SlackSend): string {
  const mentions = s.to.kind === "channel" ? [...new Set(s.mention ?? [])].map((id) => `<@${id}>`) : [];
  return mentions.length ? `${mentions.join(" ")} ${s.text}` : s.text;
}

/**
 * The messages to send for each reviewer's choice: one per DM and one per channel (a channel
 * several reviewers were sent to gets one message mentioning each of them that is linked).
 */
export function groupSends(choices: { to: SlackTarget | null; mention?: string }[], text: string): SlackSend[] {
  const out: SlackSend[] = [];
  for (const c of choices) {
    if (!c.to) continue;
    const to = c.to;
    const same = out.find((s) => (s.to.kind === "dm" && to.kind === "dm" ? s.to.person.id === to.person.id : s.to.kind === "channel" && to.kind === "channel" && s.to.channel === to.channel));
    if (!same) out.push({ to, text, ...(to.kind === "channel" && c.mention ? { mention: [c.mention] } : {}) });
    else if (to.kind === "channel" && c.mention && !same.mention?.includes(c.mention)) same.mention = [...(same.mention ?? []), c.mention];
  }
  return out;
}

/** People whose name or handle matches every word of the text, at most `max`. */
export function matchPeople<T extends { name: string; handle?: string; display?: string }>(people: T[], text: string, max = 12): T[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return people.filter((p) => words.every((w) => [p.name, p.handle, p.display].some((s) => s?.toLowerCase().includes(w)))).slice(0, max);
}

/** A workspace's domain as typed ("acme", "acme.slack.com", its URL): "acme"; "" when there is none. */
export function slackDomain(text: string | undefined): string {
  return (text ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.(enterprise\.)?slack\.com$/, "");
}
