// Commissions: wishes carried by a Slack thread in their repo's channel (core/commissions.ts). What a thread
// says is kept in it: your message is the request, the bot's first reply is the status card (its stage, the
// tags it needs, its agents, in the message's metadata), and claims are bot replies of their own (the claim
// in their metadata, edited for each heartbeat). These are the pure parts, shared by the app and the tests.
import { CLAIM_LABEL_PREFIX, type Claim, NEEDS_LABEL_PREFIX, notByLabel } from "./claims.ts";
import { type WishAgents, WISH_STAGE_LABELS, type WishStage } from "./types.ts";

/** The metadata event types of the status card and of a claim. */
export const CARD_EVENT = "superconductor_card";
export const CLAIM_EVENT = "superconductor_claim";

/** What the status card keeps: where the Commission stands, and what it was given (the /commission form, triage). */
export type CommissionCard = { stage: WishStage; needs?: string[]; notBy?: string; agents?: WishAgents };

/** A Slack ts ("1734000000.123456") as an integer (1734000000123456): exact, ordered, below 2⁵³. Undefined: not a ts. */
export function tsToNumber(ts: string | undefined): number | undefined {
  const m = /^(\d{1,10})\.(\d{6})$/.exec(ts ?? "");
  if (!m) return undefined;
  const n = Number(m[1]) * 1_000_000 + Number(m[2]);
  return Number.isSafeInteger(n) ? n : undefined;
}

/** The ts an integer stands for (tsToNumber's inverse). */
export const numberToTs = (n: number): string => `${Math.floor(n / 1_000_000)}.${String(n % 1_000_000).padStart(6, "0")}`;

/** A message's link: https://<domain>.slack.com/archives/<channel>/p<ts without the dot>. */
export const threadLink = (domain: string, channel: string, n: number): string => `https://${domain}.slack.com/archives/${channel}/p${n}`;

/** When the message was written, from its ts. */
export const tsDate = (n: number): string => new Date(Math.floor(n / 1000)).toISOString();

/** The emoji on your message for each stage (none: new). */
export const STAGE_EMOJI: Record<WishStage, string | undefined> = {
  new: undefined,
  triaging: "mag",
  planned: "spiral_note_pad",
  implementing: "hammer_and_wrench",
  verifying: "microscope",
  pr: "twisted_rightwards_arrows",
  "needs-human": "raised_hand",
  merged: "white_check_mark",
};
/** Your reaction that cancels a Commission. */
export const CANCEL_EMOJI = "x";
/** How the Supervisor begins a message saying a PR waits for you (core/supervisor.ts holdForUser). */
export const HOLD_HEADING = "⏸ **PR #";

/**
 * Slack keeps the emoji in a posted message's text as their names (":musical_score:" for 🎼), so the bot's
 * own messages come back changed. These are the emoji its messages begin with (the Supervisor's comments,
 * wishes.ts PLAN_HEADING): read back as posted, so the headings the Supervisor looks for are found again.
 */
const OWN_EMOJI: Record<string, string> = {
  musical_score: "🎼",
  double_vertical_bar: "⏸",
  musical_note: "🎵",
  white_check_mark: "✅",
  tada: "🎉",
  "+1": "👍",
  thumbsup: "👍",
  twisted_rightwards_arrows: "🔀",
  repeat: "🔁",
  mag_right: "🔎",
  large_green_circle: "🟢",
  large_orange_circle: "🟠",
  red_circle: "🔴",
};

