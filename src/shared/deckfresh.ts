// Screens whose count went up, on the Stream Deck (docs/DECISIONS.md, 410): their key is in a colour of its own, blinks
// for the first minutes and fades to an ordinary key. Pure: the main process keeps what was seen (core/deck.ts).

/** For each such screen: its colour, and when its key is an ordinary one again. */
export const FADES = {
  planning: { color: "#00c8d6", ms: 60 * 60_000 },
  auditions: { color: "#8b2cff", ms: 15 * 60_000 },
  tuning: { color: "#ffd000", ms: 4 * 3_600_000 },
} as const;
export type FadingScreen = keyof typeof FADES;
const SCREENS = Object.keys(FADES) as FadingScreen[];
/** In its full colour, and blinking, this long; then it fades. */
export const FULL_MS = 3 * 60_000;
/** The colour goes in so many steps: each is a picture sent to the deck. */
const FADE_STEPS = 24;

/** What a screen's count is made of now, by where it is from (a repo). One that could not be read is left out. */
export type Tallies = Partial<Record<FadingScreen, Record<string, number>>>;
/** What was last seen of a screen's count, and when it last went up and by how much since it was an ordinary key. */
export type SeenTally = { from: Record<string, number>; up?: { at: number; by: number } };
export type SeenTallies = Partial<Record<FadingScreen, SeenTally>>;
/** How a key looks while its count is news: `level` 1 is all of the colour; it blinks until `blink` (epoch ms). */
export type DeckGlow = { color: string; level: number; blink?: number };
export type Fresh = { by: number; glow: DeckGlow };

const total = (t: Record<string, number>): number => Object.values(t).reduce((a, b) => a + b, 0);
const running = (s: FadingScreen, up: SeenTally["up"], now: number) => (up && now - up.at < FADES[s].ms ? up : undefined);

/**
 * What was seen, with what is known now. Only what went up from a number seen before is news: not the first look, and
 * not what comes back after it could not be read. The same object when nothing changed.
 */
export function seeTallies(was: SeenTallies, now: Tallies, at: number): SeenTallies {
  let out = was;
  for (const s of SCREENS) {
    const t = now[s];
    if (!t) continue;
    const old = was[s];
    const from = { ...old?.from, ...t };
    const more = Object.entries(t).reduce((n, [k, v]) => n + Math.max(0, v - (old?.from[k] ?? v)), 0);
    const up = more ? { at, by: more + (running(s, old?.up, at)?.by ?? 0) } : running(s, old?.up, at);
    // Never more new ones than there are; with none left there is nothing to call for.
    const by = Math.min(up?.by ?? 0, total(t));
    const next: SeenTally = { from, ...(up && by ? { up: { at: up.at, by } } : {}) };
    if (JSON.stringify(next) !== JSON.stringify(old)) out = { ...out, [s]: next };
  }
  return out;
}

/** The screens whose count is news now. */
export function freshNow(seen: SeenTallies, now: number): Partial<Record<FadingScreen, Fresh>> {
  return Object.fromEntries(
    SCREENS.flatMap((s) => {
      const up = running(s, seen[s]?.up, now);
      if (!up) return [];
      const left = Math.min(1, (up.at + FADES[s].ms - now) / (FADES[s].ms - FULL_MS));
      const blink = up.at + FULL_MS;
      return [[s, { by: up.by, glow: { color: FADES[s].color, level: Math.ceil(left * FADE_STEPS) / FADE_STEPS, ...(now < blink ? { blink } : {}) } }]];
    }),
  );
}

/** As saved in deck.json, whatever is in it. */
export function readSeen(raw: unknown): SeenTallies {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, Partial<SeenTally> | undefined>;
  const count = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
  return Object.fromEntries(
    SCREENS.flatMap((s) => {
      const t = o[s];
      if (!t || typeof t !== "object" || !t.from || typeof t.from !== "object") return [];
      return [[s, { from: Object.fromEntries(Object.entries(t.from).filter(([, v]) => count(v))), ...(t.up && count(t.up.at) && count(t.up.by) ? { up: { at: t.up.at, by: t.up.by } } : {}) }]];
    }),
  );
}
