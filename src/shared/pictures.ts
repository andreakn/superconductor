// A feature's picture: a pictogram of what it is about on a plate in a soft tint, so it is told apart at a glance
// (the left pane, its header; later a Stream Deck's keys). No two live features share a pictogram. Its tint is never a
// status colour: status is shown around the plate, never on it. Pure, shared by the main process and the window.
import { PICTURES, type PictureNode } from "./pictures-data.ts";
import type { Feature } from "./types.ts";

export const PICTURE_HUES = [
  { id: "sky", label: "Sky", color: "#9fd2f5" },
  { id: "rose", label: "Rose", color: "#f7b3c2" },
  { id: "lime", label: "Lime", color: "#c9e08b" },
  { id: "lilac", label: "Lilac", color: "#c9b8f7" },
  { id: "sand", label: "Sand", color: "#ecd29a" },
  { id: "mint", label: "Mint", color: "#93e0c0" },
  { id: "peach", label: "Peach", color: "#f8bf9c" },
  { id: "stone", label: "Stone", color: "#d5d3cd" },
] as const;
export type PictureHue = (typeof PICTURE_HUES)[number]["id"];

/** `by`: who chose it. The title's words, until the agent chooses; the user's own stays until they hand it back. */
export type Picture = { icon: string; hue: PictureHue; by: "title" | "agent" | "user" };

/** The plate's colour. */
export const hueColor = (hue: PictureHue): string => PICTURE_HUES.find((h) => h.id === hue)?.color ?? PICTURE_HUES[0].color;
export const isPictureHue = (x: unknown): x is PictureHue => PICTURE_HUES.some((h) => h.id === x);
export const isPictureIcon = (x: unknown): x is string => typeof x === "string" && Object.hasOwn(PICTURES, x);
export const pictureNodes = (icon: string): PictureNode[] => (isPictureIcon(icon) ? PICTURES[icon].node : []);
/** "shopping-cart" → "shopping cart". */
export const pictureName = (icon: string): string => icon.replace(/-(pattern|\dx\d|\d)$/, "").replaceAll("-", " ");

// ---- Finding one by words ----

const stem = (w: string): string => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const wordsOf = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1).map(stem);

type Entry = { icon: string; name: string; parts: Set<string>; own: Set<string>; tags: Set<string> };
let index: Entry[] | undefined;
const entries = (): Entry[] =>
  (index ??= Object.entries(PICTURES).map(([icon, p]) => ({ icon, name: wordsOf(icon).join(" "), parts: new Set(wordsOf(icon)), own: new Set(wordsOf(p.own)), tags: new Set(wordsOf(p.tags)) })));

/** How well a picture fits one word: its name, our own words for it, part of its name, Lucide's tags. */
const fit = (e: Entry, w: string): number => (e.name === w ? 12 : e.own.has(w) ? 10 : e.parts.has(w) ? 6 : e.tags.has(w) ? 3 : 0);

function ranked(words: string[], least: number, typing: boolean): string[] {
  return entries()
    .map((e) => {
      // A later word weighs a little more: "CSM heartbeats" is about heartbeats.
      const score = words.reduce((n, w, i) => {
        const s = fit(e, w) || (typing && [...e.parts, ...e.own, ...e.tags].some((x) => x.startsWith(w)) ? 1 : 0);
        return n + (s ? s + i * 0.5 : 0);
      }, 0);
      return { icon: e.icon, score };
    })
    .filter((x) => x.score >= least)
    .sort((a, b) => b.score - a.score || a.icon.localeCompare(b.icon))
    .map((x) => x.icon);
}

/** The pictures some words describe, best first. `typing`: the last words may be unfinished (the picker's search). */
export const findPictures = (text: string, typing = false): string[] => {
  const words = wordsOf(text);
  return words.length ? ranked(words, 1, typing) : [];
};

/** Words in a title that say nothing to draw: they would give half the features the same picture. */
const EMPTY = new Set(
  wordsOf("the and for from with into onto of in on to an is are be it its this that here when not via per add adds fix fixes new use uses using make makes set get let show shows update updates change changes move remove support feature data prod test example run runs work works working better between review reviews"),
);

/** The picture a title's words clearly name, of those not taken; undefined when none does. */
export function pictureOfTitle(title: string, taken: ReadonlySet<string>): string | undefined {
  const words = wordsOf(title).filter((w) => !EMPTY.has(w));
  return words.length ? ranked(words, 6, false).find((i) => !taken.has(i)) : undefined;
}

// ---- Giving a feature one ----

type Pictured = { picture?: Picture };
export const takenIcons = (others: Pictured[]): Set<string> => new Set(others.flatMap((f) => (f.picture ? [f.picture.icon] : [])));

/** The tint fewest of the others have (the first of equals), so neighbours differ. */
export function freeHue(others: Pictured[]): PictureHue {
  const used = (id: PictureHue) => others.filter((f) => f.picture?.hue === id).length;
  return PICTURE_HUES.reduce((best, h) => (used(h.id) < used(best.id) ? h : best), PICTURE_HUES[0] as (typeof PICTURE_HUES)[number]).id;
}

/**
 * A feature's picture as its title now has it: one the agent or the user chose stays; else the title's words choose
 * (again, when the title changes), keeping its tint. Undefined while no word names one.
 */
export function pictureFor(f: { title?: string; jiraTask?: { summary?: string }; picture?: Picture }, others: Pictured[]): Picture | undefined {
  if (f.picture && f.picture.by !== "title") return f.picture;
  const taken = takenIcons(others);
  const icon = (f.title && pictureOfTitle(f.title, taken)) || (f.jiraTask?.summary && pictureOfTitle(f.jiraTask.summary, taken)) || undefined;
  if (!icon || icon === f.picture?.icon) return f.picture;
  return { icon, hue: f.picture?.hue ?? freeHue(others), by: "title" };
}

/** What to draw for a feature that has none yet: a note (a chat: a speech balloon) in a tint of its own. */
export function shownPicture(f: Pick<Feature, "id" | "kind" | "picture">): { icon: string; hue: PictureHue } {
  if (f.picture && isPictureIcon(f.picture.icon)) return f.picture;
  let h = 0;
  for (const c of f.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { icon: f.kind === "chat" ? "messages-square" : "eighth-notes", hue: f.picture?.hue ?? PICTURE_HUES[h % PICTURE_HUES.length].id };
}