/** The bot's own message as it posted it: Slack's three escapes and its emoji names undone. */
export function botText(text: string): string {
  return text
    .replace(/:([a-z0-9_+-]+):/g, (m, name: string) => OWN_EMOJI[name] ?? m)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
/** Your reaction that marks a held Commission OK at 🟠 Medium: 👍 (Slack calls it +1 or thumbsup), in any skin tone. */
export const isOkEmoji = (name: string): boolean => /^(\+1|thumbsup)(::skin-tone-[2-6])?$/.test(name);

const STAGE_WORDS: Record<WishStage, string> = {
  new: "🆕 New",
  triaging: "🔍 Triaging",
  planned: "🗒️ Planned",
  implementing: "🛠️ Implementing",
  verifying: "🔬 Verifying",
  pr: "🔀 PR open",
  "needs-human": "✋ Needs you",
  merged: "✅ Merged",
};

/** The status card as people read it (its metadata is what instances read). */
export function cardText(c: CommissionCard, holder?: string): string {
  const parts = [`🎼 **Commission** · ${STAGE_WORDS[c.stage]}`];
  if (holder) parts.push(`worked by **${holder}**`);
  if (c.needs?.length) parts.push(`needs ${c.needs.join(", ")}`);
  return parts.join(" · ");
}

/** The card's metadata as Slack stores it: one JSON string, so nothing depends on how Slack types nested values. */
export const cardMetadata = (c: CommissionCard) => ({ event_type: CARD_EVENT, event_payload: { json: JSON.stringify(c) } });
export const claimMetadata = (c: Omit<Claim, "id">) => ({ event_type: CLAIM_EVENT, event_payload: { json: JSON.stringify(c) } });

const STAGES = new Set<string>(["new", ...Object.keys(WISH_STAGE_LABELS)]);
const strings = (v: unknown): string[] | undefined => (Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : undefined);

/** The card a message's metadata holds (none: not a card, or a malformed one). */
export function parseCard(metadata: { event_type?: string; event_payload?: { json?: unknown } } | undefined): CommissionCard | undefined {
  if (metadata?.event_type !== CARD_EVENT || typeof metadata.event_payload?.json !== "string") return undefined;
  try {
    const v = JSON.parse(metadata.event_payload.json) as Record<string, unknown>;
    if (typeof v.stage !== "string" || !STAGES.has(v.stage)) return undefined;
    const needs = strings(v.needs);
    return {
      stage: v.stage as WishStage,
      ...(needs?.length ? { needs } : {}),
      ...(typeof v.notBy === "string" && v.notBy ? { notBy: v.notBy } : {}),
      ...(v.agents && typeof v.agents === "object" ? { agents: v.agents as WishAgents } : {}),
    };
  } catch {
    return undefined;
  }
}

/** The claim a message's metadata holds, its id the message's ts as a number (none: not a claim). */
export function parseClaimMetadata(id: number, metadata: { event_type?: string; event_payload?: { json?: unknown } } | undefined): Claim | undefined {
  if (metadata?.event_type !== CLAIM_EVENT || typeof metadata.event_payload?.json !== "string") return undefined;
  try {
    const v = JSON.parse(metadata.event_payload.json) as Record<string, unknown>;
    if (typeof v.by !== "string" || !v.by || typeof v.at !== "string") return undefined;
    const n = typeof v.n === "number" && Number.isInteger(v.n) && v.n > 0 ? v.n : 0;
    return { id, by: v.by, at: v.at, beat: typeof v.beat === "string" ? v.beat : v.at, ...(typeof v.over === "string" && v.over ? { over: v.over } : {}), n };
  } catch {
    return undefined;
  }
}

/** A claim as people read it in the thread. */
export const claimText = (c: Omit<Claim, "id">): string => (c.over ? `🎵 **${c.by}** has taken this over from **${c.over}** and is working on it.` : `🎵 **${c.by}** is working on this.`);

/**
 * Emoji that aim a Commission at one OS, like the logo picker of Add a wish: in your message's text (`:apple-logo:`)
 * or as your reaction on it. Upload your own logos as custom emoji under any of these names; the stock
 * `:apple:` and `:window:` work as well. Names are compared lower-case, skin tones and `-`/`_` ignored.
 */
export const OS_EMOJI: Record<"mac" | "windows", string[]> = {
  mac: ["mac", "macos", "apple", "apple_logo", "applelogo", "apple_inc", "green_apple"],
  windows: ["windows", "windows_logo", "windowslogo", "microsoft", "win", "window", "windows11"],
};
const OS_CHARS: Record<"mac" | "windows", string[]> = { mac: ["\u{1F34E}", "\u{1F34F}", ""], windows: ["\u{1FA9F}"] };
const emojiKey = (s: string) => s.toLowerCase().replace(/::skin-tone-\d$/, "").replace(/-/g, "_");

/** The OS tags a message's emoji ask for (text shortcodes and the given reaction names). One OS only: both named, none counts. */
export function osTargets(text: string, reactions: readonly string[] = []): string[] {
  const named = new Set([...(text.match(/:[a-z0-9_+-]+(?:::skin-tone-\d)?:/gi) ?? []).map((s) => emojiKey(s.slice(1, -1))), ...reactions.map(emojiKey)]);
  const found = (["mac", "windows"] as const).filter((os) => OS_EMOJI[os].some((n) => named.has(n)) || OS_CHARS[os].some((c) => text.includes(c)));
  return found.length === 1 ? found : [];
}

/**
 * The labels a Commission would have as an issue, so the Supervisor reads it as it reads a wish: its stage
 * (needs-human dropped once you have answered: the answer is what carries it on), its holder, the tags it
 * needs and who should rather not work it.
 */
export function commissionLabels(card: CommissionCard | undefined, holder: Claim | undefined, answered: boolean): string[] {
  const out = ["wish"];
  const stage = card?.stage ?? "new";
  if (stage !== "new" && !(stage === "needs-human" && answered)) out.push(WISH_STAGE_LABELS[stage].label);
  if (holder) out.push(`${CLAIM_LABEL_PREFIX}${holder.by}`);
  for (const t of card?.needs ?? []) out.push(`${NEEDS_LABEL_PREFIX}${t}`);
  if (card?.notBy) out.push(notByLabel(card.notBy));
  return out;
}

/** A Slack message's text as Markdown: links and mentions spelled out, Slack's escapes undone. */
export function fromSlackText(text: string): string {
  return text
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "[$2]($1)")
    .replace(/<(https?:[^>]+)>/g, "$1")
    .replace(/<mailto:([^|>]+)\|[^>]+>/g, "$1")
    .replace(/<@([A-Z0-9]+)(?:\|[^>]+)?>/g, "@$1")
    .replace(/<#([A-Z0-9]+)\|([^>]*)>/g, (_m, id: string, name: string) => `#${name || id}`)
    .replace(/<!(here|channel|everyone)>/g, "@$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** A Commission's title: the first line of your message, at most 80 characters. */
export function commissionTitle(text: string): string {
  const plain = fromSlackText(text).replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  const line = plain.split("\n").map((l) => l.trim()).find(Boolean) ?? "Commission";
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}
