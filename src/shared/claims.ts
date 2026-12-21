// Several Superconductors (on different machines) work the same wishlists. Who works a wish is said on
// its GitHub issue, like everything else about it: a label `sc:by:<instance>` (to see and filter on
// GitHub) and a claim comment with a hidden marker. The marker is the truth; the label follows it.
//
// - The first claim on an issue holds it. A later claim wins only if it says whose it takes over
//   (`over`: the holder then): by hand ("Take over"), or because the holder went quiet (its heartbeat,
//   `beat`, is older than staleAfter). Two instances racing for a wish (or for the same takeover): the
//   earlier comment wins, and the loser deletes its own.
// - Where a wish can run: labels `sc:on:<tag>` on the issue (and the repo's own default); an instance
//   takes a wish only if it has every tag. An instance's tags default to its OS.
// - Who should rather not work a wish: a label `sc:not-by:<instance>` (the Add-a-wish dialog's "Not by me").
//   Other instances ignore it; the instance it names takes the wish only once nobody has claimed it within
//   its staleAfter of the issue being made.

import { UNSUPERVISED_DEFAULTS } from "./types.ts";

export type Claim = {
  /** The comment's id (GitHub's number for it): the order claims were made in. */
  id: number;
  /** The instance that claims it. */
  by: string;
  /** When the claim was made and when it last said it is alive (ISO; the claimer's clock). */
  at: string;
  beat: string;
  /** The holder this claim takes the wish over from. */
  over?: string;
  /** How many takeovers the wish has had so far (0 for the first claim; a takeover is its holder's n + 1). Old claims have none: 0. */
  n?: number;
};

/** How many times a wish may be taken over (by hand or because its holder went quiet) when its orchestra sets no maxTakeovers; then it needs a person. */
export const DEFAULT_MAX_TAKEOVERS: number = UNSUPERVISED_DEFAULTS.maxTakeovers;

/** The takeovers a wish has had: its holder's n. */
export const takeoversOf = (claims: readonly Claim[]): number => holderOf(claims)?.n ?? 0;

/** Whether the wish held by `holder` may be taken over once more, with at most `max` takeovers (no holder: it is a first claim, not a takeover). */
export const canTakeOver = (holder: Claim | undefined, max: number = DEFAULT_MAX_TAKEOVERS): boolean => !holder || (holder.n ?? 0) < max;

/** This instance as wishes see it: its name (in labels and claims) and what it can do. */
export type InstanceIdentity = { name: string; tags: string[]; staleAfterMs: number };

export const CLAIM_LABEL_PREFIX = "sc:by:";
export const NEEDS_LABEL_PREFIX = "sc:on:";
export const NOT_BY_LABEL_PREFIX = "sc:not-by:";
/** How often a holder says it is alive. */
export const BEAT_MS = 5 * 60_000;
/** A holder quiet for longer than this may be taken over (Configure → System → This instance). */
export const DEFAULT_STALE_MINUTES = 120;

/** A name or tag as it can go in a label: lower case, letters, digits and dashes, at most 40. */
export const cleanName = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/[øœ]/g, "o")
    .replace(/ß/g, "ss")
    .replace(/\.local$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** The label saying an instance should rather not work a wish. */
export const notByLabel = (name: string): string => `${NOT_BY_LABEL_PREFIX}${cleanName(name)}`;

/** Whether a wish's labels ask the instance `name` not to work it (sc:not-by:<name>). */
export const avoids = (labels: readonly string[], name: string): boolean => {
  const n = cleanName(name);
  return !!n && labels.includes(`${NOT_BY_LABEL_PREFIX}${n}`);
};

/** The instances a wish's labels ask not to work it. */
export const notByOf = (labels: readonly string[]): string[] =>
  labels.filter((l) => l.startsWith(NOT_BY_LABEL_PREFIX)).map((l) => l.slice(NOT_BY_LABEL_PREFIX.length)).filter(Boolean);

/** The tag an OS gives an instance. */
export const osTag = (platform: string): string => (platform === "darwin" ? "mac" : platform === "win32" ? "windows" : "linux");

/** This instance's identity from its settings (name: the host's, tags: its OS and the ones added). */
export function identity(cfg: { name?: string; tags?: string[]; staleAfterMinutes?: number } | undefined, host: string, platform: string): InstanceIdentity {
  const name = cleanName(cfg?.name ?? "") || cleanName(host) || "superconductor";
  const tags = [...new Set([osTag(platform), ...(cfg?.tags ?? []).map(cleanName).filter(Boolean)])];
  const minutes = cfg?.staleAfterMinutes && cfg.staleAfterMinutes > 0 ? cfg.staleAfterMinutes : DEFAULT_STALE_MINUTES;
  return { name, tags, staleAfterMs: minutes * 60_000 };
}

/** The tags a wish needs: its sc:on:* labels and its repo's default. */
export const needsOf = (labels: readonly string[], repoDefault: readonly string[] = []): string[] =>
  [...new Set([...labels.filter((l) => l.startsWith(NEEDS_LABEL_PREFIX)).map((l) => l.slice(NEEDS_LABEL_PREFIX.length)), ...repoDefault.map(cleanName)].filter(Boolean))];

/** The tags of `needs` an instance lacks (none: it can do the wish). */
export const missingTags = (needs: readonly string[], tags: readonly string[]): string[] => needs.filter((t) => !tags.includes(t));

const MARKER = /<!-- superconductor:claim (\{.*?\}) -->/;

/** A claim comment: a line for people and the hidden marker. */
export function claimBody(c: Omit<Claim, "id">): string {
  const line = c.over ? `🎵 **${c.by}** has taken this wish over from **${c.over}** and is working on it.` : `🎵 **${c.by}** is working on this wish.`;
  const marker = JSON.stringify({ by: c.by, at: c.at, beat: c.beat, ...(c.over ? { over: c.over } : {}), ...(c.n ? { n: c.n } : {}) }).replace(/-->/g, "--\\u003e");
  return `${line}\n\n<!-- superconductor:claim ${marker} -->`;
}

/** The claim a comment makes (none: not a claim, or a malformed one). */
export function parseClaim(id: number, body: string): Claim | undefined {
  const m = MARKER.exec(body);
  if (!m) return undefined;
  try {
    const v = JSON.parse(m[1]) as Record<string, unknown>;
    if (typeof v.by !== "string" || !v.by || typeof v.at !== "string") return undefined;
    const beat = typeof v.beat === "string" ? v.beat : v.at;
    const n = typeof v.n === "number" && Number.isInteger(v.n) && v.n > 0 ? v.n : 0;
    return { id, by: v.by, at: v.at, beat, ...(typeof v.over === "string" && v.over ? { over: v.over } : {}), n };
  } catch {
    return undefined;
  }
}

/** The comment id in a comment's URL (…#issuecomment-123). */
export const commentIdOf = (url: string): number | undefined => {
  const n = Number(/#issuecomment-(\d+)/.exec(url)?.[1]);
  return n || undefined;
};

/** Who holds a wish: the first claim, replaced only by a later one taking it over from the holder then. */
export function holderOf(claims: readonly Claim[]): Claim | undefined {
  let holder: Claim | undefined;
  for (const c of [...claims].sort((a, b) => a.id - b.id)) {
    if (!holder) holder = c;
    else if (c.over && c.over === holder.by && c.by !== holder.by) holder = c;
  }
  return holder;
}

/** Whether a holder has gone quiet for longer than staleAfter. */
export const isStale = (c: Claim, now: number, staleAfterMs: number): boolean => now - (Date.parse(c.beat) || 0) > staleAfterMs;
